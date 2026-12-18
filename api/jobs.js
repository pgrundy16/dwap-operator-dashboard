// @ts-check
import { decodeList, decodeJob, matchesMutation } from "../contracts/jobs.js";
import { dispatchScript, validAppsScriptUrl } from "../server/appsScript.js";
import { noStore } from "../server/auth.js";
import { sendError } from "../server/errors.js";
import { signAssertion } from "../server/identity/assertion.js";
import { limited, principalFor, randomUUID, sameOrigin } from "../server/identity/guard.js";
import { authorize, budgetFor } from "../server/identity/policy.js";
import { getRuntime } from "../server/identity/runtime.js";
import { classifyScriptError } from "../server/scriptErrors.js";
import { failureFamily, opRef, startTrace } from "../server/telemetry.js";

import { command, object as isPlainObject } from "../contracts/scalars.js";
import { readJson } from "../server/json.js";

export const config = { api: { bodyParser: false } };

// Per actor per minute; billing also has a shared environment ceiling. Calibrate against isolated load measurements (docs/m6.5/IDENTITY.md).
const DEFAULT_BUDGETS = { read: 60, write: 20, billing: 5, billingEnv: 30 };

/** Authenticated, authorized and rate-limited job gateway. The browser supplies only an action; identity, role and scope come from the server-side session.
 * @param {import("../server/http.js").Request} req @param {import("../server/http.js").Response} res */
export default async function handler(req, res) {
  noStore(res);
  // One correlation ID per attempt, minted here and never taken from the caller. It is returned in X-Correlation-Id and the error/receipt body,
  // and forwarded to the Script so both services' logs join on it.
  const trace = startTrace(res, "jobs", "other");
  const correlation = trace.id;

  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    trace.event("request", "denied", "METHOD_UNSUPPORTED");
    return sendError(res, "METHOD_UNSUPPORTED", { correlationId: correlation });
  }

  /** @type {import("../server/identity/runtime.js").Runtime} */
  let rt;
  try { rt = getRuntime(); } catch { trace.event("config", "failed", "SERVICE_CONFIGURATION", { provider: "postgres" }); return sendError(res, "SERVICE_CONFIGURATION", { correlationId: correlation, message: "Dashboard authentication is not configured." }); }

  if (req.method === "POST" && !sameOrigin(req, rt.config.origins)) { trace.event("origin", "denied", "ORIGIN_DENIED"); return sendError(res, "ORIGIN_DENIED", { correlationId: correlation }); }

  let principal;
  try { principal = await principalFor(rt, req, { touch: true }); } catch { trace.event("session", "failed", "AUTH_UNAVAILABLE", { provider: "postgres" }); return sendError(res, "AUTH_UNAVAILABLE", { correlationId: correlation }); }
  if (!principal) { trace.event("session", "denied", "SESSION_EXPIRED"); return sendError(res, "SESSION_EXPIRED", { correlationId: correlation }); }

  const target = {
    url: validAppsScriptUrl(process.env.DASHBOARD_APPS_SCRIPT_URL || ""),
    token: process.env.DASHBOARD_API_TOKEN,
  };
  if (!target.url || !target.token || target.token.length < 32) { trace.event("config", "failed", "SERVICE_CONFIGURATION", { provider: "script" }); return sendError(res, "SERVICE_CONFIGURATION", { correlationId: correlation }); }

  let action = "listJobs";
  /** @type {import("../contracts/domain.js").Command | undefined} */
  let mutation;
  /** @type {Record<string, unknown>} */
  let actionPayload = {};
  if (req.method === "POST") {
    const parsed = await readJson(req, 16384);
    if (parsed.status !== 200) { trace.event("request", "denied", parsed.status === 413 ? "BODY_TOO_LARGE" : parsed.status === 415 ? "UNSUPPORTED_MEDIA" : "INVALID_INPUT"); return sendError(res, parsed.status === 413 ? "BODY_TOO_LARGE" : parsed.status === 415 ? "UNSUPPORTED_MEDIA" : "INVALID_INPUT", { correlationId: correlation }); }
    const body = parsed.value;
    if (!command(body) || ("depositLink" in body && body.depositLink && !URL.canParse(body.depositLink))) { trace.event("request", "denied", "INVALID_INPUT"); return sendError(res, "INVALID_INPUT", { correlationId: correlation }); }
    action = body.action;
    mutation = body;
    actionPayload = { ...body };
    if ("reasonNote" in body) actionPayload.reasonNote = body.reasonNote.trim();
    if (body.action === "sendDeposit") actionPayload.depositLink = body.depositLink || "";
  }

  trace.setAction(action);
  const nowSeconds = Math.floor(rt.now() / 1000);
  const decision = authorize({ role: principal.role, mfaAt: principal.mfaAt }, action, nowSeconds);
  /** @param {string} result @param {string} [code] */
  const record = (result, code) => rt.store.audit({
    at: new Date(rt.now()), correlationId: correlation, actorId: principal.operatorId, action, scopeId: principal.scopeId,
    targetRef: mutation?.requestId ?? null, result: /** @type {any} */ (result), code, detail: { role: principal.role },
  });
  if (!decision.allowed) {
    await record("denied", decision.reason).catch(() => undefined);
    trace.event("authorize", "denied", decision.reason === "STEP_UP_REQUIRED" ? "STEP_UP_REQUIRED" : "ACTION_DENIED");
    return sendError(res, decision.reason === "STEP_UP_REQUIRED" ? "STEP_UP_REQUIRED" : "ACTION_DENIED", { correlationId: correlation });
  }
  try {
    const bucket = decision.rule.bucket;
    if (await limited(rt, req, res, "actor-" + bucket, principal.operatorId, (rt.config.budgets ?? DEFAULT_BUDGETS)[bucket], 60, correlation)) { trace.event("ratelimit", "denied", "RATE_LIMITED"); return; }
    if (bucket === "billing" && await limited(rt, req, res, "env-billing", "all", (rt.config.budgets ?? DEFAULT_BUDGETS).billingEnv, 60, correlation)) { trace.event("ratelimit", "denied", "RATE_LIMITED"); return; }
    // Durable intent before any side effect: if this write fails the action is refused, never silently unaudited.
    if (req.method === "POST") await record("allowed");
  } catch {
    // A missing mandatory audit write refuses the action before any dispatch.
    trace.event("intent", "failed", "AUTH_UNAVAILABLE", { provider: "postgres", effect: "none" });
    return sendError(res, "AUTH_UNAVAILABLE", { correlationId: correlation });
  }

  const operationId = randomUUID();
  const operation = opRef("operation", operationId);
  const dispatchBody = { ...actionPayload, action, token: target.token, correlationId: correlation };
  trace.event("dispatch", "started", "OK", { provider: "script", attempt: 1, budgetMs: budgetFor(action).dispatchMs, ...(operation ? { opRef: operation } : {}) });
  const assertion = signAssertion({ key: rt.config.relayKey, nowSeconds, actorId: principal.operatorId, role: String(principal.role), scopeId: principal.scopeId, mfaAt: principal.mfaAt, command: { ...actionPayload, action }, operationId, deadlineSeconds: budgetFor(action).deadlineSeconds });
  /** @param {"ok" | "error" | "unknown"} result @param {string} code */
  const finish = (result, code) => req.method === "POST" ? record(result, code).catch(() => undefined) : undefined;

  try {
    const data = await dispatchScript(target.url, JSON.stringify({ ...dispatchBody, assertion }), { timeoutMs: budgetFor(action).dispatchMs });
    if (!isPlainObject(data) || data.ok !== true) {
      const message = isPlainObject(data) && typeof data.error === "string" ? data.error : "";
      const classified = classifyScriptError(message);
      await finish("error", classified.code);
      const effect = classified.effect ?? (req.method === "POST" ? "unknown" : "none");
      trace.event("response", classified.code === "LOCK_BUSY" ? "denied" : "failed", classified.code, { provider: "script", statusFamily: "2xx", effect, ...(operation ? { opRef: operation } : {}) });
      return sendError(res, classified.code, {
        correlationId: correlation, ...(classified.message ? { message: classified.message } : {}),
        effect: classified.effect ?? (req.method === "POST" ? "unknown" : "none"),
      });
    }
    if (data.version !== undefined) throw Error("Unsupported response version");
    if (req.method === "GET") {
      const list = decodeList(data);
      if (!list) { trace.event("readback", "failed", "UPSTREAM_INVALID", { provider: "script", effect: "none" }); return sendError(res, "UPSTREAM_INVALID", { correlationId: correlation, message: "The job service returned an invalid jobs list." }); }
      trace.event("response", "ok", "OK", { provider: "script", statusFamily: "2xx", count: list.jobs.length });
      return res.status(200).json({
        ok: true, jobs: list.jobs,
        ...(list.identityIssueCount ? { identityIssueCount: list.identityIssueCount } : {}),
        ...(list.rejectedCount ? { rejectedCount: list.rejectedCount } : {}),
      });
    }
    const job = decodeJob(data.job);
    if (!mutation || !matchesMutation(mutation, job)) {
      await finish("unknown", "UPSTREAM_INVALID");
      trace.event("readback", "unknown", "UPSTREAM_INVALID", { provider: "script", effect: "unknown", ...(operation ? { opRef: operation } : {}) });
      return sendError(res, "UPSTREAM_INVALID", { correlationId: correlation, effect: "unknown" });
    }
    await finish("ok", "OK");
    trace.event("response", "ok", "OK", { provider: "script", statusFamily: "2xx", ...(operation ? { opRef: operation } : {}) });
    return res.status(200).json({ ok: true, job, correlationId: correlation });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    await finish("unknown", timedOut ? "DEADLINE_EXCEEDED" : "UPSTREAM_UNAVAILABLE");
    trace.event("response", "unknown", timedOut ? "DEADLINE_EXCEEDED" : "UPSTREAM_UNAVAILABLE", { provider: "script", statusFamily: failureFamily(error), effect: req.method === "POST" ? "unknown" : "none", ...(operation ? { opRef: operation } : {}) });
    // A transport failure after dispatch cannot prove the Script did nothing, so a write reports effect=unknown and is never replayed automatically.
    return sendError(res, timedOut ? "DEADLINE_EXCEEDED" : "UPSTREAM_UNAVAILABLE", { correlationId: correlation, effect: req.method === "POST" ? "unknown" : "none" });
  }
}
