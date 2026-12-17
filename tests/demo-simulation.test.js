import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { hasPersistedActionReceipt } from "../src/lib/actionRecovery.js";
import { createDemoBackend } from "../src/lib/demoBackend.js";
import { demoJobs } from "../src/lib/demoJobs.js";
import { QUEUE_GROUPS, queueGroup, waitingDays } from "../src/lib/jobMetrics.js";

const backend = () => createDemoBackend({ delayMs: 0 });
const byStatus = (jobs, status) => jobs.find((job) => job.status === status);

test("demo actions never touch the network", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error("network used by demo"); };
  try {
    const demo = backend();
    const { jobs } = await demo.list();
    const lead = byStatus(jobs, "NEW");
    await demo.act("sendDeposit", { requestId: lead.requestId, quoteTotal: 500, depositAmount: 100, balanceDue: 400, depositLink: "" });
  } finally { globalThis.fetch = realFetch; }
});

test("a lead can be played through quote, confirmation and completion, and receipts verify", async () => {
  const demo = backend();
  const lead = byStatus((await demo.list()).jobs, "NEW");
  const quoted = await demo.act("sendDeposit", { requestId: lead.requestId, quoteTotal: 800, depositAmount: 200, balanceDue: 600, depositLink: "" });
  assert.equal(quoted.status, "DEPOSIT_SENT");
  const billed = await demo.act("createBilling", { requestId: lead.requestId });
  assert.equal((await demo.list()).jobs.find((job) => job.requestId === lead.requestId).squareBilling.invoiceId, billed.squareBilling.invoiceId);
  assert.ok(hasPersistedActionReceipt((await demo.list()).jobs.find((job) => job.requestId === lead.requestId), billed, lead.requestId, "squareBilling"));
  const verified = await demo.act("verifyDeposit", { requestId: lead.requestId, paymentId: "pay-demo-777" });
  assert.equal(verified.squareDepositEvidence.outcome, "VERIFIED");
  const confirmed = await demo.act("confirmBooking", { requestId: lead.requestId });
  assert.equal(confirmed.status, "CONFIRMED");
  assert.ok(confirmed.calendarEventId);
  const done = await demo.act("completeJob", { requestId: lead.requestId, actualDurationHours: 3.5 });
  assert.equal(done.status, "DONE");
  assert.equal(done.actualDurationHours, 3.5);
});

test("the demo refuses the same impossible steps the real backend refuses", async () => {
  const demo = backend();
  const { jobs } = await demo.list();
  const lead = byStatus(jobs, "NEW");
  await assert.rejects(demo.act("confirmBooking", { requestId: lead.requestId }), /recorded quote/);
  await assert.rejects(demo.act("completeJob", { requestId: lead.requestId, actualDurationHours: 2 }), /confirmed booking/);
  await assert.rejects(demo.act("cancelBooking", { requestId: lead.requestId, reasonCode: "OTHER" }), /confirmed booking/);
  await assert.rejects(demo.act("verifyDeposit", { requestId: byStatus(jobs, "DEPOSIT_SENT").requestId, paymentId: "not-a-payment" }), /no payment/);
  await assert.rejects(demo.act("updateBooking", { requestId: byStatus(jobs, "LOST").requestId, operatorNotes: "x" }), /Closed/);
  await assert.rejects(demo.act("nope", {}), /not available/);
});

test("reconciling a pending Square payment shows it verified, and the legacy check accepts a demo payment ID", async () => {
  const demo = backend();
  const { jobs } = await demo.list();
  const pending = jobs.find((job) => job.squareBilling?.depositOutcome === "PENDING");
  const reconciled = await demo.act("reconcileBilling", { requestId: pending.requestId });
  assert.equal(reconciled.squareBilling.depositOutcome, "VERIFIED");
  assert.equal(reconciled.squareBilling.payments[0].status, "COMPLETED");
  const plain = jobs.find((job) => job.status === "CONFIRMED" && !job.squareBilling);
  const checked = await demo.act("verifyDeposit", { requestId: plain.requestId, paymentId: "pay-demo-007" });
  assert.equal(checked.squareDepositEvidence.outcome, "VERIFIED");
});

test("closing and correcting a booking records history and financial review", async () => {
  const demo = backend();
  const confirmed = byStatus((await demo.list()).jobs, "CONFIRMED");
  const cancelled = await demo.act("cancelBooking", { requestId: confirmed.requestId, reasonCode: "CUSTOMER_REQUEST", reasonNote: "Sample" });
  assert.equal(cancelled.status, "CANCELLED");
  assert.equal(cancelled.terminalState.financialReview.refundReviewRequired, true);
  const corrected = await demo.act("correctTerminalReason", { requestId: confirmed.requestId, reasonCode: "OTHER", reasonNote: "Fixed" });
  assert.equal(corrected.terminalState.history.at(-1).correction, true);
});

test("message approval and outcome are recorded, and reset restores the seed", async () => {
  const demo = backend();
  const job = byStatus((await demo.list()).jobs, "CONFIRMED");
  const approved = await demo.act("communication", { requestId: job.requestId, operation: "approve", kind: "CONFIRMATION", channel: "EMAIL", language: "en", policyConfirmed: true });
  const item = approved.communications.history.at(-1);
  assert.equal(item.status, "PENDING_EXTERNAL");
  const resolved = await demo.act("communication", { requestId: job.requestId, operation: "resolve", messageId: item.id, deliveryStatus: "SENT" });
  assert.equal(resolved.communications.history.at(-1).status, "SENT");
  demo.reset();
  assert.deepEqual((await demo.list()).jobs.find((entry) => entry.requestId === job.requestId).communications, job.communications);
});

test("edits made in one demo run never leak into the seed records", async () => {
  const demo = backend();
  const lead = byStatus((await demo.list()).jobs, "NEW");
  await demo.act("updateBooking", { requestId: lead.requestId, operatorNotes: "changed" });
  assert.equal(byStatus(demoJobs, "NEW").operatorNotes, "");
});

test("queue groups follow the dispatch order and age only open leads", () => {
  const today = new Date("2030-03-10T15:00:00Z");
  assert.equal(queueGroup({ status: "NEW" }, today), "needs-quote");
  assert.equal(queueGroup({ status: "DEPOSIT_SENT" }, today), "awaiting-deposit");
  assert.equal(queueGroup({ status: "CONFIRMED", preferredDate: "2030-03-09" }, today), "overdue");
  assert.equal(queueGroup({ status: "CONFIRMED", preferredDate: "2030-03-10" }, today), "today");
  assert.equal(queueGroup({ status: "CONFIRMED", preferredDate: "2030-03-12" }, today), "upcoming");
  assert.equal(queueGroup({ status: "DONE" }, today), "completed");
  assert.equal(queueGroup({ status: "LOST" }, today), "closed");
  assert.deepEqual(QUEUE_GROUPS.map(([key]) => key), ["needs-quote", "awaiting-deposit", "overdue", "today", "upcoming", "completed", "closed"]);
  assert.equal(waitingDays({ status: "NEW", submittedAt: "2030-03-07T14:00:00Z" }, today), 3);
  assert.equal(waitingDays({ status: "DEPOSIT_SENT", submittedAt: "2030-03-01T14:00:00Z", depositSentAt: "2030-03-09T14:00:00Z" }, today), 1);
  assert.equal(waitingDays({ status: "CONFIRMED", submittedAt: "2030-03-01T14:00:00Z" }, today), null);
});

test("sign-in offers password managers one fixed account name and the brand is configurable in one file", async (t) => {
  const vite = await createServer({ server: { middlewareMode: true, ws: false } });
  t.after(() => vite.close());
  const { LoginGate } = await vite.ssrLoadModule("/src/components/LoginGate.jsx");
  const { BRAND, COMPANY_NAME } = await vite.ssrLoadModule("/src/lib/brand.js");
  const html = renderToStaticMarkup(createElement(LoginGate, { onUnlock() {}, errorMessage: "" }));
  const username = [...html.matchAll(/<input\b[^>]*>/g)].map(([m]) => m).find((m) => m.includes('name="username"'));
  assert.ok(username);
  assert.match(username, /autoComplete="username"/i);
  assert.match(username, /aria-hidden="true"/);
  assert.match(username, /tabindex="-1"/i);
  assert.match(html, /autoComplete="current-password"/i);
  assert.ok(!html.includes(BRAND.companyName.replaceAll("&", "&amp;")), "sign-in stays company-neutral");
  assert.equal(COMPANY_NAME, BRAND.companyName);
  assert.doesNotMatch(BRAND.companyName, /PLACEHOLDER|\[|\]/);
});

test("demo API reads, quotes and resets in memory without fetching a live endpoint", async (t) => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  });
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("Unexpected network call"); };
  globalThis.window = { location: { search: "?demo=1&view=pipeline" } };
  const api = await import("../src/lib/api.js?demo-isolation");
  api.resetDemo();
  const { requestId } = byStatus((await api.fetchJobs()).jobs, "NEW");
  const status = async () => (await api.fetchJobs()).jobs.find((job) => job.requestId === requestId).status;
  await api.sendDeposit({ requestId, quoteTotal: 500, depositAmount: 100, balanceDue: 400, depositLink: "" });
  assert.equal(await status(), "DEPOSIT_SENT");
  api.resetDemo();
  assert.equal(await status(), "NEW");
  assert.equal(calls, 0);
});
