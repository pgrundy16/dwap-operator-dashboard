// @ts-check
import { cents, dateOnly, hours, instant, messageHistory, object, paymentLink, requestId, safeTree, status } from "./scalars.js";

const text = ["serviceType", "customerName", "phone", "email", "pickupAddress", "dropoffAddress", "additionalNotes", "operatorNotes", "calendarEventId", "leadCalendarEventId"];
const flags = ["stairsInvolved", "elevatorAtPickup", "elevatorAtDropoff", "depositPaid", "balanceCollected"];
const dates = ["submittedAt", "confirmedAt", "completedAt", "archiveOn", "depositSentAt"];
const amounts = ["quoteTotal", "depositAmount", "balanceDue"];
const outcomes = ["NOT_REQUIRED", "PENDING", "PARTIAL", "UNPAID", "VERIFIED", "REFUND_REVIEW", "RECONCILIATION_REQUIRED", "AMOUNT_MISMATCH", "FAILED", "CANCELED"];

/** @param {Record<string, unknown>} source @param {string[]} keys @returns {Record<string, unknown>} */
function project(source, keys) {
  return Object.fromEntries(keys.filter(key => Object.prototype.hasOwnProperty.call(source, key)).map(key => [key, source[key]]));
}

/** @param {unknown} n @returns {n is number} */
function minor(n) {
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= 1e10;
}

/** @param {unknown} payment */
function validPayment(payment) {
  return object(payment) && typeof payment.paymentId === "string" && /^[A-Za-z0-9_:-]{1,192}$/.test(payment.paymentId) &&
    minor(payment.amountCents) && minor(payment.refundedCents) && payment.refundedCents <= payment.amountCents &&
    typeof payment.status === "string" && ["COMPLETED", "APPROVED", "PENDING", "FAILED", "CANCELED"].includes(payment.status);
}

/** @param {unknown} value @param {string} id */
function evidence(value, id) {
  if (value === undefined || (object(value) && !Object.keys(value).length)) return {};
  if (!object(value) || value.requestId !== id || value.schemaVersion !== 1 || value.environment !== "sandbox" ||
      !validPayment(value) || !instant(value.squareUpdatedAt) || !instant(value.checkedAt) || !minor(value.expectedDepositCents) ||
      value.currency !== "CAD" || typeof value.outcome !== "string" || !outcomes.includes(value.outcome)) return null;
  if (value.outcome === "VERIFIED" && (value.status !== "COMPLETED" || value.refundedCents !== 0 ||
      !value.expectedDepositCents || value.expectedDepositCents !== value.amountCents)) return null;
  return project(value, ["schemaVersion", "environment", "requestId", "paymentId", "currency", "amountCents", "refundedCents",
    "expectedDepositCents", "outcome", "status", "squareUpdatedAt", "checkedAt"]);
}

/** @param {unknown} value @param {string} id */
function billing(value, id) {
  if (value === undefined || (object(value) && !Object.keys(value).length)) return {};
  if (!object(value) || value.requestId !== id || value.schemaVersion !== 1 || value.environment !== "sandbox" ||
      !object(value.intent) || !minor(value.intent.quoteCents) || !minor(value.intent.depositCents) ||
      value.intent.depositCents > value.intent.quoteCents) return null;
  if (value.publicUrl && (!paymentLink(value.publicUrl) || !/^https:\/\/(?:squareup\.com|squareupsandbox\.com)\/pay-invoice\//.test(String(value.publicUrl)))) return null;
  for (const key of ["customerId", "invoiceId", "orderId"]) {
    const ref = value[key];
    if (ref !== undefined && ref !== "" && (typeof ref !== "string" || !/^[A-Za-z0-9_:-]{1,192}$/.test(ref))) return null;
  }
  for (const key of ["cardPaidCents", "outstandingCents", "refundedCents", "invoiceVersion"]) {
    if (value[key] !== undefined && !minor(value[key])) return null;
  }
  for (const outcome of [value.depositOutcome, value.balanceOutcome]) {
    if (outcome !== undefined && (typeof outcome !== "string" || !outcomes.includes(outcome))) return null;
  }
  const payments = value.payments === undefined ? [] : value.payments;
  if (!Array.isArray(payments) || !payments.every(validPayment) ||
      new Set(payments.map(p => p.paymentId)).size !== payments.length) return null;
  if (value.depositOutcome === "VERIFIED" || value.balanceOutcome === "VERIFIED") {
    const paid = payments.reduce((sum, payment) => sum + (payment.status === "COMPLETED" ? payment.amountCents - payment.refundedCents : 0), 0);
    if (!instant(value.checkedAt) || !value.invoiceId || !value.orderId || !value.customerId || !paid || paid !== value.cardPaidCents ||
        paid > value.intent.quoteCents || paid < value.intent.depositCents || payments.some(p => p.refundedCents) ||
        (value.balanceOutcome === "VERIFIED" && (value.status !== "PAID" || paid !== value.intent.quoteCents))) return null;
  }
  return {
    ...project(value, ["requestId", "schemaVersion", "environment", "invoiceId", "orderId", "customerId", "publicUrl", "status",
      "depositOutcome", "balanceOutcome", "checkedAt", "createdAt", "cardPaidCents", "outstandingCents", "refundedCents", "invoiceVersion"]),
    ...(value.lastError ? { lastError: "Reconcile this invoice before continuing." } : {}),
    ...(value.invoiceDateCorrection ? { invoiceDateCorrection: true } : {}),
    intent: project(value.intent, ["quoteCents", "depositCents", "depositDueDate", "balanceDueDate", "locationTimezone"]),
    payments: payments.map(payment => project(payment, ["paymentId", "status", "amountCents", "refundedCents", "updatedAt", "sourceType"])),
  };
}

/** @param {unknown} input */
export function decodeJob(input) {
  if (!object(input) || !safeTree(input) || !requestId(input.requestId) || !requestId(input.jobId) ||
      typeof input.status !== "string" || !status(input.status.toUpperCase())) return null;
  if (text.some(key => input[key] !== undefined && typeof input[key] !== "string") ||
      flags.some(key => input[key] !== undefined && typeof input[key] !== "boolean") ||
      dates.some(key => input[key] && !instant(input[key]))) return null;
  if (input.preferredDate !== undefined && input.preferredDate !== "" && !dateOnly(input.preferredDate)) return null;
  if (input.preferredTime !== undefined && input.preferredTime !== "" &&
      (typeof input.preferredTime !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.preferredTime))) return null;
  if (input.depositLink !== undefined && !paymentLink(input.depositLink)) return null;
  if (input.estimatedTimeHours != null && !hours(input.estimatedTimeHours, 24)) return null;
  if (input.actualDurationHours != null && !hours(input.actualDurationHours, 1000)) return null;
  if (input.helpersNeeded != null && !minor(input.helpersNeeded)) return null;
  if (amounts.some(key => input[key] != null && cents(input[key]) === null)) return null;
  const quote = cents(input.quoteTotal), deposit = cents(input.depositAmount), balance = cents(input.balanceDue);
  if (quote === null ? deposit !== null || balance !== null : (deposit ?? 0) > quote || (balance !== null && balance !== quote - (deposit ?? 0))) return null;
  const squareBilling = billing(input.squareBilling, input.requestId);
  const squareDepositEvidence = evidence(input.squareDepositEvidence, input.requestId);
  if (!squareBilling || !squareDepositEvidence) return null;
  const messages = input.communications === undefined ? {} : input.communications;
  if (!object(messages)) return null;
  const history = Object.keys(messages).length ? messages.history : [];
  if (!Array.isArray(history) || !messageHistory(history)) return null;
  const terminal = input.terminalState === undefined ? {} : input.terminalState;
  if (!object(terminal) || (terminal.schemaVersion !== undefined && terminal.schemaVersion !== 1)) return null;
  if (terminal.pending !== undefined && (!object(terminal.pending) || !["LOST", "CANCELLED"].includes(String(terminal.pending.target)) || !instant(terminal.pending.startedAt))) return null;
  if (terminal.history !== undefined && (!Array.isArray(terminal.history) || terminal.history.some(entry =>
    !object(entry) || !["LOST", "CANCELLED"].includes(String(entry.target)) || !instant(entry.at) || typeof entry.reasonCode !== "string"))) return null;
  if (input.serviceDetails !== undefined && !object(input.serviceDetails)) return null;
  if (input.riskFlags !== undefined && (!Array.isArray(input.riskFlags) || input.riskFlags.some(flag => typeof flag !== "string"))) return null;
  const fields = project(input, [...text, ...dates, "preferredDate", "preferredTime", "depositLink"]);
  for (const key of flags) fields[key] = input[key] === true;
  for (const key of [...amounts, "actualDurationHours", "estimatedTimeHours", "helpersNeeded"]) fields[key] = input[key] ?? null;
  return {
    ...fields, jobId: input.jobId, requestId: input.requestId, status: input.status.toUpperCase(),
    squareBilling, squareDepositEvidence, serviceDetails: input.serviceDetails ?? {}, riskFlags: input.riskFlags ?? [],
    terminalState: project(terminal, ["pending", "history", "financialReview"]),
    communications: { history: history.map(entry => project(entry, ["id", "kind", "channel", "language", "status", "approvedAt", "resolvedAt"])) },
  };
}

/** @param {unknown} input */
export function decodeList(input) {
  if (!object(input) || !Array.isArray(input.jobs) || input.jobs.length > 10000 || input.version !== undefined) return null;
  const counts = new Map();
  for (const item of input.jobs) {
    const id = item?.requestId;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const jobs = [];
  for (const item of input.jobs) {
    const job = decodeJob(item);
    if (job && counts.get(job.requestId) === 1) jobs.push(job);
  }
  const identityIssueCount = input.identityIssueCount === undefined ? 0 : input.identityIssueCount;
  const rejected = input.rejectedCount === undefined ? 0 : input.rejectedCount;
  if (!minor(identityIssueCount) || !minor(rejected)) return null;
  return { jobs, identityIssueCount, rejectedCount: rejected + input.jobs.length - jobs.length };
}
