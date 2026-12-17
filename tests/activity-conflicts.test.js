import test from "node:test";
import assert from "node:assert/strict";
import { buildActivity } from "../src/lib/activity.js";
import { bookingWindow, conflictLevel, conflictMap, findConflicts } from "../src/lib/jobMetrics.js";

const job = (id, status, date, time, hours, extra = {}) => ({ requestId: id, customerName: id, status, preferredDate: date, preferredTime: time, estimatedTimeHours: hours, ...extra });

test("a booking holds its start time plus its estimate, defaulting to two hours", () => {
  assert.deepEqual(bookingWindow(job("a", "NEW", "2026-12-18", "09:30", 3)), { date: "2026-12-18", start: 570, end: 750 });
  assert.equal(bookingWindow(job("a", "NEW", "2026-12-18", "09:30", 0)).end, 570 + 120);
  assert.equal(bookingWindow(job("a", "NEW", "", "09:30", 2)), null);
});

test("conflicts are hard against a confirmed booking, soft against a request, and ignore closed or adjacent ones", () => {
  const jobs = [
    job("confirmed", "CONFIRMED", "2026-12-18", "10:30", 2), job("request", "NEW", "2026-12-18", "09:30", 3),
    job("adjacent", "NEW", "2026-12-18", "12:30", 1), job("lost", "LOST", "2026-12-18", "10:00", 2), job("elsewhere", "NEW", "2026-12-19", "10:30", 2),
  ];
  const map = conflictMap(jobs);
  assert.equal(conflictLevel(map.get("request")), "hard");
  assert.equal(map.get("request")[0].label, "10:30 a.m. to 12:30 p.m.");
  assert.equal(conflictLevel(map.get("confirmed")), "soft");
  assert.equal(map.has("adjacent"), false);
  assert.equal(map.has("lost"), false);
  assert.equal(map.has("elsewhere"), false);
});

test("an unsaved draft is checked against saved bookings", () => {
  const jobs = [job("confirmed", "CONFIRMED", "2026-12-18", "10:30", 2)];
  const draft = job("mine", "NEW", "2026-12-18", "11:00", 1);
  assert.equal(findConflicts(draft, jobs).length, 1);
  assert.equal(findConflicts({ ...draft, preferredTime: "13:00" }, jobs).length, 0);
  assert.equal(findConflicts({ ...draft, status: "DONE" }, jobs).length, 0);
});

test("activity lists only proven events, numbered from 1, with messages inside the event that caused them", () => {
  const events = buildActivity({
    status: "CONFIRMED", serviceType: "Small move", customerName: "Casey", submittedAt: "2026-12-10T14:00:00Z", depositSentAt: "2026-12-11T14:00:00Z",
    quoteTotal: 650, depositAmount: 200, balanceDue: 450, depositPaid: true, confirmedAt: "2026-12-12T14:00:00Z",
    squareBilling: { invoiceId: "inv:1", status: "UNPAID", createdAt: "2026-12-11T15:00:00Z" },
    communications: { history: [
      { id: "m1", kind: "QUOTE_DEPOSIT", channel: "EMAIL", language: "en", status: "SENT", approvedAt: "2026-12-11T15:10:00Z", resolvedAt: "2026-12-11T15:12:00Z" },
      { id: "m2", kind: "CONFIRMATION", channel: "EMAIL", language: "fr", status: "PENDING_EXTERNAL", approvedAt: "2026-12-12T15:00:00Z" },
    ] },
  });
  assert.deepEqual(events.map((event) => `${event.number}. ${event.title}`), [
    "1. Request submitted", "2. Quote recorded", "3. Invoice created", "4. Invoice sent to customer", "5. Deposit marked paid", "6. Booking confirmed",
  ]);
  assert.equal(events[3].messages[0].id, "m1");
  assert.equal(events[5].messages[0].id, "m2");
  assert.equal(events[4].tone, "noted");
  assert.equal(events[4].at, null);
  assert.equal(buildActivity({ status: "NEW", submittedAt: "2026-12-10T14:00:00Z" }).length, 1);
});

test("closures and their messages appear as one event", () => {
  const events = buildActivity({
    status: "LOST", submittedAt: "2026-12-10T14:00:00Z",
    terminalState: { history: [{ target: "LOST", reasonCode: "PRICE", reasonNote: "Declined the quote", at: "2026-12-13T14:00:00Z" }] },
    communications: { history: [{ id: "m3", kind: "LOST_CLOSURE", channel: "EMAIL", language: "en", status: "SENT", approvedAt: "2026-12-13T15:00:00Z" }] },
  });
  assert.equal(events.at(-1).title, "Marked lost");
  assert.equal(events.at(-1).messages[0].id, "m3");
  assert.match(events.at(-1).detail, /Price/);
});

test("Square evidence shows when it was last checked, never as the event's own time", () => {
  const events = buildActivity({
    status: "CONFIRMED", submittedAt: "2026-12-10T14:00:00Z", quoteTotal: 100, depositAmount: 20, depositSentAt: "2026-12-11T14:00:00Z", confirmedAt: "2026-12-12T14:00:00Z",
    squareBilling: { invoiceId: "inv:2", status: "PARTIALLY_PAID", checkedAt: "2026-12-16T15:00:00Z", depositOutcome: "VERIFIED", balanceOutcome: "UNPAID", cardPaidCents: 2000, outstandingCents: 8000,
      intent: { quoteCents: 10000, depositCents: 2000 }, payments: [{ paymentId: "p", status: "COMPLETED", amountCents: 2000, refundedCents: 0 }] },
  });
  const deposit = events.find((event) => event.key === "deposit-paid");
  assert.equal(deposit?.tone, "verified");
  assert.equal(deposit?.at, null);
  assert.equal(deposit?.checkedAt, "2026-12-16T15:00:00Z");
});
