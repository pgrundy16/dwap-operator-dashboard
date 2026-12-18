import assert from "node:assert/strict";
import { test } from "node:test";
import { identityHarness, RELAY_KEY } from "./helpers/identity.js";
import jobsHandler from "../api/jobs.js";
import { commandDigest } from "../server/identity/assertion.js";
import { createHmac } from "node:crypto";

process.env.DASHBOARD_APPS_SCRIPT_URL = "https://script.google.com/macros/s/synthetic/exec";
process.env.DASHBOARD_API_TOKEN = "synthetic-test-token-for-api-gateway-only";

const job = (extra = {}) => ({ requestId: "REQ-1", jobId: "J", status: "NEW", customerName: "Synthetic", ...extra });
async function setup(role = "operator") {
  const h = await identityHarness();
  await h.invite("alice@example.test", role);
  const { session } = await h.login();
  const call = (method, body, headers = {}) => h.send(jobsHandler, { method, body, headers: h.headers({ cookie: session, ...headers }) });
  return { h, session, call };
}
const withFetch = async (impl, fn) => { const original = globalThis.fetch; globalThis.fetch = impl; try { return await fn(); } finally { globalThis.fetch = original; } };

test("every dispatch carries an assertion bound to the actor, scope, action and exact command", async () => {
  const { h, call } = await setup("operator");
  try {
    const sent = [];
    await withFetch(async (_url, options) => { sent.push(JSON.parse(options.body)); return Response.json({ ok: true, job: job({ operatorNotes: "x" }) }); }, async () => {
      const res = await call("POST", { action: "updateBooking", requestId: "REQ-1", operatorNotes: "x" });
      assert.equal(res.code, 200);
    });
    const { assertion, token, correlationId, ...command } = sent[0];
    assert.match(correlationId, /^[0-9a-f-]{36}$/, "correlation travels beside, not inside, the signed command");
    assert.equal(token, process.env.DASHBOARD_API_TOKEN);
    const [body, signature] = assertion.split(".");
    assert.equal(signature, createHmac("sha256", RELAY_KEY).update(body).digest("base64url"));
    const claims = JSON.parse(Buffer.from(body, "base64url"));
    assert.equal(claims.act, "updateBooking"); assert.equal(claims.rid, "REQ-1"); assert.equal(claims.scp, "dwap"); assert.equal(claims.role, "operator");
    assert.equal(claims.dig, commandDigest(command));
    assert.equal(claims.exp - claims.iat, 30);
    assert.match(claims.sub, /^[0-9a-f-]{36}$/);
    assert.equal(JSON.stringify(sent[0]).includes("alice@example.test"), false, "no email or provider subject travels to the Script");
    const { rows } = await h.db.query("SELECT actor_id, action, result, target_ref FROM audit_events WHERE action = 'updateBooking' ORDER BY id");
    assert.deepEqual(rows.map(r => r.result), ["allowed", "ok"], "intent is written before the call, outcome after readback");
    assert.equal(rows[0].actor_id, claims.sub);
    assert.equal(rows[0].target_ref, "REQ-1");
  } finally { await h.close(); }
});

test("roles and step-up are enforced before any dispatch, and denials are audited", async () => {
  const { h, call } = await setup("operator");
  try {
    let calls = 0;
    await withFetch(async () => { calls += 1; return Response.json({ ok: true, job: job() }); }, async () => {
      for (const body of [{ action: "linkBilling", requestId: "REQ-1", invoiceId: "inv:1" }, { action: "correctTerminalReason", requestId: "REQ-1", reasonCode: "OTHER", reasonNote: "Synthetic note" }]) {
        const res = await call("POST", body);
        assert.equal(res.code, 403); assert.equal(res.body.code, "ACTION_DENIED"); assert.equal(res.body.effect, "none");
      }
      assert.equal(calls, 0);
    });
    const { rows } = await h.db.query("SELECT result, code FROM audit_events WHERE result = 'denied'");
    assert.equal(rows.length, 2);
  } finally { await h.close(); }

  const admin = await setup("admin");
  try {
    let calls = 0;
    await withFetch(async () => { calls += 1; return Response.json({ ok: true, job: job({ squareBilling: { schemaVersion: 1, environment: "sandbox", requestId: "REQ-1", invoiceId: "inv:1", status: "UNPAID", checkedAt: "2026-12-17T20:00:00Z", intent: { quoteCents: 10000, depositCents: 1000 } } }) }); }, async () => {
      admin.h.clock.ms += 6 * 60_000; // factor is now older than five minutes
      const stale = await admin.call("POST", { action: "linkBilling", requestId: "REQ-1", invoiceId: "inv:1" });
      assert.equal(stale.code, 403); assert.equal(stale.body.code, "STEP_UP_REQUIRED"); assert.equal(stale.body.next, "step_up");
      assert.equal(calls, 0);
    });
  } finally { await admin.h.close(); }
});

test("an unauthenticated, cross-origin or unconfigured request never reaches the Script", async () => {
  const { h, session, call } = await setup("operator");
  try {
    let calls = 0;
    await withFetch(async () => { calls += 1; return Response.json({ ok: true, jobs: [] }); }, async () => {
      assert.equal((await h.send(jobsHandler, { method: "GET", headers: h.headers() })).code, 401);
      assert.equal((await call("POST", { action: "confirmBooking", requestId: "REQ-1" }, { origin: "https://evil.example" })).code, 403);
      assert.equal((await call("POST", { action: "confirmBooking", requestId: "REQ-1" }, { "sec-fetch-site": "cross-site" })).code, 403);
      assert.equal((await call("POST", { action: "squareWebhook", requestId: "REQ-1" })).code, 400, "the webhook action is not a human command");
      assert.equal((await call("POST", { action: "invite", email: "x@example.test" })).code, 400);
      h.clock.ms += 31 * 60_000;
      assert.equal((await h.send(jobsHandler, { method: "GET", headers: h.headers({ cookie: session }) })).code, 401);
      assert.equal(calls, 0);
    });
  } finally { await h.close(); }
});

test("per-actor budgets return a bounded 429 before any upstream work, and a store outage denies writes", async () => {
  const { h, call } = await setup("operator");
  try {
    let calls = 0;
    await withFetch(async () => { calls += 1; return Response.json({ ok: true, job: job() }); }, async () => {
      const codes = [];
      for (let i = 0; i < 7; i += 1) codes.push((await call("POST", { action: "verifyDeposit", requestId: "REQ-1", paymentId: "PAY-1" })).code);
      assert.equal(codes.filter(code => code === 429).length, 2, "billing allows five a minute");
      assert.ok(calls <= 5);
      const limited = await call("POST", { action: "verifyDeposit", requestId: "REQ-1", paymentId: "PAY-1" });
      assert.equal(limited.body.code, "RATE_LIMITED"); assert.ok(Number(limited.headers["retry-after"]) >= 1);
      const before = calls;
      h.rt.store.audit = async () => { throw Error("audit store down"); };
      h.clock.ms += 61_000;
      const refused = await call("POST", { action: "updateBooking", requestId: "REQ-1", operatorNotes: "x" });
      assert.equal(refused.code, 503, "no durable audit intent, no side effect");
      assert.equal(calls, before);
    });
  } finally { await h.close(); }
});

test("an ambiguous upstream outcome is reported as unknown and is never retried or replayed by the gateway", async () => {
  const { h, call } = await setup("operator");
  try {
    for (const failure of [
      async () => { throw Object.assign(new Error("deadline"), { name: "TimeoutError" }); },
      async () => { throw new Error("socket hang up with private marker SECRET-MARKER"); },
      async () => Response.json({ ok: true, job: { requestId: "OTHER" } }),
    ]) {
      let calls = 0;
      await withFetch(async (...args) => { calls += 1; return failure(...args); }, async () => {
        h.clock.ms += 61_000;
        const res = await call("POST", { action: "createBilling", requestId: "REQ-1" });
        assert.ok([502, 504].includes(res.code));
        assert.equal(res.body.effect, "unknown");
        assert.equal(calls, 1, "exactly one dispatch");
        assert.equal(JSON.stringify(res.body).includes("SECRET-MARKER"), false);
        assert.match(res.body.correlationId, /^[0-9a-f-]{36}$/);
      });
    }
    const { rows } = await h.db.query("SELECT result FROM audit_events WHERE action = 'createBilling' AND result <> 'allowed'");
    assert.deepEqual(rows.map(r => r.result), ["unknown", "unknown", "unknown"]);
  } finally { await h.close(); }
});

test("Script error text is mapped to a closed catalogue; unclassified text and private markers never reach the browser", async () => {
  const { h, call } = await setup("operator");
  try {
    const cases = [
      ["Job not found for request.", 404, "RECORD_MISSING", "Job not found for request."],
      ["Cannot confirm booking from status DONE.", 409, "CONFLICT", "Cannot confirm booking from status DONE."],
      ["Terminal transition is pending; retry it before other changes.", 409, "RECONCILIATION_REQUIRED", null],
      ["Saved booking values could not be verified.", 409, "RECONCILIATION_REQUIRED", "Saved booking values could not be verified.", "unknown"],
      ["Square deposit save could not be verified; reload and recheck.", 409, "RECONCILIATION_REQUIRED", null, "unknown"],
      ["Jobs event is saved, but the lead calendar event could not be removed. Retry confirmation to finish the transfer.", 409, "RECONCILIATION_REQUIRED", null, "partial"],
      ["Square billing provider request failed; reload and retry.", 409, "CONFLICT", null, "unknown"],
      ["Exception: row 7 customer jane@example.com SECRET-MARKER", 502, "UPSTREAM_REJECTED", "The job service rejected the request."],
      ["Unauthorized.", 502, "UPSTREAM_REJECTED", "The job service rejected the request."],
    ];
    for (const [message, status, code, text, effect] of cases) {
      await withFetch(async () => Response.json({ ok: false, error: message }), async () => {
        h.clock.ms += 61_000;
        const res = await call("POST", { action: "confirmBooking", requestId: "REQ-1" });
        assert.equal(res.code, status, message); assert.equal(res.body.code, code);
        if (text) assert.equal(res.body.error, text);
        if (effect) assert.equal(res.body.effect, effect, message);
        assert.equal(JSON.stringify(res.body).includes("SECRET-MARKER"), false);
        assert.equal(JSON.stringify(res.body).includes("jane@"), false);
      });
    }
  } finally { await h.close(); }
});

test("a busy workbook is a 503 with effect none, and it never claims a write may have happened", async () => {
  const { h, call } = await setup("operator");
  try {
    await withFetch(async () => Response.json({ ok: false, error: "The workbook is busy. Try again in a moment." }), async () => {
      const res = await call("POST", { action: "confirmBooking", requestId: "REQ-1" });
      assert.equal(res.code, 503); assert.equal(res.body.code, "LOCK_BUSY"); assert.equal(res.body.effect, "none"); assert.equal(res.body.category, "capacity");
    });
  } finally { await h.close(); }
});
