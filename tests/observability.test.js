import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { Readable } from "node:stream";
import test, { afterEach } from "node:test";
import { identityHarness } from "./helpers/identity.js";
import { harness as scriptHarness } from "./helpers/square-harness.js";
import { withAssertion } from "./helpers/relay.js";
import jobsHandler from "../api/jobs.js";
import webhookHandler from "../api/square-webhook.js";
import reportHandler from "../api/report.js";
import healthHandler from "../api/health.js";
import { alertPreview, buildEvent, configureTelemetry, emit, isCorrelationId, opRef, parseEvent } from "../server/telemetry.js";
import { evaluateAlerts, parseLog, summarize } from "../server/opsSummary.js";

process.env.DASHBOARD_APPS_SCRIPT_URL = "https://script.google.com/macros/s/synthetic/exec";
process.env.DASHBOARD_API_TOKEN = "synthetic-test-token-for-api-gateway-only";
process.env.DASHBOARD_SESSION_SECRET = "synthetic-pseudonym-key-at-least-32-chars";

// Private markers planted everywhere a real deployment would carry them. None may ever appear in a telemetry line or alert preview.
const PRIVATE = ["SENTINEL-NOTE-7731", "SENTINEL-REQ-7731", "alice@example.test", "SENTINEL-NAME-7731", "SENTINEL-URL-7731", "synthetic-test-token-for-api-gateway-only", "dwap_session=", "SENTINEL-PROVIDER-ERR-7731"];
const lines = [];
configureTelemetry({ sink: line => lines.push(line) });
afterEach(() => { lines.length = 0; configureTelemetry({ sink: line => lines.push(line) }); });
const events = () => lines.map(line => JSON.parse(line));
const assertClean = (text = lines.join("\n")) => { for (const marker of PRIVATE) assert.equal(text.includes(marker), false, "leaked " + marker); };
const withFetch = async (impl, fn) => { const original = globalThis.fetch; globalThis.fetch = impl; try { return await fn(); } finally { globalThis.fetch = original; } };
const job = (extra = {}) => ({ requestId: "SENTINEL-REQ-7731", jobId: "J", status: "NEW", customerName: "SENTINEL-NAME-7731", ...extra });

async function signedIn(role = "operator") {
  const h = await identityHarness();
  await h.invite("alice@example.test", role);
  const { session } = await h.login();
  const call = (method, body, headers = {}) => h.send(jobsHandler, { method, body, headers: h.headers({ cookie: session, ...headers }) });
  return { h, session, call };
}

test("the event builder is closed: unknown fields, free text and out-of-vocabulary values never serialize", () => {
  const base = { service: "jobs", action: "updateBooking", stage: "response", outcome: "ok", code: "OK", durationMs: 12 };
  assert.equal(buildEvent(base).v, 1);
  for (const bad of [{ note: "SENTINEL-NOTE-7731" }, { code: "SENTINEL-PROVIDER-ERR-7731" }, { action: "SENTINEL-NAME-7731" }, { service: "x" }, { durationMs: -1 }, { durationMs: 1.5 },
    { durationMs: "5" }, { correlationId: "SENTINEL-URL-7731" }, { opRef: "alice@example.test" }, { attempt: 100 }, { stack: "at x (SENTINEL-NOTE-7731)" }]) {
    assert.throws(() => buildEvent({ ...base, ...bad }), TypeError);
    lines.length = 0;
    emit({ ...base, ...bad });
    assert.equal(lines.length, 1);
    assert.equal(JSON.parse(lines[0]).code, "TELEMETRY_REJECTED", "a rejected event is replaced by a bare marker");
    assertClean();
    assert.equal(parseEvent(lines[0])?.stage, "telemetry");
  }
  assert.throws(() => buildEvent({ service: "jobs" }), /Missing/);
});

test("keyed references are stable, one-way and absent without a key; sink failure is isolated", () => {
  const a = opRef("operation", "SENTINEL-REQ-7731");
  assert.match(a, /^[0-9a-f]{16}$/);
  assert.equal(a, opRef("operation", "SENTINEL-REQ-7731"));
  assert.notEqual(a, opRef("webhook-event", "SENTINEL-REQ-7731"), "kinds are domain-separated");
  assert.equal(a.includes("SENTINEL"), false);
  const secret = process.env.DASHBOARD_SESSION_SECRET;
  process.env.DASHBOARD_SESSION_SECRET = "short";
  assert.equal(opRef("operation", "x"), undefined);
  process.env.DASHBOARD_SESSION_SECRET = secret;
  configureTelemetry({ sink: () => { throw new Error("collector down SENTINEL-PROVIDER-ERR-7731"); } });
  assert.doesNotThrow(() => emit({ service: "jobs", action: "other", stage: "request", outcome: "ok", code: "OK", durationMs: 1 }));
});

test("one correlation ID per attempt: minted by the gateway, never caller-supplied, in header, body, dispatch and logs", async () => {
  const { h, call } = await signedIn();
  try {
    const sent = [];
    const forged = "11111111-2222-4333-8444-555555555555";
    const res = await withFetch(async (_url, options) => { sent.push(JSON.parse(options.body)); return Response.json({ ok: true, job: job({ operatorNotes: "SENTINEL-NOTE-7731" }) }); },
      () => call("POST", { action: "updateBooking", requestId: "SENTINEL-REQ-7731", operatorNotes: "SENTINEL-NOTE-7731", correlationId: forged }, { "x-correlation-id": forged }));
    // The forged body field is an unknown command field and is refused before any dispatch; the header is ignored.
    assert.equal(res.code, 400);
    assert.notEqual(res.headers["x-correlation-id"], forged);
    assert.equal(sent.length, 0);

    lines.length = 0;
    const ok = await withFetch(async (_url, options) => { sent.push(JSON.parse(options.body)); return Response.json({ ok: true, job: job({ operatorNotes: "SENTINEL-NOTE-7731", customerName: "SENTINEL-NAME-7731" }) }); },
      () => call("POST", { action: "updateBooking", requestId: "SENTINEL-REQ-7731", operatorNotes: "SENTINEL-NOTE-7731" }, { "x-correlation-id": forged }));
    assert.equal(ok.code, 200);
    const id = ok.headers["x-correlation-id"];
    assert.equal(isCorrelationId(id), true);
    assert.notEqual(id, forged);
    assert.equal(ok.body.correlationId, id, "header and receipt agree");
    assert.equal(sent[0].correlationId, id, "propagated to the Script");
    assert.deepEqual(events().map(e => e.correlationId), events().map(() => id), "every log line of the attempt joins on one ID");
    assert.deepEqual(events().map(e => e.stage + ":" + e.outcome), ["dispatch:started", "response:ok"]);
    assert.equal(events()[0].action, "updateBooking");
    assert.equal(events()[0].provider, "script");
    assert.match(events()[0].opRef, /^[0-9a-f]{16}$/);
    assertClean();
    const second = await withFetch(async () => Response.json({ ok: true, job: job() }), () => call("POST", { action: "updateBooking", requestId: "SENTINEL-REQ-7731", operatorNotes: "SENTINEL-NOTE-7731" }));
    assert.notEqual(second.headers["x-correlation-id"], id, "a fresh attempt gets a fresh ID");
  } finally { await h.close(); }
});

test("failures are classified, effect-honest, never replayed and leak nothing, even when the sink is down", async () => {
  const { h, call } = await signedIn();
  try {
    let fetches = 0;
    const timeout = () => { fetches += 1; throw Object.assign(new Error("SENTINEL-PROVIDER-ERR-7731"), { name: "TimeoutError" }); };
    const res = await withFetch(timeout, () => call("POST", { action: "updateBooking", requestId: "SENTINEL-REQ-7731", operatorNotes: "SENTINEL-NOTE-7731" }));
    assert.equal(res.code, 504);
    assert.equal(fetches, 1, "no automatic replay of an uncertain write");
    const last = events().at(-1);
    assert.deepEqual([last.stage, last.outcome, last.code, last.effect, last.statusFamily], ["response", "unknown", "DEADLINE_EXCEEDED", "unknown", "timeout"]);
    assertClean();

    lines.length = 0;
    configureTelemetry({ sink: () => { throw new Error("sink offline"); } });
    const afterOutage = await withFetch(async () => Response.json({ ok: false, error: "SENTINEL-PROVIDER-ERR-7731 The workbook is busy." }), () => call("POST", { action: "updateBooking", requestId: "SENTINEL-REQ-7731", operatorNotes: "SENTINEL-NOTE-7731" }));
    assert.equal(afterOutage.body.ok, false, "a telemetry outage changes neither status nor body");
    assert.equal(JSON.stringify(afterOutage.body).includes("SENTINEL"), false);
    configureTelemetry({ sink: line => lines.push(line) });

    const denied = await call("POST", { action: "linkBilling", requestId: "SENTINEL-REQ-7731", invoiceId: "inv:SENTINEL-URL-7731" });
    assert.equal(denied.code, 403);
    const d = events().at(-1);
    assert.deepEqual([d.stage, d.outcome, d.code], ["authorize", "denied", "ACTION_DENIED"]);
    assertClean();

    lines.length = 0;
    const anon = await h.send(jobsHandler, { method: "GET", headers: h.headers() });
    assert.equal(anon.code, 401);
    assert.deepEqual([events()[0].stage, events()[0].outcome, events()[0].code], ["session", "denied", "SESSION_EXPIRED"]);
  } finally { await h.close(); }
});

test("sign-in, callback and logout emit lifecycle events without identity or provider detail", async () => {
  const h = await identityHarness();
  try {
    await h.invite("alice@example.test");
    const ok = await h.login();
    assert.ok(ok.session);
    const names = events().map(e => e.service + ":" + e.stage + ":" + e.outcome + ":" + e.code);
    assert.ok(names.includes("session:login:ok:OK"));
    assert.ok(names.includes("authcb:login:ok:OK"));
    lines.length = 0;
    h.provider.claims = {};
    const denied = await h.login({ claims: { sub: "auth0|stranger", email: "stranger@example.test" } });
    assert.equal(denied.session, null);
    assert.ok(events().some(e => e.service === "authcb" && e.outcome === "denied" && e.code === "NOT_AUTHORIZED"));
    assert.equal(lines.join("").includes("stranger"), false);
    assertClean();
  } finally { await h.close(); }
});

function webhookRequest(raw, secret, url) {
  const bytes = Buffer.from(raw);
  const req = Readable.from([bytes]);
  req.method = "POST";
  req.headers = { "x-square-hmacsha256-signature": createHmac("sha256", secret).update(url).update(bytes).digest("base64") };
  return req;
}
const webhookResponse = () => ({ headers: {}, code: 200, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });

test("Square webhook logs dispositions with a keyed event reference, forwards correlation and stays provider-compatible", async () => {
  const env = { DASHBOARD_APPS_SCRIPT_URL: process.env.DASHBOARD_APPS_SCRIPT_URL, SQUARE_ENVIRONMENT: "sandbox", SQUARE_SANDBOX_MERCHANT_ID: "MERCHANT-1", SQUARE_WEBHOOK_TOKEN: "synthetic-webhook-token-at-least-32-characters",
    SQUARE_WEBHOOK_SIGNATURE_KEY: "synthetic-signature-key", SQUARE_WEBHOOK_NOTIFICATION_URL: "https://dashboard.example/api/square-webhook" };
  const saved = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  try {
    const raw = JSON.stringify({ merchant_id: "MERCHANT-1", event_id: "EVENT-SENTINEL-7731", type: "invoice.payment_made", data: { id: "inv:INVOICE-SENTINEL-7731" } });
    const send = async (impl, secret = env.SQUARE_WEBHOOK_SIGNATURE_KEY) => withFetch(impl, async () => { const res = webhookResponse(); await webhookHandler(webhookRequest(raw, secret, env.SQUARE_WEBHOOK_NOTIFICATION_URL), res); return res; });
    const sent = [];
    const ok = await send(async (_url, options) => { sent.push(JSON.parse(options.body)); return { ok: true, json: async () => ({ ok: true, processed: true }) }; });
    assert.equal(ok.code, 200);
    assert.deepEqual(ok.body, { ok: true }, "provider-visible body unchanged");
    assert.equal(sent[0].correlationId, ok.headers["x-correlation-id"]);
    const done = events().at(-1);
    assert.deepEqual([done.stage, done.outcome, done.disposition], ["response", "ok", "reconciled"]);
    assert.match(done.opRef, /^[0-9a-f]{16}$/);

    lines.length = 0;
    const pending = await send(async () => { throw Object.assign(new Error("SENTINEL-PROVIDER-ERR-7731"), { name: "TimeoutError" }); });
    assert.equal(pending.code, 503);
    assert.equal(pending.headers["retry-after"], "30");
    const p = events().at(-1);
    assert.deepEqual([p.outcome, p.code, p.disposition, p.statusFamily], ["pending", "RECONCILIATION_PENDING", "pending", "timeout"]);

    lines.length = 0;
    const forged = await send(async () => { throw Error("must not be reached"); }, "wrong-signature-key");
    assert.equal(forged.code, 403);
    assert.deepEqual([events().at(-1).stage, events().at(-1).outcome, events().at(-1).code], ["signature", "denied", "SIGNATURE_INVALID"]);
    assert.equal(lines.join("").includes("SENTINEL"), false, "no event or resource ID ever reaches the log");
  } finally { for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } }
});

test("the Script validates the gateway correlation ID, logs a closed event and never logs payload content", () => {
  const h = scriptHarness();
  const logs = [];
  h.context.console = { log: line => logs.push(line) };
  const id = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  const body = { token: h.properties.DASHBOARD_API_TOKEN, action: "updateBooking", requestId: "REQ-1", operatorNotes: "SENTINEL-NOTE-7731" };
  const post = payload => JSON.parse(h.context.doPost({ postData: { contents: JSON.stringify(payload) } }).text);
  const nowMs = Date.parse(h.state.now);
  assert.equal(post({ ...withAssertion(body, { nowMs }), correlationId: id }).ok, true, "correlation is outside the signed command");
  const parsed = logs.map(line => JSON.parse(line));
  assert.deepEqual(parsed.map(e => e.stage + ":" + e.outcome), ["dispatch:started", "response:ok"]);
  assert.ok(parsed.every(e => e.correlationId === id && e.service === "script" && e.action === "updateBooking" && e.v === 1));
  assert.equal(logs.join("").includes("SENTINEL"), false);
  assert.equal(logs.join("").includes("REQ-1"), false);
  assert.equal(logs.join("").includes(h.properties.DASHBOARD_API_TOKEN), false);
  // The raw Script line, unmodified, must be readable by the operations summary (finding F1).
  for (const line of logs) assert.ok(parseEvent(line), "Script telemetry parses as a v1 event: " + line);

  logs.length = 0;
  const bad = post({ ...withAssertion({ ...body, operatorNotes: "x" }, { nowMs }), correlationId: "SENTINEL-NOTE-7731" });
  assert.equal(bad.ok, true, "a malformed ID does not block work");
  assert.equal(logs.map(line => JSON.parse(line)).some(e => e.code === "CORRELATION_MISMATCH"), true);
  assert.equal(logs.join("").includes("SENTINEL"), false);
  // The runbook's integrity page must fire from the Script's own, unmodified lines.
  const exported = parseLog(logs.join("\n"));
  assert.equal(exported.rejected, 0, "no Script line is dropped by the operations parser");
  assert.deepEqual(evaluateAlerts(exported.events, nowMs + 1000).map(a => a.rule), ["integrity"]);
  assert.equal(exported.events[0].env, "development", "an unset DASHBOARD_ENV is reported as development");
  h.properties.DASHBOARD_ENV = "preview";
  logs.length = 0;
  post({ ...withAssertion({ ...body, operatorNotes: "y" }, { nowMs }), correlationId: id });
  assert.ok(logs.length && logs.every(line => parseEvent(line)?.env === "preview"), "DASHBOARD_ENV sets the Script envelope");
  h.properties.DASHBOARD_ENV = "SENTINEL-NOTE-7731";
  logs.length = 0;
  post({ ...withAssertion({ ...body, operatorNotes: "z" }, { nowMs }), correlationId: id });
  assert.ok(logs.every(line => parseEvent(line)?.env === "development") && !logs.join("").includes("SENTINEL"), "an unknown value is never echoed");

  logs.length = 0;
  assert.equal(post({ ...body, correlationId: id }).error, "Unauthorized.");
  const denied = JSON.parse(logs.at(-1));
  assert.deepEqual([denied.outcome, denied.code, denied.correlationId], ["denied", "AUTH_REJECTED", id]);
  h.context.console = undefined;
  assert.equal(typeof post({ ...withAssertion(body, { nowMs }), correlationId: id }).ok, "boolean", "requests still complete with logging unavailable");
});

test("the browser fault collector is origin-bound, schema-closed, rate-limited and stores no text", async () => {
  const h = await identityHarness();
  try {
    const send = (body, headers = {}) => h.send(reportHandler, { method: "POST", body, headers: h.headers(headers) });
    const ok = await send({ kind: "render", name: "TypeError", ref: "a1b2c3d4" });
    assert.equal(ok.code, 204);
    assert.deepEqual([events().at(-1).service, events().at(-1).code], ["report", "UI_RENDER"]);
    for (const body of [{ kind: "render", message: "SENTINEL-NOTE-7731" }, { kind: "other" }, { kind: "render", name: "SENTINEL-NAME-7731" }, { kind: "render", ref: "SENTINEL-URL-7731" }, []]) {
      assert.equal((await send(body)).code, 400);
    }
    assert.equal((await send({ kind: "render" }, { origin: "https://evil.example" })).code, 403);
    assertClean();
    lines.length = 0;
    for (let i = 0; i < 25; i += 1) await send({ kind: "unhandled" });
    assert.equal(events().filter(e => e.code === "UI_UNHANDLED").length, 19, "20 per minute per address including the first report; excess reports are dropped, not queued");
    assert.equal((await h.send(reportHandler, { method: "GET" })).code, 405);

    // F3: a distributed sender is bounded by an environment-wide ceiling, and traffic over it creates no per-address counter rows.
    h.clock.ms += 120_000;
    lines.length = 0;
    for (let i = 0; i < 70; i += 1) assert.equal((await send({ kind: "transport" }, { "x-vercel-forwarded-for": `203.0.113.${i}` })).code, 204);
    assert.equal(events().filter(e => e.code === "UI_TRANSPORT").length, 60, "only REPORT_ENV_BUDGET reports per minute are recorded");
    const rows = await h.db.query("SELECT count(*)::int AS n FROM rate_buckets WHERE key LIKE 'ui-report:%' AND window_start = $1", [Math.floor(h.clock.ms / 60000) * 60]);
    assert.equal(rows.rows[0].n, 60, "over-ceiling reports never reach the per-address counter");
  } finally { await h.close(); }
});

test("health: public shell probe reveals only build; deep readiness needs a bearer and reports pass/fail only", async () => {
  const h = await identityHarness();
  const saved = process.env.HEALTH_PROBE_TOKEN;
  try {
    process.env.HEALTH_PROBE_TOKEN = "synthetic-health-probe-token-32-chars-minimum";
    const shell = await h.send(healthHandler, { method: "GET" });
    assert.deepEqual(shell.body, { ok: true, build: "unknown" });
    const head = await h.send(healthHandler, { method: "HEAD", headers: h.headers({ authorization: "Bearer " + process.env.HEALTH_PROBE_TOKEN }) });
    assert.deepEqual([head.code, head.body], [200, undefined], "HEAD answers the shell probe with headers only, never readiness detail");
    assert.equal((await h.send(healthHandler, { method: "POST" })).code, 405);
    const wrong = await h.send(healthHandler, { method: "GET", headers: h.headers({ authorization: "Bearer wrong" }) });
    assert.deepEqual(wrong.body, shell.body, "a wrong token learns nothing");
    const deep = await h.send(healthHandler, { method: "GET", headers: h.headers({ authorization: "Bearer " + process.env.HEALTH_PROBE_TOKEN }) });
    assert.equal(deep.body.checks.identityDatabase, "ok");
    assert.equal(deep.body.checks.scriptTarget, "ok");
    assert.equal(JSON.stringify(deep.body).includes("script.google.com"), false);
    h.rt.store.ping = async () => { throw new Error("db down SENTINEL-PROVIDER-ERR-7731"); };
    const down = await h.send(healthHandler, { method: "GET", headers: h.headers({ authorization: "Bearer " + process.env.HEALTH_PROBE_TOKEN }) });
    assert.equal(down.code, 503);
    assert.equal(down.body.checks.identityDatabase, "fail");
    assertClean(JSON.stringify(down.body) + lines.join("\n"));
  } finally { if (saved === undefined) delete process.env.HEALTH_PROBE_TOKEN; else process.env.HEALTH_PROBE_TOKEN = saved; await h.close(); }
});

const NOW = Date.parse("2026-12-18T12:00:00Z");
const ev = (agoSeconds, fields) => JSON.stringify({ v: 1, ts: new Date(NOW - agoSeconds * 1000).toISOString(), env: "production", build: "abcdef123456", service: "jobs", action: "updateBooking", stage: "response", outcome: "ok", code: "OK", durationMs: 100, ...fields });

test("operations summary ignores foreign lines and reports attempts, refusals, dependency errors and latency", () => {
  const text = [ev(10, {}), ev(20, { outcome: "denied", stage: "authorize", code: "ACTION_DENIED" }), ev(30, { outcome: "unknown", code: "DEADLINE_EXCEEDED", effect: "unknown", durationMs: 15000, provider: "script" }),
    "plain text SENTINEL-NOTE-7731", JSON.stringify({ v: 1, ts: "2026-12-18T11:00:00Z", note: "SENTINEL-NOTE-7731" }), ev(40, { outcome: "started", stage: "dispatch" })].join("\n");
  const { events: parsed, rejected } = parseLog(text);
  assert.equal(parsed.length, 4);
  assert.equal(rejected, 1, "a JSON line with an unknown field is rejected, not interpreted");
  const [row] = summarize(parsed);
  assert.deepEqual([row.attempts, row.ok, row.refused, row.dependencyErrors, row.timeouts], [2, 1, 1, 1, 1]);
  assert.equal(row.errorRate, 0.5);
  assert.equal(JSON.stringify(row).includes("SENTINEL"), false);
});

test("alert conditions fire on trial thresholds, stay quiet below them and previews contain only closed fields", () => {
  const dep = (ago, extra = {}) => ev(ago, { outcome: "unknown", code: "UPSTREAM_UNAVAILABLE", provider: "script", effect: "unknown", ...extra });
  const rules = text => evaluateAlerts(parseLog(text).events, NOW).map(a => a.rule);
  assert.deepEqual(rules([dep(60), dep(120)].join("\n")), [], "two failures are below the sparse-traffic trigger");
  assert.deepEqual(rules([dep(60), dep(120), dep(180)].join("\n")), ["dependency:script"]);
  assert.deepEqual(rules([dep(300), dep(240), ev(200, { provider: "script" }), dep(120), dep(60)].join("\n")), [], "a success resets the consecutive count");
  assert.deepEqual(rules(Array.from({ length: 5 }, (_, i) => ev(30 + i, { outcome: "denied", stage: "session", code: "SESSION_EXPIRED" })).join("\n")), ["denial-burst"]);
  assert.deepEqual(rules(ev(5, { effect: "partial", outcome: "failed", code: "RECONCILIATION_REQUIRED" })), ["integrity"]);
  const slow = (offset) => Array.from({ length: 20 }, (_, i) => ev(offset + i, { durationMs: 9000 }));
  assert.deepEqual(rules([...slow(10), ...slow(320)].join("\n")), ["latency:fast"]);
  assert.deepEqual(rules(slow(10).join("\n")), [], "one window is not enough");
  assert.deepEqual(rules(ev(11 * 60, { service: "health", action: "health", stage: "probe" })), ["heartbeat-missing"]);
  // F5: an export with no probe at all is silent by default and pages when a probe is expected.
  assert.deepEqual(rules(ev(5, {})), []);
  const expected = evaluateAlerts(parseLog(ev(5, {})).events, NOW, undefined, { expectProbe: true });
  assert.deepEqual(expected.map(a => a.rule), ["heartbeat-missing"]);
  assert.match(expected[0]?.preview ?? "", /^heartbeat-missing \[\] health\/health probe unknown PROBE_FAILED/);
  assert.deepEqual(evaluateAlerts(parseLog(ev(60, { service: "health", action: "health", stage: "probe" })).events, NOW, undefined, { expectProbe: true }), [], "a recent probe satisfies the expectation");
  const hook = evaluateAlerts(parseLog(dep(10) + "\n" + dep(20) + "\n" + dep(30)).events, NOW)[0];
  assert.match(hook.preview, /dependency:script \[production\] jobs\/updateBooking response unknown UPSTREAM_UNAVAILABLE/);
  assert.match(hook.preview, /runbook=docs\/m6\.5\/RUNBOOK\.md/);
  assert.equal(alertPreview({ ...JSON.parse(dep(1)), code: "SENTINEL-NOTE-7731", service: "alice@example.test" }).includes("SENTINEL"), false);
  assert.equal(alertPreview({ ...JSON.parse(dep(1)), service: "alice@example.test" }).includes("alice"), false);
});

test("browser fault reports carry only a kind, an error class and a reference, are capped, and are off in demo", async () => {
  const { reportFault, _test } = await import("../src/lib/faultReport.js");
  const sent = [];
  const originalFetch = globalThis.fetch, originalWindow = globalThis.window;
  globalThis.fetch = async (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return new Response(null, { status: 204 }); };
  try {
    globalThis.window = { location: { search: "?demo=1" }, addEventListener() {} };
    reportFault("render", new TypeError("SENTINEL-NOTE-7731"), "a1b2c3d4");
    assert.equal(sent.length, 0, "demo never sends");
    globalThis.window = { location: { search: "" }, addEventListener() {} };
    _test.reset();
    reportFault("render", Object.assign(new TypeError("SENTINEL-NOTE-7731 alice@example.test"), { stack: "SENTINEL-URL-7731" }), "a1b2c3d4");
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.deepEqual(sent[0], { url: "/api/report", body: { kind: "render", name: "TypeError", ref: "a1b2c3d4" } });
    reportFault("unhandled", { message: "SENTINEL-NAME-7731" }, "not-a-ref");
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.deepEqual(sent[1].body, { kind: "unhandled" });
    for (let i = 0; i < 20; i += 1) { reportFault("unhandled", new Error("x")); await new Promise(resolve => setTimeout(resolve, 1)); }
    assert.ok(sent.length <= 5, "a fault loop cannot flood the collector");
    assertClean(JSON.stringify(sent));
  } finally { globalThis.fetch = originalFetch; globalThis.window = originalWindow; }
});
