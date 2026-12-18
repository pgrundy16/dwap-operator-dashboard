// @ts-check
// Latency, error-rate and alert evaluation over structured telemetry lines (docs/m6.5/OBSERVABILITY.md, RUNBOOK.md).
// Runs on exported logs with no paid monitoring service. Thresholds are the trial numbers pending operator approval (X04).
import { ERRORS } from "./errors.js";
import { alertPreview, parseEvent } from "./telemetry.js";

export const THRESHOLDS = Object.freeze({
  dependencyFailures: 3, dependencyWindowMs: 10 * 60_000,
  denialCount: 5, denialWindowMs: 5 * 60_000,
  latencyWindowMs: 5 * 60_000, latencyMinSamples: 20, latencyBudgetMs: 8000, slowLatencyBudgetMs: 15000,
  heartbeatMs: 10 * 60_000, webhookPending: 3, webhookWindowMs: 30 * 60_000, integrityWindowMs: 60 * 60_000,
});
const SLOW = new Set(["sendDeposit", "verifyDeposit", "createBilling", "linkBilling", "reconcileBilling", "communication"]);
const DEPENDENCY_CODES = new Set(["UPSTREAM_UNAVAILABLE", "UPSTREAM_INVALID", "UPSTREAM_REJECTED", "DEADLINE_EXCEEDED", "AUTH_UNAVAILABLE", "SERVICE_CONFIGURATION", "INTERNAL_ERROR"]);
const DENIAL_CODES = new Set(["SESSION_EXPIRED", "ACTION_DENIED", "ORIGIN_DENIED", "STEP_UP_REQUIRED", "LOGIN_REJECTED", "NOT_AUTHORIZED", "SIGNATURE_INVALID", "TOKEN_VERIFICATION", "PROVIDER_OR_BINDING"]);

/** @typedef {Record<string, any>} Ev */
/** @param {string} text @returns {{ events: Ev[], rejected: number }} */
export function parseLog(text) {
  /** @type {Ev[]} */ const events = [];
  let rejected = 0;
  for (const line of text.split("\n")) {
    if (!line.trim().startsWith("{")) continue;
    const event = parseEvent(line.trim());
    if (event) events.push(event); else rejected += 1;
  }
  return { events, rejected };
}

/** @param {number[]} values @param {number} q */
export function quantile(values, q) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return /** @type {number} */ (sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)]);
}

const terminal = (/** @type {Ev} */ e) => e.outcome !== "started";
const at = (/** @type {Ev} */ e) => Date.parse(e.ts);
const isDependencyFailure = (/** @type {Ev} */ e) => (e.outcome === "failed" || e.outcome === "unknown" || e.outcome === "pending") && (DEPENDENCY_CODES.has(e.code) || e.code === "RECONCILIATION_PENDING");

/** Attempts and unique operations are counted separately. Business refusals (denied) are excluded from the error-rate numerator and kept visible.
 * @param {Ev[]} events */
export function summarize(events) {
  /** @type {Map<string, { service: string, action: string, attempts: number, ok: number, refused: number, dependencyErrors: number, timeouts: number, durations: number[], operations: Set<string> }>} */
  const groups = new Map();
  for (const e of events.filter(terminal)) {
    const key = e.service + "/" + e.action;
    const g = groups.get(key) ?? { service: e.service, action: e.action, attempts: 0, ok: 0, refused: 0, dependencyErrors: 0, timeouts: 0, durations: /** @type {number[]} */ ([]), operations: new Set(/** @type {string[]} */ ([])) };
    groups.set(key, g);
    if (e.stage === "request" || e.stage === "config" || e.stage === "origin" || e.stage === "session" || e.stage === "authorize" || e.stage === "ratelimit" || e.stage === "signature") { if (e.outcome === "denied") g.refused += 1; else if (isDependencyFailure(e)) { g.attempts += 1; g.dependencyErrors += 1; } continue; }
    g.attempts += 1;
    if (e.outcome === "ok" || e.outcome === "duplicate" || e.outcome === "recovered") { g.ok += 1; g.durations.push(e.durationMs); }
    else if (e.outcome === "denied" || e.outcome === "ignored") g.refused += 1;
    else if (isDependencyFailure(e)) g.dependencyErrors += 1;
    if (e.code === "DEADLINE_EXCEEDED") g.timeouts += 1;
    if (typeof e.opRef === "string") g.operations.add(e.opRef);
  }
  return [...groups.values()].map(g => ({
    service: g.service, action: g.action, attempts: g.attempts, uniqueOperations: g.operations.size, ok: g.ok, refused: g.refused, dependencyErrors: g.dependencyErrors, timeouts: g.timeouts,
    errorRate: g.attempts ? g.dependencyErrors / g.attempts : 0, p50Ms: quantile(g.durations, 0.5), p95Ms: quantile(g.durations, 0.95),
  })).sort((a, b) => (a.service + a.action).localeCompare(b.service + b.action));
}

/** `expectProbe` (ops:summary --expect-probe) also pages when the evaluated window holds no probe at all, which is what a monitor that
 * stopped long ago looks like in a short export. Without it the rule only fires after probes were seen (finding F5).
 * @param {Ev[]} events @param {number} nowMs @param {typeof THRESHOLDS} [t] @param {{ expectProbe?: boolean }} [options]
 * @returns {{ rule: string, severity: "page" | "ticket", preview: string }[]} */
export function evaluateAlerts(events, nowMs, t = THRESHOLDS, options = {}) {
  /** @type {{ rule: string, severity: "page" | "ticket", preview: string }[]} */
  const alerts = [];
  const sorted = [...events].sort((a, b) => at(a) - at(b));
  const add = (/** @type {string} */ rule, /** @type {"page" | "ticket"} */ severity, /** @type {Ev} */ e) => alerts.push({ rule, severity, preview: rule + " " + alertPreview(e) });

  const integrity = sorted.find(e => nowMs - at(e) <= t.integrityWindowMs && (e.effect === "partial" || e.code === "RECONCILIATION_REQUIRED" || (e.code === "UPSTREAM_INVALID" && e.effect === "unknown") || e.code === "CORRELATION_MISMATCH"));
  if (integrity) add("integrity", "page", integrity);

  for (const provider of ["script", "square", "postgres", "oidc"]) {
    const recent = sorted.filter(e => terminal(e) && e.provider === provider && nowMs - at(e) <= t.dependencyWindowMs);
    let run = 0, last;
    for (const e of recent) { if (e.outcome === "ok" || e.outcome === "duplicate") run = 0; else if (isDependencyFailure(e)) { run += 1; last = e; } }
    if (run >= t.dependencyFailures && last) add("dependency:" + provider, "page", last);
  }

  const pending = sorted.filter(e => e.service === "webhook" && nowMs - at(e) <= t.webhookWindowMs && terminal(e));
  const lastWebhookOk = pending.filter(e => e.stage === "response" && e.outcome !== "pending").map(at).at(-1) ?? 0;
  const stuck = pending.filter(e => e.disposition === "pending" && at(e) > lastWebhookOk);
  if (stuck.length >= t.webhookPending) add("webhook-pending", "page", /** @type {Ev} */ (stuck.at(-1)));

  /** @type {Map<string, Ev[]>} */ const denials = new Map();
  for (const e of sorted.filter(e => e.outcome === "denied" && DENIAL_CODES.has(e.code) && nowMs - at(e) <= t.denialWindowMs)) denials.set(e.service, [...(denials.get(e.service) ?? []), e]);
  for (const list of denials.values()) if (list.length >= t.denialCount) add("denial-burst", "ticket", /** @type {Ev} */ (list.at(-1)));

  for (const slow of [false, true]) {
    const budget = slow ? t.slowLatencyBudgetMs : t.latencyBudgetMs;
    const windows = [0, 1].map(i => sorted.filter(e => e.service === "jobs" && e.stage === "response" && e.outcome === "ok" && SLOW.has(e.action) === slow &&
      nowMs - at(e) > i * t.latencyWindowMs && nowMs - at(e) <= (i + 1) * t.latencyWindowMs));
    if (windows.every(w => w.length >= t.latencyMinSamples && (quantile(w.map(e => e.durationMs), 0.95) ?? 0) > budget)) add("latency:" + (slow ? "slow" : "fast"), "ticket", /** @type {Ev} */ (windows[0]?.at(-1)));
  }

  const probes = sorted.filter(e => e.service === "health" && e.stage === "probe");
  if (probes.length && nowMs - at(/** @type {Ev} */ (probes.at(-1))) > t.heartbeatMs) add("heartbeat-missing", "page", /** @type {Ev} */ (probes.at(-1)));
  else if (!probes.length && options.expectProbe) add("heartbeat-missing", "page", { service: "health", action: "health", stage: "probe", outcome: "unknown", code: "PROBE_FAILED" });
  return alerts;
}

/** Catalogue category for a code, for grouping. @param {string} code */
export const categoryOf = code => (Object.hasOwn(ERRORS, code) ? /** @type {any} */ (ERRORS)[code].category : "other");
