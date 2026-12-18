// @ts-check
import { SCHEMA } from "./schema.js";
import { randomUUID } from "node:crypto";

/** @typedef {import("./db.js").Db} Db */
/** @typedef {import("./db.js").Queryable} Queryable */
/** @typedef {import("./policy.js").Role} Role */
/** @typedef {{ operatorId: string, email: string, displayName: string, role: Role, scopeId: string, sessionHash: string, mfaAt: number, createdAt: number, idleExpiresAt: number, absoluteExpiresAt: number, subject: string }} Principal */

export class StoreError extends Error {
  /** @param {"LAST_ADMIN" | "SELF_CHANGE" | "EMAIL_IN_USE" | "NOT_FOUND" | "UNKNOWN_SCOPE" | "INVALID"} code */
  constructor(code) { super(code); this.code = code; }
}

const seconds = (/** @type {Date | string | number} */ value) => Math.floor(new Date(value).getTime() / 1000);

/** @param {Db} db */
export function createStore(db) {
  return {
    async migrate() { for (const statement of SCHEMA) await db.query(statement); },
    async ping() { await db.query("SELECT 1"); },

    /** @param {string} id @param {string} label */
    async ensureScope(id, label) {
      await db.query("INSERT INTO scopes (id, label) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING", [id, label]);
    },

    /** @param {{ hash: string, kind: "login" | "stepup", state: string, nonce: string, verifier: string, sessionHash?: string | null | undefined, expiresAt: Date }} tx */
    async createAuthTx(tx) {
      await db.query("INSERT INTO auth_transactions (hash, kind, state, nonce, verifier, session_hash, expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
        [tx.hash, tx.kind, tx.state, tx.nonce, tx.verifier, tx.sessionHash ?? null, tx.expiresAt]);
    },
    /** One use: the row is deleted by the same statement that reads it. @param {string} hash @param {Date} now */
    async takeAuthTx(hash, now) {
      const { rows } = await db.query("DELETE FROM auth_transactions WHERE hash = $1 RETURNING kind, state, nonce, verifier, session_hash, expires_at", [hash]);
      const row = rows[0];
      if (!row || new Date(row.expires_at) <= now) return null;
      return /** @type {{ kind: "login" | "stepup", state: string, nonce: string, verifier: string, session_hash: string | null }} */ (row);
    },

    /** @param {string} issuer @param {string} subject @param {string} scopeId */
    async operatorBySubject(issuer, subject, scopeId) {
      const { rows } = await db.query(`SELECT o.id, o.state, o.email, o.display_name, o.auth_version, m.scope_id, m.role
        FROM operators o LEFT JOIN memberships m ON m.operator_id = o.id AND m.revoked_at IS NULL AND m.scope_id = $3
        WHERE o.issuer = $1 AND o.subject = $2 LIMIT 1`, [issuer, subject, scopeId]);
      return rows[0] ?? null;
    },
    /** Binds a verified provider identity to one outstanding invitation. Atomic and single-use. @param {string} email @param {string} issuer @param {string} subject @param {Date} now */
    async bindInvitation(email, issuer, subject, now) {
      const { rows } = await db.query(`UPDATE operators SET issuer = $2, subject = $3, state = 'active', invite_expires_at = NULL, updated_at = $4
        WHERE email = $1 AND state = 'invited' AND subject IS NULL AND invite_expires_at > $4 RETURNING id`, [email.toLowerCase(), issuer, subject, now]);
      return rows[0]?.id ?? null;
    },

    /** @param {{ hash: string, operatorId: string, authVersion: number, mfaAt: Date, now: Date, idleSeconds: number, absoluteSeconds: number }} s */
    async createSession(s) {
      const absolute = new Date(s.now.getTime() + s.absoluteSeconds * 1000);
      const idle = new Date(Math.min(absolute.getTime(), s.now.getTime() + s.idleSeconds * 1000));
      await db.query(`INSERT INTO sessions (hash, operator_id, auth_version, created_at, last_activity_at, idle_expires_at, absolute_expires_at, mfa_at)
        VALUES ($1,$2,$3,$4,$4,$5,$6,$7)`, [s.hash, s.operatorId, s.authVersion, s.now, idle, absolute, s.mfaAt]);
    },
    /** Resolves a live principal or null. Checks revocation, both deadlines, operator state and auth version. @param {string} hash @param {Date} now @param {string} scopeId @returns {Promise<Principal | null>} */
    async getPrincipal(hash, now, scopeId) {
      const { rows } = await db.query(`SELECT s.hash, s.operator_id, s.auth_version, s.created_at, s.idle_expires_at, s.absolute_expires_at, s.mfa_at, s.revoked_at,
          o.state, o.auth_version AS operator_version, o.email, o.display_name, o.subject, m.scope_id, m.role
        FROM sessions s JOIN operators o ON o.id = s.operator_id
        LEFT JOIN memberships m ON m.operator_id = o.id AND m.revoked_at IS NULL AND m.scope_id = $2
        WHERE s.hash = $1 LIMIT 1`, [hash, scopeId]);
      const r = rows[0];
      if (!r || r.revoked_at || r.state !== "active" || r.auth_version !== r.operator_version || !r.scope_id || !r.role ||
          new Date(r.idle_expires_at) <= now || new Date(r.absolute_expires_at) <= now) return null;
      return { operatorId: r.operator_id, email: r.email, displayName: r.display_name, role: r.role, scopeId: r.scope_id, sessionHash: r.hash,
        mfaAt: seconds(r.mfa_at), createdAt: seconds(r.created_at), idleExpiresAt: seconds(r.idle_expires_at), absoluteExpiresAt: seconds(r.absolute_expires_at), subject: r.subject };
    },
    /** Deliberate activity slides the idle deadline, never past the absolute one. @param {string} hash @param {Date} now @param {number} idleSeconds */
    async touchSession(hash, now, idleSeconds) {
      await db.query(`UPDATE sessions SET last_activity_at = $2, idle_expires_at = LEAST($3::timestamptz, absolute_expires_at)
        WHERE hash = $1 AND revoked_at IS NULL`, [hash, now, new Date(now.getTime() + idleSeconds * 1000)]);
    },
    /** Replaces a session after step-up: the old identifier stops working in the same transaction. @param {string} oldHash @param {string} newHash @param {Date} mfaAt @param {Date} now @param {number} idleSeconds */
    async rotateSession(oldHash, newHash, mfaAt, now, idleSeconds) {
      return db.tx(async q => {
        const { rows } = await q.query(`UPDATE sessions SET revoked_at = $2, revoke_reason = 'rotated' WHERE hash = $1 AND revoked_at IS NULL
          AND idle_expires_at > $2 AND absolute_expires_at > $2 RETURNING operator_id, auth_version, absolute_expires_at, created_at`, [oldHash, now]);
        const old = rows[0];
        if (!old) return false;
        await q.query(`INSERT INTO sessions (hash, operator_id, auth_version, created_at, last_activity_at, idle_expires_at, absolute_expires_at, mfa_at)
          VALUES ($1,$2,$3,$4,$5,LEAST($6::timestamptz,$7::timestamptz),$7,$8)`,
          [newHash, old.operator_id, old.auth_version, old.created_at, now, new Date(now.getTime() + idleSeconds * 1000), old.absolute_expires_at, mfaAt]);
        return true;
      });
    },
    /** @param {string} hash @param {string} reason @param {Date} now */
    async revokeSession(hash, reason, now) {
      await db.query("UPDATE sessions SET revoked_at = $3, revoke_reason = $2 WHERE hash = $1 AND revoked_at IS NULL", [hash, reason, now]);
    },
    /** @param {string} operatorId @param {string} reason @param {Date} now @param {Queryable} [q] */
    async revokeOperatorSessions(operatorId, reason, now, q = db) {
      const result = await q.query("UPDATE sessions SET revoked_at = $3, revoke_reason = $2 WHERE operator_id = $1 AND revoked_at IS NULL", [operatorId, reason, now]);
      return result.rowCount ?? 0;
    },

    /** Atomic fixed-window counter. @param {string} key @param {number} windowSeconds @param {number} limit @param {number} nowMs */
    async rateHit(key, windowSeconds, limit, nowMs) {
      const windowStart = Math.floor(nowMs / 1000 / windowSeconds) * windowSeconds;
      const { rows } = await db.query(`INSERT INTO rate_buckets (key, window_start, count) VALUES ($1,$2,1)
        ON CONFLICT (key, window_start) DO UPDATE SET count = rate_buckets.count + 1 RETURNING count`, [key, windowStart]);
      const count = Number(rows[0].count);
      if (count === 1) await db.query("DELETE FROM rate_buckets WHERE window_start < $1", [windowStart - 3600]);
      return { allowed: count <= limit, retryAfterSeconds: Math.max(1, windowStart + windowSeconds - Math.floor(nowMs / 1000)) };
    },

    /** @param {{ at: Date, correlationId: string, actorId: string, action: string, scopeId?: string | null | undefined, targetRef?: string | null | undefined, result: "allowed" | "denied" | "ok" | "error" | "unknown", code?: string | null | undefined, detail?: Record<string, string | number | boolean> }} e */
    async audit(e) {
      await db.query(`INSERT INTO audit_events (at, correlation_id, actor_id, action, scope_id, target_ref, result, code, detail)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [e.at, e.correlationId, e.actorId, e.action, e.scopeId ?? null, e.targetRef ?? null, e.result, e.code ?? null, JSON.stringify(e.detail ?? {})]);
    },

    /** @param {{ email: string, role: Role, scopeId: string, invitedBy: string | null, expiresAt: Date, now: Date }} i */
    async invite(i) {
      const email = i.email.trim().toLowerCase();
      if (!/^[^\s@]{1,64}@[^\s@]{1,190}$/.test(email)) throw new StoreError("INVALID");
      return db.tx(async q => {
        const scope = await q.query("SELECT 1 FROM scopes WHERE id = $1", [i.scopeId]);
        if (!scope.rows.length) throw new StoreError("UNKNOWN_SCOPE");
        const id = randomUUID();
        try {
          await q.query(`INSERT INTO operators (id, email, state, invite_expires_at, invited_by, created_at, updated_at) VALUES ($1,$2,'invited',$3,$4,$5,$5)`, [id, email, i.expiresAt, i.invitedBy, i.now]);
        } catch (error) {
          if (/** @type {{ code?: string }} */ (error).code === "23505") throw new StoreError("EMAIL_IN_USE");
          throw error;
        }
        await q.query("INSERT INTO memberships (operator_id, scope_id, role, granted_by, granted_at) VALUES ($1,$2,$3,$4,$5)", [id, i.scopeId, i.role, i.invitedBy, i.now]);
        return id;
      });
    },
    /** @param {string} scopeId */
    async listOperators(scopeId) {
      const { rows } = await db.query(`SELECT o.id, o.email, o.display_name, o.state, m.role, o.invite_expires_at,
          (SELECT count(*) FROM sessions s WHERE s.operator_id = o.id AND s.revoked_at IS NULL AND s.absolute_expires_at > now()) AS live_sessions
        FROM operators o JOIN memberships m ON m.operator_id = o.id AND m.scope_id = $1 AND m.revoked_at IS NULL
        WHERE o.state <> 'removed' ORDER BY o.created_at`, [scopeId]);
      return rows.map(r => ({ id: String(r.id), email: String(r.email), displayName: String(r.display_name), state: String(r.state), role: String(r.role), liveSessions: Number(r.live_sessions) }));
    },
    /** Change one role. Locks every admin row of the scope so concurrent demotions cannot remove the last admin. @param {{ operatorId: string, scopeId: string, role: Role, by: string, now: Date }} c */
    async setRole(c) {
      return db.tx(async q => {
        if (c.by === c.operatorId) throw new StoreError("SELF_CHANGE");
        await q.query("SELECT 1 FROM scopes WHERE id = $1 FOR UPDATE", [c.scopeId]); // serialises every admin-count decision for the scope
        const admins = await q.query(`SELECT m.operator_id FROM memberships m JOIN operators o ON o.id = m.operator_id
          WHERE m.scope_id = $1 AND m.role = 'admin' AND m.revoked_at IS NULL AND o.state = 'active' FOR UPDATE OF m`, [c.scopeId]);
        const target = await q.query("SELECT role FROM memberships WHERE operator_id = $1 AND scope_id = $2 AND revoked_at IS NULL FOR UPDATE", [c.operatorId, c.scopeId]);
        if (!target.rows.length) throw new StoreError("NOT_FOUND");
        const isAdmin = target.rows[0].role === "admin";
        if (isAdmin && c.role !== "admin" && admins.rows.length <= 1) throw new StoreError("LAST_ADMIN");
        await q.query("UPDATE memberships SET role = $3, granted_by = $4, granted_at = $5 WHERE operator_id = $1 AND scope_id = $2", [c.operatorId, c.scopeId, c.role, c.by, c.now]);
        await q.query("UPDATE operators SET auth_version = auth_version + 1, updated_at = $2 WHERE id = $1", [c.operatorId, c.now]);
        await this.revokeOperatorSessions(c.operatorId, "role_changed", c.now, q);
      });
    },
    /** Suspend or remove in one transaction: state, version bump, session revocation. @param {{ operatorId: string, scopeId: string, to: "suspended" | "removed", by: string | null, now: Date }} c */
    async deactivate(c) {
      return db.tx(async q => {
        if (c.by === c.operatorId) throw new StoreError("SELF_CHANGE");
        await q.query("SELECT 1 FROM scopes WHERE id = $1 FOR UPDATE", [c.scopeId]); // serialises every admin-count decision for the scope
        const admins = await q.query(`SELECT m.operator_id FROM memberships m JOIN operators o ON o.id = m.operator_id
          WHERE m.scope_id = $1 AND m.role = 'admin' AND m.revoked_at IS NULL AND o.state = 'active' FOR UPDATE OF m`, [c.scopeId]);
        const target = await q.query(`SELECT o.state, m.role FROM operators o JOIN memberships m ON m.operator_id = o.id AND m.scope_id = $2 AND m.revoked_at IS NULL
          WHERE o.id = $1 FOR UPDATE OF o`, [c.operatorId, c.scopeId]);
        if (!target.rows.length) throw new StoreError("NOT_FOUND");
        const { state, role } = target.rows[0];
        if (state === "active" && role === "admin" && admins.rows.length <= 1) throw new StoreError("LAST_ADMIN");
        // Removal also drops the provider binding, so a removed identity can never resolve again and the address can be invited afresh.
        await q.query(`UPDATE operators SET state = $2, auth_version = auth_version + 1, updated_at = $3,
          issuer = CASE WHEN $2 = 'removed' THEN NULL ELSE issuer END, subject = CASE WHEN $2 = 'removed' THEN NULL ELSE subject END WHERE id = $1`, [c.operatorId, c.to, c.now]);
        if (c.to === "removed") await q.query("UPDATE memberships SET revoked_at = $3 WHERE operator_id = $1 AND scope_id = $2 AND revoked_at IS NULL", [c.operatorId, c.scopeId, c.now]);
        await this.revokeOperatorSessions(c.operatorId, c.to, c.now, q);
      });
    },
    /** Suspended to active again (lost-factor recovery after the provider side is reset). The next sign-in still needs a fresh MFA. @param {{ operatorId: string, scopeId: string, by: string | null, now: Date }} c */
    async reinstate(c) {
      return db.tx(async q => {
        if (c.by === c.operatorId) throw new StoreError("SELF_CHANGE");
        await q.query("SELECT 1 FROM scopes WHERE id = $1 FOR UPDATE", [c.scopeId]);
        const target = await q.query(`SELECT o.state FROM operators o JOIN memberships m ON m.operator_id = o.id AND m.scope_id = $2 AND m.revoked_at IS NULL
          WHERE o.id = $1 FOR UPDATE OF o`, [c.operatorId, c.scopeId]);
        if (!target.rows.length) throw new StoreError("NOT_FOUND");
        if (target.rows[0].state !== "suspended") throw new StoreError("INVALID");
        await q.query("UPDATE operators SET state = 'active', auth_version = auth_version + 1, updated_at = $2 WHERE id = $1", [c.operatorId, c.now]);
      });
    },
  };
}

/** @typedef {ReturnType<typeof createStore>} IdentityStore */
