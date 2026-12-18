// @ts-check
import { noStore } from "../server/auth.js";
import { sendError } from "../server/errors.js";
import { limited, principalFor, sameOrigin } from "../server/identity/guard.js";
import { authorizeAdmin } from "../server/identity/policy.js";
import { getRuntime } from "../server/identity/runtime.js";
import { StoreError } from "../server/identity/store.js";
import { readJson } from "../server/json.js";
import { object } from "../contracts/scalars.js";
import { startTrace } from "../server/telemetry.js";

export const config = { api: { bodyParser: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FIELDS = /** @type {Record<string, string[]>} */ ({
  listOperators: [], invite: ["email", "role"], setRole: ["operatorId", "role"], suspend: ["operatorId", "to"], reinstate: ["operatorId"], revokeSessions: ["operatorId"],
});

/** Team administration inside the administrator's own scope. Every change needs a fresh factor and is audited; none can target the caller.
 * @param {import("../server/http.js").Request} req @param {import("../server/http.js").Response} res */
export default async function handler(req, res) {
  noStore(res);
  const trace = startTrace(res, "admin", "other");
  const correlation = trace.id;
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return sendError(res, "METHOD_UNSUPPORTED", { correlationId: correlation }); }
  /** @type {import("../server/identity/runtime.js").Runtime} */
  let rt;
  try { rt = getRuntime(); } catch { return sendError(res, "SERVICE_CONFIGURATION", { correlationId: correlation, message: "Dashboard authentication is not configured." }); }
  if (!sameOrigin(req, rt.config.origins)) { trace.event("origin", "denied", "ORIGIN_DENIED"); return sendError(res, "ORIGIN_DENIED", { correlationId: correlation }); }

  try {
    const principal = await principalFor(rt, req, { touch: true });
    if (!principal) return sendError(res, "SESSION_EXPIRED", { correlationId: correlation });
    const parsed = await readJson(req, 2048);
    if (parsed.status !== 200 || !object(parsed.value) || typeof parsed.value.action !== "string") return sendError(res, parsed.status === 413 ? "BODY_TOO_LARGE" : "INVALID_INPUT", { correlationId: correlation });
    const body = parsed.value, action = String(body.action);
    const allowed = FIELDS[action];
    if (!Object.hasOwn(FIELDS, action) || !allowed || Object.keys(body).some(key => key !== "action" && !allowed.includes(key))) return sendError(res, "INVALID_INPUT", { correlationId: correlation });

    trace.setAction("admin." + action);
    const decision = authorizeAdmin({ role: principal.role, mfaAt: principal.mfaAt }, action, Math.floor(rt.now() / 1000));
    const at = () => new Date(rt.now());
    const audit = (/** @type {"allowed" | "denied" | "ok" | "error"} */ result, /** @type {string} */ code, /** @type {string | null} */ target = null) =>
      rt.store.audit({ at: at(), correlationId: correlation, actorId: principal.operatorId, action: "admin." + action, scopeId: principal.scopeId, targetRef: target, result, code });
    if (!decision.allowed) {
      await audit("denied", decision.reason).catch(() => undefined);
      trace.event("authorize", "denied", decision.reason === "STEP_UP_REQUIRED" ? "STEP_UP_REQUIRED" : "ACTION_DENIED");
      return sendError(res, decision.reason === "STEP_UP_REQUIRED" ? "STEP_UP_REQUIRED" : "ACTION_DENIED", { correlationId: correlation });
    }
    if (await limited(rt, req, res, "admin-actor", principal.operatorId, 10, 60, correlation) ||
        (action === "invite" && await limited(rt, req, res, "invite-env", "all", 10, 3600, correlation))) return;

    if (action === "listOperators") return res.status(200).json({ ok: true, operators: await rt.store.listOperators(principal.scopeId), correlationId: correlation });

    const operatorId = typeof body.operatorId === "string" ? body.operatorId : null;
    if (action !== "invite" && (!operatorId || !UUID.test(operatorId))) return sendError(res, "INVALID_INPUT", { correlationId: correlation });
    if (action === "setRole" && body.role !== "operator" && body.role !== "admin") return sendError(res, "INVALID_INPUT", { correlationId: correlation });
    if (action === "invite" && (typeof body.email !== "string" || (body.role !== "operator" && body.role !== "admin"))) return sendError(res, "INVALID_INPUT", { correlationId: correlation });
    if (action === "suspend" && body.to !== "suspended" && body.to !== "removed") return sendError(res, "INVALID_INPUT", { correlationId: correlation });

    await audit("allowed", "OK", operatorId);
    try {
      const now = at();
      if (action === "invite") {
        await rt.store.invite({ email: String(body.email), role: /** @type {"operator" | "admin"} */ (body.role), scopeId: principal.scopeId, invitedBy: principal.operatorId, expiresAt: new Date(now.getTime() + 7 * 86400_000), now });
      } else if (action === "setRole") {
        await rt.store.setRole({ operatorId: String(operatorId), scopeId: principal.scopeId, role: /** @type {"operator" | "admin"} */ (body.role), by: principal.operatorId, now });
      } else if (action === "suspend") {
        await rt.store.deactivate({ operatorId: String(operatorId), scopeId: principal.scopeId, to: /** @type {"suspended" | "removed"} */ (body.to), by: principal.operatorId, now });
      } else if (action === "reinstate") {
        await rt.store.reinstate({ operatorId: String(operatorId), scopeId: principal.scopeId, by: principal.operatorId, now });
      } else {
        const members = await rt.store.listOperators(principal.scopeId);
        if (!members.some(member => member.id === operatorId)) throw new StoreError("NOT_FOUND");
        if (operatorId === principal.operatorId) throw new StoreError("SELF_CHANGE");
        await rt.store.revokeOperatorSessions(String(operatorId), "admin_revoked", now);
      }
      await audit("ok", "OK", operatorId);
      trace.event("response", "ok", "OK", { provider: "postgres" });
      return res.status(200).json({ ok: true, correlationId: correlation });
    } catch (error) {
      if (error instanceof StoreError) {
        await audit("denied", error.code, operatorId).catch(() => undefined);
        trace.event("response", "denied", error.code === "NOT_FOUND" ? "RECORD_MISSING" : error.code === "SELF_CHANGE" ? "ACTION_DENIED" : error.code === "INVALID" ? "INVALID_INPUT" : "CONFLICT", { provider: "postgres" });
        const messages = /** @type {Record<string, string>} */ ({
          LAST_ADMIN: "At least one active administrator must remain.", SELF_CHANGE: "You cannot change your own access.",
          EMAIL_IN_USE: "That address already has an active or pending account.", NOT_FOUND: "No such team member.", UNKNOWN_SCOPE: "Unknown workspace.", INVALID: "Invalid team request.",
        });
        const code = error.code === "NOT_FOUND" ? "RECORD_MISSING" : error.code === "SELF_CHANGE" ? "ACTION_DENIED" : error.code === "INVALID" ? "INVALID_INPUT" : "CONFLICT";
        return sendError(res, code, { correlationId: correlation, message: messages[error.code] ?? "Invalid team request." });
      }
      await audit("error", "INTERNAL").catch(() => undefined);
      trace.event("response", "unknown", "INTERNAL_ERROR", { provider: "postgres", effect: "unknown" });
      return sendError(res, "INTERNAL_ERROR", { correlationId: correlation, effect: "unknown" });
    }
  } catch {
    trace.event("session", "failed", "AUTH_UNAVAILABLE", { provider: "postgres" });
    return sendError(res, "AUTH_UNAVAILABLE", { correlationId: correlation });
  }
}
