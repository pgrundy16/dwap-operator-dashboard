import { draftBalance } from "../../contracts/scalars.js";
// Local, throwaway stand-in for the booking backend. It exists only for ?demo=1: every action runs in memory in
// this browser tab, nothing is sent over the network, and a reload (or Reset demo) restores the seed records.
// It mirrors the real action contract closely enough that the dashboard's own verification (read back, compare
// receipt) runs unchanged, and refuses the same impossible transitions the real backend refuses.
import { demoJobs as seedJobs } from "./demoJobs.js";

const clone = (value) => JSON.parse(JSON.stringify(value));
const nowIso = () => new Date().toISOString();
const cents = (value) => Math.round(Number(value) * 100);

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

export function createDemoBackend({ delayMs = 220, seed = seedJobs, now = nowIso } = {}) {
  let jobs = clone(seed);
  let sequence = 0;
  const nextId = (prefix) => `${prefix}-${++sequence}`;

  const pause = () => (delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve());
  const find = (requestId) => {
    const job = jobs.find((item) => item.requestId === requestId);
    if (!job) throw fail("That booking was not found in the demo data.", 404);
    return job;
  };
  const requireStatus = (job, allowed, message) => {
    if (!allowed.includes(job.status)) throw fail(message);
  };
  const finish = (job) => clone(job);

  const handlers = {
    updateBooking(payload) {
      const job = find(payload.requestId);
      requireStatus(job, ["NEW", "DEPOSIT_SENT", "CONFIRMED", "DONE"], "Closed bookings cannot be edited.");
      if (payload.balanceCollected && !job.balanceCollected && job.status !== "DONE") throw fail("Complete the job before marking the balance collected.");
      const quote = "quoteTotal" in payload ? payload.quoteTotal : job.quoteTotal;
      const deposit = "depositAmount" in payload ? payload.depositAmount : job.depositAmount;
      if (deposit != null && (quote == null || deposit > quote)) throw fail("Check the quote and deposit.");
      if (job.squareBilling?.intent && (quote !== job.quoteTotal || deposit !== job.depositAmount)) throw fail("Invoice amounts are locked.");
      for (const field of ["preferredDate", "preferredTime", "estimatedTimeHours", "quoteTotal", "depositAmount", "actualDurationHours", "operatorNotes", "balanceCollected"]) {
        if (field in payload) job[field] = payload[field];
      }
      job.balanceDue = job.quoteTotal === null || job.quoteTotal === undefined ? null : draftBalance(job.quoteTotal, job.depositAmount);
      return job;
    },
    sendDeposit(payload) {
      const job = find(payload.requestId);
      requireStatus(job, ["NEW"], "Quote recording requires a new request.");
      Object.assign(job, {
        status: "DEPOSIT_SENT", quoteTotal: payload.quoteTotal, depositAmount: payload.depositAmount,
        balanceDue: payload.balanceDue, depositLink: payload.depositLink || "", depositSentAt: now(),
      });
      return job;
    },
    verifyDeposit(payload) {
      const job = find(payload.requestId);
      requireStatus(job, ["DEPOSIT_SENT", "CONFIRMED", "DONE"], "A deposit can be checked once a quote is recorded.");
      const paymentId = String(payload.paymentId || "").trim();
      if (!/^pay-demo-[a-z0-9-]+$/i.test(paymentId)) {
        throw fail("Square Sandbox has no payment with that ID. Demo payment IDs start with pay-demo-, for example pay-demo-006.", 404);
      }
      job.squareDepositEvidence = {
        requestId: job.requestId, schemaVersion: 1, environment: "sandbox", currency: "CAD",
        amountCents: cents(job.depositAmount), refundedCents: 0, status: "COMPLETED", squareUpdatedAt: now(),
        paymentId, outcome: "VERIFIED", expectedDepositCents: cents(job.depositAmount),
        paidCents: cents(job.depositAmount), checkedAt: now(),
      };
      return job;
    },
    createBilling(payload) {
      const job = find(payload.requestId);
      requireStatus(job, ["DEPOSIT_SENT", "CONFIRMED", "DONE"], "Billing needs a recorded quote.");
      if (job.squareBilling?.invoiceId) return handlers.reconcileBilling(payload);
      job.squareBilling = {
        schemaVersion: 1, requestId: job.requestId, status: "UNPAID", invoiceId: `inv:${job.jobId}`, orderId: `order-${job.jobId.toLowerCase()}`,
        customerId: `customer-${job.jobId.toLowerCase()}`, environment: "sandbox", createdAt: now(),
        intent: { quoteCents: cents(job.quoteTotal), depositCents: cents(job.depositAmount), depositDueDate: job.preferredDate, balanceDueDate: job.preferredDate, locationTimezone: "America/Toronto" },
        depositOutcome: "UNPAID", balanceOutcome: "UNPAID", cardPaidCents: 0, outstandingCents: cents(job.quoteTotal), refundedCents: 0,
        checkedAt: now(), payments: [],
      };
      return job;
    },
    linkBilling(payload) {
      const job = find(payload.requestId);
      if (!String(payload.invoiceId || "").trim()) throw fail("Enter the Square invoice ID to associate.");
      if (!/^inv:/i.test(String(payload.invoiceId).trim())) throw fail("That invoice ID was not found in the demo Square Sandbox. Demo invoice IDs start with inv:.", 404);
      handlers.createBilling({ requestId: job.requestId });
      job.squareBilling.invoiceId = String(payload.invoiceId).trim();
      return job;
    },
    reconcileBilling(payload) {
      const job = find(payload.requestId);
      if (!job.squareBilling) throw fail("There is no Square invoice to reconcile yet.");
      // Square Sandbox settles pending card payments between checks, so a recheck shows them as completed.
      const billing = job.squareBilling;
      const payments = (billing.payments || []).map((payment) => (payment.status === "PENDING" ? { ...payment, status: "COMPLETED" } : payment));
      const intent = { ...billing.intent, quoteCents: cents(job.quoteTotal), depositCents: cents(job.depositAmount) };
      const paid = payments.filter((payment) => payment.status === "COMPLETED").reduce((sum, payment) => sum + payment.amountCents - (payment.refundedCents || 0), 0);
      job.squareBilling = {
        ...billing, intent, payments, cardPaidCents: paid, outstandingCents: Math.max(intent.quoteCents - paid, 0),
        status: paid >= intent.quoteCents && paid > 0 ? "PAID" : paid > 0 ? "PARTIALLY_PAID" : "UNPAID",
        depositOutcome: paid >= intent.depositCents && paid > 0 ? "VERIFIED" : paid > 0 ? "PARTIAL" : "UNPAID",
        balanceOutcome: paid >= intent.quoteCents && paid > 0 ? "VERIFIED" : "UNPAID",
        checkedAt: now(),
      };
      return job;
    },
    communication(payload) {
      const job = find(payload.requestId);
      const history = (job.communications ||= { history: [] }).history;
      if (payload.operation === "approve") {
        if (payload.policyConfirmed !== true) throw fail("Confirm the contact preference check before approving.");
        history.push({
          id: nextId("msg-demo"), kind: payload.kind, channel: payload.channel, language: payload.language,
          status: "PENDING_EXTERNAL", approvedAt: now(),
        });
        return job;
      }
      if (payload.operation === "resolve") {
        const item = history.find((entry) => entry.id === payload.messageId);
        if (!item || item.status !== "PENDING_EXTERNAL") throw fail("That message is not waiting for an outcome.");
        item.status = payload.deliveryStatus;
        item.resolvedAt = now();
        return job;
      }
      throw fail("Unknown message operation.");
    },
    markLost(payload) { return close(find(payload.requestId), "LOST", ["NEW", "DEPOSIT_SENT"], payload); },
    cancelBooking(payload) { return close(find(payload.requestId), "CANCELLED", ["CONFIRMED"], payload); },
    correctTerminalReason(payload) {
      const job = find(payload.requestId);
      requireStatus(job, ["LOST", "CANCELLED"], "Only a closed booking has a reason to correct.");
      const history = (job.terminalState ||= { history: [] }).history ||= [];
      history.push({ target: job.status, source: job.status, reasonCode: payload.reasonCode, reasonNote: payload.reasonNote || "", at: now(), actor: "demo_session", correction: true });
      return job;
    },
    confirmBooking(payload) {
      const job = find(payload.requestId);
      requireStatus(job, ["DEPOSIT_SENT"], "Only a booking with a recorded quote can be confirmed.");
      Object.assign(job, { status: "CONFIRMED", confirmedAt: now(), calendarEventId: `demo-event-${job.jobId.toLowerCase()}` });
      return job;
    },
    completeJob(payload) {
      const job = find(payload.requestId);
      requireStatus(job, ["CONFIRMED"], "Only a confirmed booking can be marked done.");
      const hours = Number(payload.actualDurationHours);
      if (!Number.isFinite(hours) || hours <= 0) throw fail("Enter a positive actual duration before completing.");
      Object.assign(job, { status: "DONE", actualDurationHours: hours, completedAt: now() });
      return job;
    },
  };

  function close(job, target, allowedFrom, payload) {
    requireStatus(job, allowedFrom, target === "LOST" ? "Only an unconfirmed lead can be marked lost." : "Only a confirmed booking can be cancelled.");
    const hadDeposit = Boolean(job.depositPaid);
    const source = job.status;
    job.status = target;
    job.terminalState = {
      history: [...(job.terminalState?.history || []), { target, source, reasonCode: payload.reasonCode, reasonNote: payload.reasonNote || "", at: now(), actor: "demo_session", correction: false }],
      financialReview: {
        invoiceReviewRequired: Boolean(job.squareBilling), refundReviewRequired: hadDeposit, balanceReviewRequired: hadDeposit,
        cardFundsCentsAtTransition: hadDeposit ? cents(job.depositAmount) : 0, evidenceCheckedAt: now(),
      },
    };
    return job;
  }

  return {
    async list() { await pause(); return { jobs: clone(jobs), rejectedCount: 0, identityIssueCount: 0 }; },
    async act(action, payload) {
      await pause();
      const handler = handlers[action];
      if (!handler) throw fail("That action is not available in the demo.");
      return finish(handler(payload || {}));
    },
    reset() { jobs = clone(seed); sequence = 0; },
  };
}

let shared;
export function demoBackend() {
  shared ||= createDemoBackend();
  return shared;
}
