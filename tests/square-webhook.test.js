import test, { afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { Readable } from "node:stream";
import handler, { config } from "../api/square-webhook.js";

const settings = {
  DASHBOARD_APPS_SCRIPT_URL: "https://script.google.com/macros/s/synthetic/exec",
  SQUARE_ENVIRONMENT: "sandbox", SQUARE_SANDBOX_MERCHANT_ID: "MERCHANT-1",
  SQUARE_WEBHOOK_TOKEN: "synthetic-webhook-token-at-least-32-characters",
  SQUARE_WEBHOOK_SIGNATURE_KEY: "synthetic-signature-key", SQUARE_WEBHOOK_NOTIFICATION_URL: "https://dashboard.example/api/square-webhook",
};
let original, originalFetch, forwarded;
beforeEach(() => {
  original = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  Object.assign(process.env, settings); originalFetch = globalThis.fetch; forwarded = [];
  globalThis.fetch = async (_url, options) => { forwarded.push(JSON.parse(options.body)); return { ok: true, json: async () => ({ ok: true, processed: true }) }; };
});
afterEach(() => {
  for (const [key, value] of Object.entries(original)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  globalThis.fetch = originalFetch;
});
function response() { return { headers: {}, code: 200, setHeader(k, v) { this.headers[k] = v; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } }; }
const event = { merchant_id: "MERCHANT-1", event_id: "EVENT-1", type: "invoice.payment_made", data: { id: "inv:INVOICE-1", object: { invoice: { status: "PAID", private: "never forward" } } } };
function signed(raw, url = settings.SQUARE_WEBHOOK_NOTIFICATION_URL) { return createHmac("sha256", settings.SQUARE_WEBHOOK_SIGNATURE_KEY).update(url).update(raw).digest("base64"); }
async function send(raw = JSON.stringify(event), overrides = {}) {
  const bytes = Buffer.from(raw);
  const req = Readable.from([bytes.subarray(0, 7), bytes.subarray(7)]);
  req.method = "POST"; req.headers = { "x-square-hmacsha256-signature": signed(bytes) };
  Object.assign(req, overrides);
  const res = response(); await handler(req, res); return res;
}

test("webhook authenticates exact raw bytes and forwards only lookup IDs via independent server token", async () => {
  assert.equal(config.api.bodyParser, false);
  const res = await send(JSON.stringify(event, null, 2));
  assert.equal(res.code, 200);
  assert.equal(res.headers["Cache-Control"], "no-store, private");
  assert.deepEqual(forwarded.map(({ correlationId, ...rest }) => { assert.match(correlationId, /^[0-9a-f-]{36}$/); return rest; }), [{ action: "squareWebhook", token: settings.SQUARE_WEBHOOK_TOKEN, eventId: "EVENT-1", resourceType: "invoice", resourceId: "inv:INVOICE-1" }]);
  assert.equal(JSON.stringify(res.body).includes(settings.SQUARE_WEBHOOK_TOKEN), false);
});

test("tampered body, wrong URL and malformed signature fail before upstream access", async () => {
  const raw = JSON.stringify(event);
  for (const signature of [undefined, "bad", signed(raw + " "), signed(raw, "https://wrong.example/api/square-webhook")]) {
    const res = await send(raw, { headers: { "x-square-hmacsha256-signature": signature } });
    assert.equal(res.code, 403);
  }
  assert.equal(forwarded.length, 0);
});

test("protected Preview uses the exact configured subscription URL in its signature", async () => {
  const url = `${settings.SQUARE_WEBHOOK_NOTIFICATION_URL}?x-vercel-protection-bypass=synthetic-preview-secret`;
  process.env.SQUARE_WEBHOOK_NOTIFICATION_URL = url;
  const raw = JSON.stringify(event);
  assert.equal((await send(raw)).code, 403);
  assert.equal(forwarded.length, 0);
  const res = await send(raw, { headers: { "x-square-hmacsha256-signature": signed(raw, url) } });
  assert.equal(res.code, 200);
  assert.equal(forwarded.length, 1);
  assert.doesNotMatch(JSON.stringify([forwarded, res]), /synthetic-preview-secret/);
});

test("webhook notification URLs reject unrelated and ambiguous query parameters", async () => {
  for (const suffix of ["?other=value", "?x-vercel-protection-bypass=", "?x-vercel-protection-bypass=one&x-vercel-protection-bypass=two", "?x-vercel-protection-bypass=one&x-vercel-set-bypass-cookie=true", "?x-vercel-protection-bypass=one#fragment"]) {
    process.env.SQUARE_WEBHOOK_NOTIFICATION_URL = settings.SQUARE_WEBHOOK_NOTIFICATION_URL + suffix;
    assert.equal((await send()).code, 503);
  }
  assert.equal(forwarded.length, 0);
});

test("wrong merchant, malformed JSON or resource ID and oversized bodies are rejected", async () => {
  assert.equal((await send(JSON.stringify({ ...event, merchant_id: "OTHER" }))).code, 403);
  assert.equal((await send("{")).code, 400);
  assert.equal((await send(JSON.stringify({ ...event, data: { id: "../invoices" } }))).code, 400);
  assert.equal((await send("x".repeat(256 * 1024 + 1))).code, 413);
  assert.equal(forwarded.length, 0);
});

test("unsupported events acknowledge without forwarding and refund events forward actual resource IDs", async () => {
  assert.equal((await send(JSON.stringify({ ...event, type: "customer.updated" }))).code, 200);
  assert.equal(forwarded.length, 0);
  assert.equal((await send(JSON.stringify({ ...event, type: "refund.updated", data: { id: "REFUND-1" } }))).code, 200);
  assert.equal(forwarded[0].resourceType, "refund");
  assert.equal(forwarded[0].resourceId, "REFUND-1");
});

test("repeated notifications remain safely retryable and failed durable processing is never acknowledged", async () => {
  assert.equal((await send()).code, 200);
  assert.equal((await send()).code, 200);
  for (const failure of [async () => { throw Error("secret failure"); }, async () => ({ ok: false, status: 401 }), async () => ({ ok: true, json: async () => ({ ok: false, error: "private" }) })]) {
    globalThis.fetch = failure;
    const res = await send();
    assert.equal(res.code, 503);
    assert.equal(JSON.stringify(res.body).includes("private"), false);
  }
});

test("wrong environment, missing secrets, unsafe destinations and unsupported methods fail closed", async () => {
  assert.equal((await send(undefined, { method: "GET" })).code, 405);
  for (const [key, value] of [["SQUARE_ENVIRONMENT", "production"], ["SQUARE_WEBHOOK_TOKEN", "short"], ["SQUARE_WEBHOOK_SIGNATURE_KEY", ""], ["SQUARE_SANDBOX_MERCHANT_ID", ""], ["SQUARE_WEBHOOK_NOTIFICATION_URL", "http://dashboard.example/api/square-webhook"], ["DASHBOARD_APPS_SCRIPT_URL", "https://attacker.example"]]) {
    process.env[key] = value;
    assert.equal((await send()).code, 503);
    process.env[key] = settings[key];
  }
  assert.equal(forwarded.length, 0);
});

test("a generic or contradictory Script acknowledgement cannot retire a signed event", async () => {
  for (const reply of [{ ok: true }, { ok: true, processed: false }, { ok: true, processed: true, duplicate: "true" }]) {
    globalThis.fetch = async () => Response.json(reply);
    assert.equal((await send()).code, 503);
  }
});

test("a slow Script is answered inside Square's window with a retryable 503, never acknowledged, and not retried in-process", async () => {
  let calls = 0, deadline;
  globalThis.fetch = async (_url, options) => {
    calls += 1; deadline = options.signal;
    throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
  };
  const res = await send();
  assert.equal(res.code, 503);
  assert.equal(res.headers["Retry-After"], "30");
  assert.equal(res.body.ok, false);
  assert.equal(calls, 1, "Square owns delivery retries; the gateway never replays");
  assert.ok(deadline instanceof AbortSignal, "the forward is bounded");
  assert.equal(JSON.stringify(res.body).includes("aborted"), false);
});
