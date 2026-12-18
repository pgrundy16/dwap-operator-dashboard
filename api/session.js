// @ts-check
import { noStore } from "../server/auth.js";
import { sendError } from "../server/errors.js";
import { newToken, sha256Hex } from "../server/identity/crypto.js";
import { clearSessionCookie, cookie, limited, networkAddress, principalFor, sameOrigin, SESSION_COOKIE, setTxCookie } from "../server/identity/guard.js";
import { getRuntime } from "../server/identity/runtime.js";
import { STEP_UP_SECONDS } from "../server/identity/policy.js";
import { readJson } from "../server/json.js";
import { object } from "../contracts/scalars.js";
import { startTrace } from "../server/telemetry.js";

export const config = { api: { bodyParser: false } };

/** Individual sign-in lifecycle. GET reports status without extending the session, POST starts a hosted login or a step-up,
 * DELETE revokes the server-side session. @param {import("../server/http.js").Request} req @param {import("../server/http.js").Response} res */
export default async function handler(req, res) {
  noStore(res);
  const trace = startTrace(res, "session", "session.read");
  const correlation = trace.id;
  /** @type {import("../server/identity/runtime.js").Runtime} */
  let rt;
  try { rt = getRuntime(); } catch { trace.event("config", "failed", "SERVICE_CONFIGURATION", { provider: "postgres" }); return sendError(res, "SERVICE_CONFIGURATION", { correlationId: correlation, message: "Dashboard authentication is not configured." }); }

  try {
    const network = networkAddress(req);
    if (req.method === "GET") {
      if (await limited(rt, req, res, "session-read", network, 120, 60, correlation)) return;
      const principal = await principalFor(rt, req, { touch: false });
      if (!principal) { trace.event("session", "ignored", "OK"); return res.status(200).json({ ok: true, authenticated: false, expiresAt: null }); }
      trace.event("session", "ok", "OK");
      return res.status(200).json({
        ok: true, authenticated: true, expiresAt: principal.absoluteExpiresAt, idleExpiresAt: principal.idleExpiresAt,
        operator: { name: principal.displayName || principal.email, role: principal.role, scopeId: principal.scopeId },
        stepUpUntil: principal.mfaAt + STEP_UP_SECONDS,
      });
    }

    if (req.method !== "POST" && req.method !== "DELETE") {
      res.setHeader("Allow", "GET, POST, DELETE");
      return sendError(res, "METHOD_UNSUPPORTED", { correlationId: correlation });
    }
    if (!sameOrigin(req, rt.config.origins)) { trace.event("origin", "denied", "ORIGIN_DENIED"); return sendError(res, "ORIGIN_DENIED", { correlationId: correlation }); }

    if (req.method === "DELETE") {
      trace.setAction("session.logout");
      const token = cookie(req, SESSION_COOKIE);
      if (token) {
        const hash = sha256Hex(token);
        const principal = await rt.store.getPrincipal(hash, new Date(rt.now()), rt.config.scopeId);
        await rt.store.revokeSession(hash, "logout", new Date(rt.now()));
        await rt.store.audit({ at: new Date(rt.now()), correlationId: correlation, actorId: principal?.operatorId ?? "anonymous", action: "session.logout", scopeId: principal?.scopeId, result: "ok" });
      }
      clearSessionCookie(res, rt.config);
      trace.event("logout", "ok", "OK");
      return res.status(200).json({ ok: true });
    }

    const parsed = await readJson(req, 1024);
    if (parsed.status !== 200 || !object(parsed.value) || Object.keys(parsed.value).length !== 1 || (parsed.value.action !== "start" && parsed.value.action !== "stepUp")) {
      return sendError(res, parsed.status === 413 ? "BODY_TOO_LARGE" : "INVALID_INPUT", { correlationId: correlation });
    }
    if (await limited(rt, req, res, "login-start-net", network, 10, 60, correlation) || await limited(rt, req, res, "login-start-env", "all", 60, 60, correlation)) return;

    const kind = parsed.value.action === "stepUp" ? "stepup" : "login";
    trace.setAction(kind === "stepup" ? "session.stepUp" : "session.start");
    let sessionHash;
    if (kind === "stepup") {
      const principal = await principalFor(rt, req, { touch: false });
      if (!principal) return sendError(res, "SESSION_EXPIRED", { correlationId: correlation });
      sessionHash = principal.sessionHash;
    }
    const tx = rt.oidc.newTransaction();
    const txToken = newToken();
    await rt.store.createAuthTx({ hash: sha256Hex(txToken), kind, state: tx.state, nonce: tx.nonce, verifier: tx.verifier, sessionHash, expiresAt: new Date(rt.now() + rt.config.txSeconds * 1000) });
    const redirect = await rt.oidc.authorizationUrl(tx);
    setTxCookie(res, rt.config, txToken);
    trace.event(kind === "stepup" ? "stepup" : "login", "ok", "OK", { provider: "oidc" });
    return res.status(200).json({ ok: true, redirect });
  } catch {
    trace.event("session", "failed", "AUTH_UNAVAILABLE", { provider: "postgres" });
    return sendError(res, "AUTH_UNAVAILABLE", { correlationId: correlation });
  }
}
