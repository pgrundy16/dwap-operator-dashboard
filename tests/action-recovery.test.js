import assert from "node:assert/strict";
import { test } from "node:test";
import {
  hasCommunicationOutcome,
  hasConfirmedCalendarEvent,
  hasPersistedActionReceipt,
  hasRecoveredInvoice,
  matchesExpectedFields,
  recoverSavedJob,
  selectBooking,
} from "../src/lib/actionRecovery.js";
import { fetchJobs, recordCommunication, updateBooking } from "../src/lib/api.js";

test("client readback after a lost or blank save response clears only matching durable state", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const approval = { kind: "CONFIRMATION", language: "en", channel: "EMAIL", approvedAt: "2026-10-01T10:00:00Z" };
  const before = { status: "CONFIRMED", jobId: "JOB-1", requestId: "REQ-1", operatorNotes: "Original",
    communications: { history: [{ ...approval, id: "message-1", status: "PENDING_EXTERNAL" }] } };
  const booking = { ...before, operatorNotes: "Updated" };
  const communication = { ...before, communications: { history: [{ ...approval, resolvedAt: "2026-10-01T11:00:00Z", id: "message-1", status: "SENT" }] } };
  for (const scenario of [
    { write: updateBooking, after: booking, matches: item => matchesExpectedFields(item, { operatorNotes: "Updated" }), mismatch: { ...booking, operatorNotes: "Other notes" } },
    { write: recordCommunication, after: communication, matches: item => hasCommunicationOutcome(item, "message-1", "SENT"), mismatch: { ...communication, communications: { history: [{ ...approval, resolvedAt: "2026-10-01T11:00:00Z", id: "other-message", status: "SENT" }] } } },
  ]) {
    for (const [fault, persisted] of [["lost", scenario.after], ["failed", before], ["mismatch", scenario.mismatch]]) {
      let stored = before;
      globalThis.fetch = async (_url, options) => {
        if (options.method === "POST") {
          stored = persisted;
          if (fault === "lost") throw Error("Connection lost following persistence");
          return new Response('{"ok":false,"error":""}', { status: 502 });
        }
        return Response.json({ ok: true, jobs: [stored] });
      };
      await assert.rejects(scenario.write({ requestId: before.requestId, ...(scenario.write === updateBooking ? { operatorNotes: "Updated" } : { operation: "resolve", messageId: "message-1", deliveryStatus: "SENT" }) }), /Could not reach the server|did not answer properly\. Refresh and check the booking.*\(code 502\)/);
      const recovered = await recoverSavedJob(async () => (await fetchJobs()).jobs[0], scenario.matches);
      assert.equal(Boolean(recovered), fault === "lost");
    }
  }
});

test("an action receipt requires matching persisted evidence on the requested booking", () => {
  const requestId = "REQ-1";
  for (const [field, before, after] of [
    ["squareBilling", { invoiceId: "invoice", cardPaidCents: 5000 }, { invoiceId: "invoice", cardPaidCents: 3000 }],
    ["squareDepositEvidence", { paymentId: "old" }, { paymentId: "requested" }],
    ["communications", { history: [{ id: "message-1", status: "PENDING_EXTERNAL" }] }, { history: [{ id: "message-1", status: "SENT" }] }],
    ["terminalState", { pending: { target: "LOST" } }, { history: [{ target: "LOST", reasonCode: "PRICE" }] }],
  ]) {
    const receipt = { requestId, [field]: after };
    const stale = { requestId, [field]: before };
    assert.equal(hasPersistedActionReceipt(structuredClone(receipt), receipt, requestId, field), true);
    assert.equal(hasPersistedActionReceipt(stale, receipt, requestId, field), false);
    assert.equal(hasPersistedActionReceipt(receipt, { requestId }, requestId, field), false);
    assert.equal(hasPersistedActionReceipt(receipt, { ...receipt, requestId: "OTHER" }, requestId, field), false);
  }
});

test("invoice recovery requires a fresh, complete association matching frozen amounts and identifiers", async () => {
  const original = { requestId: "REQ-1", quoteTotal: 200, depositAmount: 50 };
  const billing = { requestId: "REQ-1", environment: "sandbox", customerId: "customer", orderId: "order", invoiceId: "invoice",
    status: "UNPAID", publicUrl: "https://squareup.com/pay-invoice/synthetic", checkedAt: "2026-12-15T15:00:00Z",
    intent: { quoteCents: 20000, depositCents: 5000 } };
  const saved = { ...original, squareBilling: billing };
  assert.equal(await recoverSavedJob(async () => saved, job => hasRecoveredInvoice(job, original)), saved);
  assert.equal(hasRecoveredInvoice(saved, saved), false);
  assert.equal(hasRecoveredInvoice(saved, { ...original, squareBilling: { invoiceId: "different" } }), false);
  for (const patch of [{ status: "DRAFT" }, { publicUrl: "" }, { lastError: "Uncertain" }, { intent: { quoteCents: 15000, depositCents: 5000 } }]) {
    assert.equal(hasRecoveredInvoice({ ...saved, squareBilling: { ...billing, ...patch } }, original), false);
  }
});

test("recovered job actions require every requested field to match the saved record", () => {
  const job = { status: "DEPOSIT_SENT", quoteTotal: 200, depositAmount: 50, balanceDue: 150 };
  assert.equal(matchesExpectedFields(job, { status: "DEPOSIT_SENT", quoteTotal: 200, depositAmount: 50 }), true);
  assert.equal(matchesExpectedFields(job, { status: "DEPOSIT_SENT", quoteTotal: 200, depositAmount: 60 }), false);
  assert.equal(matchesExpectedFields(null, { status: "DEPOSIT_SENT" }), false);
});

test("communication recovery recognizes only the requested saved outcome", () => {
  const job = { communications: { history: [
    { id: "message-1", kind: "CONFIRMATION", channel: "EMAIL", language: "en", status: "SENT" },
    { id: "message-2", kind: "RESCHEDULE", channel: "QUO", language: "fr", status: "PENDING_EXTERNAL" },
  ] } };
  assert.equal(hasCommunicationOutcome(job, "message-1", "SENT"), true);
  assert.equal(hasCommunicationOutcome(job, "message-1", "FAILED"), false);
});

test("confirmation recovery requires both confirmed status and a saved Jobs event identity", () => {
  assert.equal(hasConfirmedCalendarEvent({ status: "CONFIRMED", calendarEventId: "event-1" }), true);
  assert.equal(hasConfirmedCalendarEvent({ status: "CONFIRMED", calendarEventId: "" }), false);
  assert.equal(hasConfirmedCalendarEvent({ status: "DEPOSIT_SENT", calendarEventId: "event-1" }), false);
});

test("refresh selects the same Request ID after a reorder despite identical display IDs", () => {
  const a = { jobId: "JOB-1", requestId: "A" };
  const b = { jobId: "JOB-1", requestId: "B" };
  const selected = selectBooking([a, b], "B");
  assert.equal(selected, b);
  assert.equal(selectBooking([{ ...b }, { ...a }], selected.requestId).requestId, "B");
  assert.equal(selectBooking([], "B"), undefined);
});

test("an explicit Jump target never resolves to an unrelated active row", () => {
  const active = { requestId: "active", status: "NEW" };
  const done = { requestId: "done", status: "DONE" };
  assert.equal(selectBooking([active], done.requestId), undefined);
  assert.equal(selectBooking([active, done], done.requestId), done);
  assert.equal(selectBooking([active], ""), active);
});
