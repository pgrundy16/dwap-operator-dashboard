import assert from "node:assert/strict";
import { test } from "node:test";
import { harness } from "./helpers/square-harness.js";
import { withAssertion, ACTOR } from "./helpers/relay.js";

const post = (h, payload) => JSON.parse(h.context.doPost({ postData: { contents: JSON.stringify(payload) } }).text);
const valid = h => ({ token: h.properties.DASHBOARD_API_TOKEN, action: "updateBooking", requestId: "REQ-1", operatorNotes: "Synthetic note" });
const nowMs = h => Date.parse(h.state.now);

test("Script admits a gateway command only with a valid, one-use, exactly bound assertion", () => {
  const h = harness();
  const signed = withAssertion(valid(h), { nowMs: nowMs(h) });
  assert.equal(post(h, signed).ok, true, "baseline accepted");
  assert.equal(post(h, signed).error, "Unauthorized.", "replay of the same assertion is refused");
  const before = JSON.stringify(h.sheets);

  const attempts = {
    "no assertion": { ...valid(h) },
    "garbage": { ...valid(h), assertion: "a.b" },
    "wrong key": withAssertion(valid(h), { nowMs: nowMs(h), key: "another-independent-relay-key-32-characters" }),
    "expired": withAssertion(valid(h), { nowMs: nowMs(h) - 60_000 }),
    "from the future": withAssertion(valid(h), { nowMs: nowMs(h) + 120_000 }),
    "other scope": withAssertion(valid(h), { nowMs: nowMs(h), scope: "other-workbook" }),
    "actor is not an id": withAssertion(valid(h), { nowMs: nowMs(h), actor: "admin" }),
    "unknown role": withAssertion(valid(h), { nowMs: nowMs(h), role: "owner" }),
  };
  // Tampering after signing: the digest binds the exact command.
  const tampered = withAssertion(valid(h), { nowMs: nowMs(h) });
  tampered.operatorNotes = "Different note";
  attempts.tampered = tampered;
  const retargeted = withAssertion(valid(h), { nowMs: nowMs(h) });
  retargeted.requestId = "REQ-2";
  attempts.retargeted = retargeted;
  const reaction = withAssertion({ ...valid(h), action: "confirmBooking", operatorNotes: undefined, jobId: undefined }, { nowMs: nowMs(h) });
  reaction.action = "updateBooking";
  attempts["other action"] = reaction;
  for (const [name, payload] of Object.entries(attempts)) {
    const result = post(h, payload);
    assert.equal(result.ok, false, name);
    assert.equal(result.error, "Unauthorized.", name);
  }
  assert.equal(JSON.stringify(h.sheets), before, "denials never touch the workbook");
  assert.equal(h.state.calls.length, 0, "or any provider");
});

test("Script enforces role and recent-factor rules independently of the gateway", () => {
  const h = harness();
  const link = { token: h.properties.DASHBOARD_API_TOKEN, action: "linkBilling", requestId: "REQ-1", invoiceId: "inv:INVOICE-1" };
  assert.equal(post(h, withAssertion(link, { nowMs: nowMs(h), role: "operator" })).error, "Unauthorized.");
  assert.equal(post(h, withAssertion({ ...link }, { nowMs: nowMs(h), role: "admin", mfaAgeSeconds: 600 })).error, "Unauthorized.", "stale factor for an override");
  const fresh = post(h, withAssertion({ ...link }, { nowMs: nowMs(h), role: "admin", mfaAgeSeconds: 10 }));
  assert.notEqual(fresh.error, "Unauthorized.", "a fresh factor passes the gate and reaches business validation");
  const correct = { token: h.properties.DASHBOARD_API_TOKEN, action: "correctTerminalReason", requestId: "REQ-1", reasonCode: "OTHER", reasonNote: "Synthetic correction" };
  assert.equal(post(h, withAssertion(correct, { nowMs: nowMs(h), role: "operator" })).error, "Unauthorized.");
  assert.equal(post(h, withAssertion({ ...correct }, { nowMs: nowMs(h), role: "admin", mfaAgeSeconds: 900 })).error, "Unauthorized.");
});

test("Script refuses work when the gateway's request deadline has passed or the relay is unconfigured", () => {
  const h = harness();
  h.state.now = "2026-12-07T15:00:30Z";
  const late = withAssertion(valid(h), { nowMs: Date.parse("2026-12-07T15:00:00Z") });
  assert.equal(post(h, late).error, "Unauthorized.", "30 s after issue is past both the deadline and the TTL");
  h.state.now = "2026-12-07T15:00:00Z";
  delete h.properties.DASHBOARD_RELAY_KEY;
  assert.equal(post(h, withAssertion(valid(h), { nowMs: nowMs(h) })).error, "Dashboard relay is not configured.");
});

test("attribution: new terminal intents name the verified operator and legacy history stays legacy", () => {
  const h = harness();
  assert.equal(h.context.terminalActor_(), "legacy_shared_session");
  h.context.currentActor_ = { id: ACTOR, role: "admin", operationId: "op" };
  assert.equal(h.context.terminalActor_(), "operator:" + ACTOR);
  for (const actor of ["authenticated_dashboard_session", "legacy_shared_session", "operator:" + ACTOR]) assert.equal(h.context.validTerminalActor_(actor), true);
  for (const actor of ["admin", "operator:", "operator:not-a-uuid", "", undefined, "authenticated_dashboard_session ", null]) assert.equal(h.context.validTerminalActor_(actor), false, String(actor));
});

test("the Square webhook relay is independent of human identity", () => {
  const h = harness();
  const webhook = { action: "squareWebhook", token: h.properties.SQUARE_WEBHOOK_TOKEN, eventId: "EVENT-1", resourceType: "invoice", resourceId: "inv:INVOICE-1" };
  assert.notEqual(post(h, webhook).error, "Unauthorized.");
  // A human assertion never authorizes the webhook action, and the webhook token never authorizes a dashboard action.
  const asHuman = withAssertion({ ...webhook, token: h.properties.DASHBOARD_API_TOKEN }, { nowMs: nowMs(h) });
  assert.equal(post(h, asHuman).ok, false);
  const swapped = withAssertion({ ...valid(h), token: h.properties.SQUARE_WEBHOOK_TOKEN }, { nowMs: nowMs(h) });
  assert.equal(post(h, swapped).error, "Unauthorized.");
});

test("lock waits never outlive the gateway's request deadline, and a busy workbook is reported as safely retryable", () => {
  const h = harness();
  const read = { token: h.properties.DASHBOARD_API_TOKEN, action: "updateBooking", requestId: "REQ-1", operatorNotes: "Synthetic note" };
  assert.equal(post(h, withAssertion(read, { nowMs: nowMs(h) })).ok, true);
  assert.ok(h.state.lockWaits[0] <= 10000 && h.state.lockWaits[0] >= 1000, "20 s default is clamped to the gateway's 12 s budget less a readback reserve: " + h.state.lockWaits[0]);
  // A competing holder: the next acquire times out. Nothing was written, and the message says so without internal detail.
  h.state.acquired += 1;
  const before = JSON.stringify(h.sheets);
  const busy = post(h, withAssertion({ ...read, operatorNotes: "Another note" }, { nowMs: nowMs(h) }));
  assert.equal(busy.ok, false);
  assert.equal(busy.error, "The workbook is busy. Try again in a moment.");
  assert.equal(JSON.stringify(h.sheets), before);
  h.state.released += 1;
});
