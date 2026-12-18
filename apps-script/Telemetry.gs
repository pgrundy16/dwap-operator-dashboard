/* global console */
// Structured, redacted operational events for the dashboard Script (M6.5.10, docs/m6.5/OBSERVABILITY.md).
// Mirrors server/telemetry.js: closed vocabularies only, no free text. Nothing from a payload, Sheet, Calendar or provider response is ever logged.
// Events go to console.log (Apps Script executions log / Cloud Logging). A logging failure never changes a response.
var TELEMETRY_ = {
  actions: ["listJobs", "updateBooking", "sendDeposit", "confirmBooking", "completeJob", "verifyDeposit", "createBilling", "linkBilling", "reconcileBilling",
    "communication", "markLost", "cancelBooking", "correctTerminalReason", "squareWebhook"],
  correlation: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  current: null,
};

// Removes the gateway's correlation ID from the payload (it is not part of the signed command), validates it and starts timing.
// A missing or malformed ID is replaced by a locally minted one so the execution can still be searched; the mismatch is itself logged.
function telemetryBegin_(payload) {
  try { return telemetryBeginUnsafe_(payload); } catch (ignored) { TELEMETRY_.current = null; return null; }
}

function telemetryBeginUnsafe_(payload) {
  var supplied = payload && typeof payload === "object" ? payload.correlationId : undefined;
  if (payload && typeof payload === "object") delete payload.correlationId;
  var valid = typeof supplied === "string" && TELEMETRY_.correlation.test(supplied);
  var action = payload && typeof payload === "object" && TELEMETRY_.actions.indexOf(payload.action) !== -1 ? payload.action : "other";
  var id = supplied;
  if (!valid) {
    try { id = String(Utilities.getUuid()).toLowerCase(); } catch (ignored) { id = ""; }
    if (!TELEMETRY_.correlation.test(id)) id = "00000000-0000-4000-8000-000000000000";
  }
  TELEMETRY_.current = { started: Date.now(), action: action, correlationId: id, stage: "authorize", valid: valid, env: telemetryEnvironment_() };
  if (!valid) telemetryLog_("request", "denied", "CORRELATION_MISMATCH");
  return TELEMETRY_.current;
}

// Same envelope as the gateway (server/telemetry.js parseEvent): env comes from the DASHBOARD_ENV Script Property, build is not knowable here.
function telemetryEnvironment_() {
  try {
    var value = PropertiesService.getScriptProperties().getProperty("DASHBOARD_ENV");
    return ["production", "preview", "development", "test"].indexOf(value) !== -1 ? value : "development";
  } catch (ignored) { return "development"; }
}

function telemetryStage_(stage) { if (TELEMETRY_.current) TELEMETRY_.current.stage = stage; }

function telemetryLog_(stage, outcome, code, fields) {
  try {
    var t = TELEMETRY_.current;
    if (!t || typeof console === "undefined") return;
    var event = { v: 1, ts: new Date().toISOString(), env: t.env, build: "unknown", service: "script", action: t.action, stage: stage, outcome: outcome, code: code,
      durationMs: Math.max(0, Date.now() - t.started), correlationId: t.correlationId };
    if (fields && fields.effect) event.effect = fields.effect;
    if (fields && fields.disposition) event.disposition = fields.disposition;
    console.log(JSON.stringify(event));
  } catch (ignored) { /* telemetry outage is isolated from the request */ }
}

// Called once per execution with the response payload the Router is about to return. Reads only ok, duplicate and processed flags.
function telemetryFinish_(payload, error) {
  var t = TELEMETRY_.current;
  if (!t) return;
  if (error && error.lockBusy_ === true) return telemetryLog_("execute", "denied", "LOCK_BUSY", { effect: "none" });
  if (payload && payload.ok === true) {
    var duplicate = payload.duplicate === true;
    return telemetryLog_("response", duplicate ? "duplicate" : "ok", "OK", t.action === "squareWebhook" ? { disposition: duplicate ? "duplicate" : payload.processed === false ? "ignored" : "reconciled" } : null);
  }
  var code = t.stage === "authorize" ? "AUTH_REJECTED" : t.stage === "validate" ? "VALIDATION_REJECTED" : "SCRIPT_ERROR";
  telemetryLog_("response", t.stage === "execute" ? "unknown" : "denied", code, t.stage === "execute" ? { effect: "unknown" } : null);
}
