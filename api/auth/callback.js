// @ts-check
import { noStore } from "../../server/auth.js";
import { newToken, safeEqual, sha256Hex } from "../../server/identity/crypto.js";
import { clearTxCookie, cookie, limited, networkAddress, setSessionCookie, TX_COOKIE } from "../../server/identity/guard.js";
import { getRuntime } from "../../server/identity/runtime.js";
import { startTrace } from "../../server/telemetry.js";

/** @param {import("../../server/http.js").Response} res @param {string} location */
function redirectTo(res, location) {
  res.setHeader("Location", location);
  res.status(303).json({ ok: false });
}

/** Provider callback. Always ends in a redirect to a fixed local path; the reason for a failure is audited, never shown.
 * @param {import("../../server/http.js").Request & { url?: string }} req @param {import("../../server/http.js").Response} res */
export default async function handler(req, res) {
  noStore(res);
  const trace = startTrace(res, "authcb", "session.callback");
  const correlation = trace.id;
  /** @type {import("../../server/identity/runtime.js").Runtime} */
  let rt;
  try { rt = getRuntime(); } catch { trace.event("config", "failed", "SERVICE_CONFIGURATION", { provider: "postgres" }); return redirectTo(res, "/?auth=unavailable"); }
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return res.status(405).json({ ok: false }); }

  /** @param {string} code @param {string} [actorId] */
  const fail = async (code, actorId = "anonymous") => {
    try { await rt.store.audit({ at: new Date(rt.now()), correlationId: correlation, actorId, action: "session.login", result: "denied", code }); } catch { /* audit outage must not widen access */ }
    trace.event("callback", "denied", /** @type {any} */ (code), { provider: "oidc" });
    clearTxCookie(res, rt.config);
    return redirectTo(res, "/?auth=failed");
  };

  try {
    if (await limited(rt, req, res, "callback-net", networkAddress(req), 20, 60, correlation)) return;
    const query = new URL(req.url || "/", "https://callback.invalid").searchParams;
    const code = query.get("code"), state = query.get("state");
    const txToken = cookie(req, TX_COOKIE);
    if (query.get("error") || !code || !state || code.length > 2048 || state.length > 200 || !txToken) return await fail("PROVIDER_OR_BINDING");
    const now = new Date(rt.now());
    const tx = await rt.store.takeAuthTx(sha256Hex(txToken), now);
    if (!tx || !safeEqual(tx.state, state)) return await fail("TRANSACTION");

    let identity;
    try { identity = await rt.oidc.complete({ code, verifier: tx.verifier, nonce: tx.nonce }); } catch { return await fail("TOKEN_VERIFICATION"); }
    const issuerKey = rt.config.issuer;

    if (tx.kind === "stepup") {
      const principal = tx.session_hash ? await rt.store.getPrincipal(tx.session_hash, now, rt.config.scopeId) : null;
      if (!principal || principal.subject !== identity.subject) return await fail("STEPUP_BINDING", principal?.operatorId);
      const token = newToken();
      if (!await rt.store.rotateSession(tx.session_hash ?? "", sha256Hex(token), new Date(identity.mfaAt * 1000), now, rt.config.idleSeconds)) return await fail("STEPUP_ROTATION", principal.operatorId);
      await rt.store.audit({ at: now, correlationId: correlation, actorId: principal.operatorId, action: "session.stepup", scopeId: principal.scopeId, result: "ok" });
      setSessionCookie(res, rt.config, token, [`${TX_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=0${rt.config.secure ? "; Secure" : ""}`]);
      trace.event("stepup", "ok", "OK", { provider: "oidc" });
      return redirectTo(res, "/?auth=stepup");
    }

    let operator = await rt.store.operatorBySubject(issuerKey, identity.subject, rt.config.scopeId);
    const prefix = rt.config.subjectPrefix;
    if (!operator && identity.email && identity.emailVerified && (!prefix || identity.subject.startsWith(prefix))) {
      // First sign-in: one outstanding, unexpired invitation for this verified address binds this subject for good.
      const bound = await rt.store.bindInvitation(identity.email, issuerKey, identity.subject, now);
      if (bound) operator = await rt.store.operatorBySubject(issuerKey, identity.subject, rt.config.scopeId);
    }
    if (!operator || operator.state !== "active" || !operator.scope_id || !operator.role) return await fail("NOT_AUTHORIZED", operator?.id);

    const token = newToken();
    await rt.store.createSession({ hash: sha256Hex(token), operatorId: operator.id, authVersion: operator.auth_version, mfaAt: new Date(identity.mfaAt * 1000), now, idleSeconds: rt.config.idleSeconds, absoluteSeconds: rt.config.absoluteSeconds });
    await rt.store.audit({ at: now, correlationId: correlation, actorId: operator.id, action: "session.login", scopeId: operator.scope_id, result: "ok" });
    setSessionCookie(res, rt.config, token, [`${TX_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=0${rt.config.secure ? "; Secure" : ""}`]);
    trace.event("login", "ok", "OK", { provider: "oidc" });
    return redirectTo(res, "/");
  } catch {
    trace.event("callback", "failed", "AUTH_UNAVAILABLE", { provider: "postgres" });
    return redirectTo(res, "/?auth=unavailable");
  }
}
