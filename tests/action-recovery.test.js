import assert from "node:assert/strict";
import { test } from "node:test";
import {
  hasCommunicationOutcome,
  hasConfirmedCalendarEvent,
  matchesExpectedFields,
  selectBooking,
} from "../src/lib/actionRecovery.js";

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
