// @ts-check
// Structured operational telemetry (M6.5.10, docs/m6.5/OBSERVABILITY.md).
// Events are built from CLOSED vocabularies only: every field is an enum, a bounded integer, a UUID or a keyed opaque reference.
// There is no free-text field, so a name, address, amount, note, token, URL, provider message or stack cannot be serialized.
// Telemetry is best effort: a builder or sink failure never changes a response, never throws and never causes an effect to be replayed.
import { createHmac, randomUUID } from "node:crypto";
import { ERRORS } from "./errors.js";
import { ADMIN_ACTIONS, POLICY } from "./identity/policy.js";

export const SCHEMA_VERSION = 1;
export const RUNBOOK = "docs/m6.5/RUNBOOK.md";

const SERVICES = ["jobs", "session", "admin", "authcb", "webhook", "report", "health", "script"];
const STAGES = ["request", "config", "origin", "session", "authorize", "ratelimit", "intent", "dispatch", "readback", "execute", "response", "signature", "forward", "login", "callback", "logout", "stepup", "report", "probe", "telemetry"];
const OUTCOMES = ["started", "ok", "denied", "failed", "pending", "duplicate", "recovered", "unknown", "ignored"];
const EFFECTS = ["none", "unknown", "partial"];
const PROVIDERS = ["script", "square", "calendar", "postgres", "oidc", "sheets"];
const FAMILIES = ["2xx", "3xx", "4xx", "5xx", "timeout", "network"];
const DISPOSITIONS = ["reconciled", "duplicate", "ignored", "pending"];
const ENVIRONMENTS = ["production", "preview", "development", "test"];
/** Codes that are not in the operator-facing catalogue but are stable audit/diagnostic reasons. */
const EXTRA_CODES = ["OK", "UNKNOWN_CODE", "TELEMETRY_REJECTED", "UNKNOWN_ACTION", "PROVIDER_OR_BINDING", "TRANSACTION", "TOKEN_VERIFICATION", "STEPUP_BINDING", "STEPUP_ROTATION", "NOT_AUTHORIZED",
  "SIGNATURE_INVALID", "EVENT_REJECTED", "NOT_CONFIGURED", "RECONCILIATION_PENDING", "EVENT_IGNORED", "UI_RENDER", "UI_UNHANDLED", "UI_REJECTION", "UI_TRANSPORT", "UI_DECODE", "PROBE_FAILED", "CORRELATION_MISMATCH", "AUTH_REJECTED", "VALIDATION_REJECTED", "SCRIPT_ERROR"];
const ACTIONS = new Set([...Object.keys(POLICY), ...ADMIN_ACTIONS.map(a => "admin." + a), "session.start", "session.stepUp", "session.logout", "session.read", "session.callback", "squareWebhook", "report", "health", "other"]);
const CODES = new Set([...Object.keys(ERRORS), ...EXTRA_CODES]);

/** Closed set of fields an event may carry, with the validator for each. */
/** @type {Readonly<Record<string, (value: unknown) => boolean>>} */
const FIELDS = Object.freeze({
  service: v => SERVICES.includes(/** @type {string} */ (v)),
  action: v => typeof v === "string" && ACTIONS.has(v),
  stage: v => STAGES.includes(/** @type {string} */ (v)),
  outcome: v => OUTCOMES.includes(/** @type {string} */ (v)),
  code: v => typeof v === "string" && CODES.has(v),
  durationMs: v => Number.isInteger(v) && /** @type {number} */ (v) >= 0 && /** @type {number} */ (v) <= 600000,
  correlationId: v => isCorrelationId(v),
  attempt: v => Number.isInteger(v) && /** @type {number} */ (v) >= 1 && /** @type {number} */ (v) <= 99,
  budgetMs: v => Number.isInteger(v) && /** @type {number} */ (v) >= 0 && /** @type {number} */ (v) <= 600000,
  effect: v => EFFECTS.includes(/** @type {string} */ (v)),
  provider: v => PROVIDERS.includes(/** @type {string} */ (v)),
  statusFamily: v => FAMILIES.includes(/** @type {string} */ (v)),
  disposition: v => DISPOSITIONS.includes(/** @type {string} */ (v)),
  opRef: v => typeof v === "string" && /^[0-9a-f]{16}$/.test(v),
  count: v => Number.isInteger(v) && /** @type {number} */ (v) >= 0 && /** @type {number} */ (v) <= 100000,
});

/** @param {unknown} value @returns {value is string} */
export function isCorrelationId(value) { return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value); }

/** Parses one log line back into a validated event, or null for anything that is not a conforming v1 event (including unknown fields).
 * Used by the operations summary so a malformed or foreign line can never influence an alert. @param {string} line */
export function parseEvent(line) {
  try {
    const raw = JSON.parse(line);
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || raw.v !== SCHEMA_VERSION) return null;
    const { ts, env, build: buildId, ...rest } = raw; delete rest.v;
    if (typeof ts !== "string" || Number.isNaN(Date.parse(ts)) || !ENVIRONMENTS.includes(env) || !/^[0-9a-f]{12}$|^unknown$/.test(String(buildId))) return null;
    for (const [key, value] of Object.entries(rest)) if (!Object.hasOwn(FIELDS, key) || !FIELDS[key]?.(value)) return null;
    for (const required of ["service", "action", "stage", "outcome", "code", "durationMs"]) if (!(required in rest)) return null;
    return raw;
  } catch { return null; }
}

/** @type {{ sink: (line: string) => void, now: () => number }} */
const settings = {
  // Vercel and Cloud Logging collect standard output. Test runners that spawn this module stay quiet unless a test installs a sink.
  sink: line => { if (!process.env.NODE_TEST_CONTEXT) process.stdout.write(line + "\n"); },
  now: () => Date.now(),
};

/** Tests inject a sink and a clock. Passing nothing restores the defaults. @param {{ sink?: (line: string) => void, now?: () => number }} [overrides] */
export function configureTelemetry(overrides = {}) {
  settings.sink = overrides.sink ?? (line => { if (!process.env.NODE_TEST_CONTEXT) process.stdout.write(line + "\n"); });
  settings.now = overrides.now ?? (() => Date.now());
}

function environment() {
  const value = process.env.VERCEL_ENV || (process.env.NODE_ENV === "production" ? "production" : process.env.NODE_ENV === "test" ? "test" : "development");
  return ENVIRONMENTS.includes(value) ? value : "development";
}
/** Twelve hex characters of the deployed commit, or "unknown". Never the branch name, author or message. */
function build() {
  const sha = String(process.env.VERCEL_GIT_COMMIT_SHA || "");
  return /^[0-9a-f]{40}$/.test(sha) ? sha.slice(0, 12) : "unknown";
}

/** Keyed, versioned, one-way join reference for restricted diagnostics (operation, request or provider event). The key never leaves the server;
 * without it a reference cannot be reversed or matched against a guess. Returns undefined when no key is configured.
 * @param {string} kind @param {string} value */
export function opRef(kind, value) {
  const secret = process.env.TELEMETRY_KEY || process.env.DASHBOARD_SESSION_SECRET;
  if (!secret || secret.length < 32 || !value) return undefined;
  const key = createHmac("sha256", secret).update("dwap-telemetry-v1").digest();
  return createHmac("sha256", key).update(kind + "\0" + value).digest("hex").slice(0, 16);
}

/** Strict builder: unknown fields and out-of-vocabulary values are rejected before anything is serialized.
 * @param {Record<string, unknown>} fields @returns {Record<string, unknown>} */
export function buildEvent(fields) {
  const event = /** @type {Record<string, unknown>} */ ({ v: SCHEMA_VERSION, ts: new Date(settings.now()).toISOString(), env: environment(), build: build() });
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    const valid = Object.hasOwn(FIELDS, key) ? FIELDS[key] : undefined;
    if (!valid || !valid(value)) throw new TypeError("Rejected telemetry field");
    event[key] = value;
  }
  for (const required of ["service", "action", "stage", "outcome", "code", "durationMs"]) if (!(required in event)) throw new TypeError("Missing telemetry field");
  return event;
}

/** Never throws. A rejected event is replaced by a bare marker so the rejection is itself countable (field names are not echoed). @param {Record<string, unknown>} fields */
export function emit(fields) {
  let line;
  try { line = JSON.stringify(buildEvent(fields)); }
  catch {
    try {
      const service = SERVICES.includes(/** @type {string} */ (fields.service)) ? fields.service : "health";
      line = JSON.stringify(buildEvent({ service, action: "other", stage: "telemetry", outcome: "failed", code: "TELEMETRY_REJECTED", durationMs: 0 }));
    } catch { return; }
  }
  try { settings.sink(line); } catch { /* sink outage is isolated from the request */ }
}

/** @param {unknown} error @returns {"timeout" | "network"} */
export function failureFamily(error) {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError") ? "timeout" : "network";
}
/** @param {number} status @returns {"2xx" | "3xx" | "4xx" | "5xx"} */
export function statusFamily(status) { return status >= 500 ? "5xx" : status >= 400 ? "4xx" : status >= 300 ? "3xx" : "2xx"; }

/** One trace per attempt. The identifier is minted here, never taken from the caller, and returned in a response header
 * so an operator can quote it. It is a random UUID with no relation to a person, booking or provider object.
 * @param {import("./http.js").Response} res @param {string} service @param {string} action */
export function startTrace(res, service, action = "other") {
  const id = randomUUID();
  const started = settings.now();
  try { res.setHeader("X-Correlation-Id", id); } catch { /* header failure never blocks the request */ }
  let current = action;
  return {
    id,
    /** @param {string} next */
    setAction(next) { current = ACTIONS.has(next) ? next : "other"; },
    /** @param {string} stage @param {string} outcome @param {string} code @param {Record<string, unknown>} [extra] */
    event(stage, outcome, code, extra = {}) {
      emit({ service, action: current, stage, outcome, code, durationMs: Math.max(0, settings.now() - started), correlationId: id, ...extra });
    },
  };
}

/** The only text an alert or chat preview may contain: closed fields plus a runbook pointer. @param {Record<string, unknown>} event */
export function alertPreview(event) {
  const pick = (/** @type {string} */ key) => (Object.hasOwn(FIELDS, key) && FIELDS[key]?.(event[key]) ? String(event[key]) : "-");
  return `[${String(event.env ?? "-").replace(/[^a-z]/g, "")}] ${pick("service")}/${pick("action")} ${pick("stage")} ${pick("outcome")} ${pick("code")} ref=${pick("correlationId")} build=${/^[0-9a-f]{12}$|^unknown$/.test(String(event.build)) ? event.build : "-"} runbook=${RUNBOOK}`;
}

export const VOCABULARY = Object.freeze({ services: SERVICES, stages: STAGES, outcomes: OUTCOMES, effects: EFFECTS, providers: PROVIDERS, codes: [...CODES], actions: [...ACTIONS] });
