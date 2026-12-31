import { paymentEvidence } from "./paymentStatus.js";

// A booking's history as one numbered list, built only from what the record already holds. Nothing is guessed: an event
// the record proves but does not time-stamp is listed with `at: null` (shown as "Time not recorded"), and an event the
// record does not prove is left out. Customer messages attach to the event that caused them instead of standing alone.
//
// `tone` says where a fact comes from, so operator attestations never read like Square-verified evidence:
//   "verified" Square evidence matches the record, "noted" the operator recorded it, "neutral" a lifecycle step,
//   "alert" a closure.
// Square evidence carries the time it was last checked, not the time the payment happened, so that goes in `checkedAt`
// and is never shown as the event's own time.

export const MESSAGE_LABELS = {
  QUOTE_DEPOSIT: "Quote and deposit", CONFIRMATION: "Booking confirmation", RESCHEDULE: "Reschedule",
  COMPLETION_BALANCE: "Completion and balance", CANCELLATION: "Cancellation", LOST_CLOSURE: "Lead closure",
};
const STATUS_WORDS = { SENT: "recorded as sent", FAILED: "recorded as failed", PENDING_EXTERNAL: "waiting for you to record the outcome" };
const REASONS = {
  PRICE: "Price", NO_RESPONSE: "No response", SCHEDULE: "Schedule", SERVICE_FIT: "Service fit", OTHER: "Other",
  CUSTOMER_REQUEST: "Customer request", WEATHER: "Weather", STAFFING: "Staffing", DUPLICATE: "Duplicate",
};
const hasNumber = (value) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
const money = (value) => (hasNumber(value) ? `$${Number(value).toLocaleString("en-CA", { maximumFractionDigits: 2 })}` : null);

// Which event a message belongs to. Where that event does not exist, the message joins the latest one.
const ATTACH_TO = {
  QUOTE_DEPOSIT: ["invoice-sent", "invoice-created", "quote"], CONFIRMATION: ["confirmed"], RESCHEDULE: ["confirmed", "quote"],
  COMPLETION_BALANCE: ["completed"], CANCELLATION: ["closed"], LOST_CLOSURE: ["closed"],
};

export function buildActivity(job) {
  const events = [];
  const add = (event) => { events.push({ messages: [], detail: "", tone: "neutral", at: null, checkedAt: null, ...event }); };
  const billing = job.squareBilling || null;
  const hasInvoice = Boolean(billing && (billing.invoiceId || billing.intent || billing.status));
  const evidence = paymentEvidence(job);
  const history = Array.isArray(job.communications?.history) ? job.communications.history : [];
  const reachedQuote = hasNumber(job.quoteTotal) && job.status !== "NEW";

  add({
    key: "submitted", title: "Request submitted", at: job.submittedAt || null,
    detail: [job.serviceType, job.customerName && `from ${job.customerName}`].filter(Boolean).join(" "),
  });

  if (reachedQuote || job.depositSentAt) {
    const parts = [
      money(job.quoteTotal) && `Quote ${money(job.quoteTotal)}`,
      money(job.depositAmount) && `deposit ${money(job.depositAmount)}`,
      money(job.balanceDue) && `balance ${money(job.balanceDue)}`,
    ].filter(Boolean);
    add({ key: "quote", title: "Quote recorded", at: job.depositSentAt || null, detail: parts.join(", ") });
  }

  if (hasInvoice) {
    add({
      key: "invoice-created", title: "Invoice created", at: billing.createdAt || null,
      detail: [billing.invoiceId && `Square Sandbox invoice ${billing.invoiceId}`, billing.status && `status ${String(billing.status).replaceAll("_", " ").toLowerCase()}`].filter(Boolean).join(", "),
    });
  }

  const firstSent = history.find((item) => item.kind === "QUOTE_DEPOSIT" && item.status === "SENT");
  if (hasInvoice && firstSent) {
    add({
      key: "invoice-sent", title: "Invoice sent to customer", at: firstSent.resolvedAt || firstSent.approvedAt || null,
      detail: "Recorded by the operator. This app does not send messages itself.",
    });
  }

  // Deposit paid: Square evidence is shown as verified, an operator tick as noted.
  const depositEvidence = job.squareDepositEvidence;
  if (evidence.depositVerified) {
    add({
      key: "deposit-paid", title: "Deposit paid", tone: "verified", checkedAt: depositEvidence?.checkedAt || billing?.checkedAt || null,
      detail: "Square Sandbox evidence matches the saved deposit.",
    });
  } else if (job.depositPaid) {
    add({ key: "deposit-paid", title: "Deposit marked paid", tone: "noted", at: null, detail: "Operator-marked, not Square-verified." });
  }

  if (job.confirmedAt || ["CONFIRMED", "DONE"].includes(job.status)) {
    add({ key: "confirmed", title: "Booking confirmed", at: job.confirmedAt || null, detail: job.calendarEventId ? "Linked to the Jobs calendar." : "" });
  }

  if (job.completedAt || job.status === "DONE") {
    const hours = Number(job.actualDurationHours);
    add({ key: "completed", title: "Job complete", at: job.completedAt || null, detail: hours > 0 ? `Actual time ${hours} h.` : "" });
  }

  if (evidence.balanceVerified) {
    add({
      key: "balance-paid", title: "Balance paid", tone: "verified", checkedAt: billing?.checkedAt || null,
      detail: "Square Sandbox evidence covers the quote.",
    });
  } else if (job.balanceCollected) {
    add({ key: "balance-paid", title: "Balance marked collected", tone: "noted", at: null, detail: "Operator-marked, not Square-verified." });
  }

  const terminal = job.terminalState || {};
  const closures = Array.isArray(terminal.history) ? terminal.history : [];
  closures.forEach((entry, index) => {
    const word = entry.target === "LOST" ? "Marked lost" : entry.target === "CANCELLED" ? "Booking cancelled" : "Closed";
    add({
      key: index === 0 ? "closed" : `closed-${index}`, title: entry.correction ? `${word}: reason corrected` : word, tone: "alert", at: entry.at || null,
      detail: [REASONS[entry.reasonCode] || entry.reasonCode, entry.reasonNote].filter(Boolean).join(". "),
    });
  });
  if (terminal.pending) {
    add({
      key: "closed-pending", title: `${terminal.pending.target === "LOST" ? "Lost" : "Cancellation"} pending`, tone: "alert", at: terminal.pending.startedAt || null,
      detail: "Started but not finished. Retry it from the Overview tab.",
    });
  }

  // Attach each message to the event that caused it.
  const byKey = new Map(events.map((event) => [event.key, event]));
  for (const item of history) {
    const target = (ATTACH_TO[item.kind] || []).map((key) => byKey.get(key)).find(Boolean) || events.at(-1);
    target.messages.push({
      id: item.id, label: MESSAGE_LABELS[item.kind] || item.kind, channel: String(item.channel || "").toLowerCase(),
      language: item.language === "fr" ? "French" : "English", status: item.status,
      statusWords: STATUS_WORDS[item.status] || String(item.status || "").toLowerCase().replaceAll("_", " "),
      approvedAt: item.approvedAt || null, resolvedAt: item.resolvedAt || null,
    });
  }
  return events.map((event, index) => ({ ...event, number: index + 1 }));
}
