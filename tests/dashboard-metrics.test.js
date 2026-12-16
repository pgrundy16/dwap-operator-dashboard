import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateTodayMetrics } from "../src/lib/jobMetrics.js";
import { paymentStatus } from "../src/lib/paymentStatus.js";

const job = { status: "CONFIRMED", quoteTotal: 500, depositAmount: 100, balanceDue: 400, preferredDate: "2030-03-04",
  depositPaid: true, balanceCollected: false };
const billing = (depositOutcome, balanceOutcome, quoteCents = 50000) =>
  ({ intent: { quoteCents, depositCents: 10000 }, depositOutcome, balanceOutcome });

test("today and month figures use Toronto dates and only unpaid money", () => {
  const now = new Date("2030-03-04T17:00:00Z");
  const metrics = calculateTodayMetrics([
    job,
    { ...job, balanceCollected: true },
    { ...job, squareBilling: billing("VERIFIED", "VERIFIED") },
    { ...job, status: "DEPOSIT_SENT", depositPaid: false },
    { ...job, status: "DEPOSIT_SENT", depositPaid: false, squareBilling: billing("VERIFIED", "UNPAID") },
    { ...job, status: "DONE", preferredDate: "2030-02-27", completedAt: "2030-03-01T06:00:00Z" },
    { ...job, status: "DONE", preferredDate: "2030-03-01", completedAt: "2030-03-01T04:00:00Z" },
  ], now);
  assert.equal(metrics.jobsToday, 3);
  assert.equal(metrics.collectToday, 400);
  assert.equal(metrics.depositUnpaid, 1);
  assert.equal(metrics.monthCompleted, 1);
  assert.equal(metrics.monthRevenue, 500);
});

test("payment status never presents uncertain or attested money as Square verified", () => {
  const verified = (value) => /Square verified/.test(paymentStatus(value).label);
  assert.equal(verified({ ...job, squareBilling: billing("VERIFIED", "VERIFIED") }), true);
  for (const value of [
    job, { ...job, balanceCollected: true },
    { ...job, squareBilling: billing("VERIFIED", "VERIFIED", 40000) },
    { ...job, squareBilling: billing("REFUND_REVIEW", "VERIFIED") },
    { ...job, squareBilling: billing("PENDING", "UNPAID") },
    { ...job, squareDepositEvidence: { outcome: "VERIFIED", expectedDepositCents: 5000 } },
    { ...job, status: "CANCELLED", squareBilling: billing("VERIFIED", "VERIFIED") },
  ]) assert.equal(verified(value), false, paymentStatus(value).label);
});
