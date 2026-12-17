import assert from "node:assert/strict";
import { test } from "node:test";
import { formatClock, layoutDay } from "../src/lib/dayStrip.js";
import { doneMessage } from "../src/lib/outcomes.js";

test("the done message names money still owing only when the saved record says so", () => {
  assert.equal(doneMessage({ customerName: "Sam", balanceDue: 400, balanceCollected: false }), "Sam is marked done. $400 balance still to collect.");
  assert.equal(doneMessage({ customerName: "Sam", balanceDue: 400, balanceCollected: true }), "Sam is marked done.");
  assert.equal(doneMessage({ customerName: "Sam", balanceDue: 0 }), "Sam is marked done.");
  const verified = { customerName: "Sam", balanceDue: 400, squareBilling: { intent: { quoteCents: 90000, depositCents: 50000 }, balanceOutcome: "VERIFIED", depositOutcome: "VERIFIED" }, quoteTotal: 900, depositAmount: 500 };
  assert.equal(doneMessage(verified), "Sam is marked done.");
});

test("the day strip places jobs by Toronto wall time and stacks overlaps in lanes", () => {
  assert.equal(formatClock(9 * 60), "9:00 a.m.");
  assert.equal(formatClock(13 * 60 + 30), "1:30 p.m.");
  const jobs = [
    { requestId: "a", preferredTime: "09:00", estimatedTimeHours: 2, status: "CONFIRMED" },
    { requestId: "b", preferredTime: "10:00", estimatedTimeHours: 2, status: "CONFIRMED" },
    { requestId: "c", preferredTime: "13:00", estimatedTimeHours: 3, status: "DONE", actualDurationHours: 3.5 },
    { requestId: "skip", preferredTime: "", status: "CONFIRMED" },
  ];
  const day = layoutDay(jobs);
  assert.deepEqual(day.items.map((item) => [item.requestId, item.lane]), [["a", 0], ["b", 1], ["c", 0]]);
  assert.equal(day.lanes, 2);
  assert.equal(day.start, 7 * 60);
  assert.equal(day.end, 19 * 60);
  assert.equal(day.items[2].endLabel, "4:30 p.m.", "a finished job uses its actual duration");
  assert.ok(day.items.every((item) => item.left >= 0 && item.left + item.width <= 100.0001));
  assert.deepEqual(layoutDay([]).items, []);
});

test("an early or late job widens the axis instead of overflowing it", () => {
  const day = layoutDay([{ requestId: "x", preferredTime: "05:30", estimatedTimeHours: 1, status: "CONFIRMED" }, { requestId: "y", preferredTime: "21:00", estimatedTimeHours: 3, status: "CONFIRMED" }]);
  assert.equal(day.start, 5 * 60);
  assert.equal(day.end, 24 * 60);
  assert.ok(day.items.every((item) => item.left + item.width <= 100.0001));
});

test("confirmation feedback separates a simulated change from a verified calendar link", async () => {
  const { confirmedMessage } = await import("../src/lib/outcomes.js");
  const saved = { customerName: "Riley Sample", calendarEventId: "demo-event" };
  assert.match(confirmedMessage(saved, true), /in this demo/);
  assert.doesNotMatch(confirmedMessage(saved, true), /linked to/);
  assert.match(confirmedMessage(saved, false), /linked to the Jobs calendar.*Messages/);
  assert.doesNotMatch(confirmedMessage({ ...saved, calendarEventId: "" }, false), /linked to/);
});
