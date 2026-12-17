// @ts-check
import { cents, dateOnly, hours, instant, messageHistory, object, paymentLink, requestId, safeTree, status, terminalLedger, validCadMinor } from "./scalars.js";

const text = ["serviceType", "customerName", "phone", "email", "pickupAddress", "dropoffAddress", "additionalNotes", "operatorNotes", "calendarEventId", "leadCalendarEventId"];
const flags = ["stairsInvolved", "elevatorAtPickup", "elevatorAtDropoff", "depositPaid", "balanceCollected"];
const dates = ["submittedAt", "confirmedAt", "completedAt", "archiveOn", "depositSentAt"];
const amounts = ["quoteTotal", "depositAmount", "balanceDue"];
const outcomes = ["NOT_REQUIRED", "PENDING", "PARTIAL", "UNPAID", "VERIFIED", "REFUND_REVIEW", "RECONCILIATION_REQUIRED", "AMOUNT_MISMATCH", "FAILED", "CANCELED"];

/** @param {Record<string, unknown>} source @param {string[]} keys @returns {Record<string, unknown>} */
function project(source, keys) {
  return Object.fromEntries(keys.filter(key => Object.prototype.hasOwnProperty.call(source, key)).map(key => [key, source[key]]));
}

/** @param {unknown} payment */
function validPayment(payment) {
  return object(payment) && typeof payment.paymentId === "string" && /^[A-Za-z0-9_:-]{1,192}$/.test(payment.paymentId) &&
    validCadMinor(payment.amountCents) && validCadMinor(payment.refundedCents) && payment.refundedCents <= payment.amountCents &&
    typeof payment.status === "string" && ["COMPLETED", "APPROVED", "PENDING", "FAILED", "CANCELED"].includes(payment.status);
}

/** @param {unknown} value @param {string} id */
function evidence(value, id) {
  if (value === undefined || (object(value) && !Object.keys(value).length)) return {};
  if (!object(value) || value.requestId !== id || value.schemaVersion !== 1 || value.environment !== "sandbox" ||
      !validPayment(value) || !instant(value.squareUpdatedAt) || !instant(value.checkedAt) || !validCadMinor(value.expectedDepositCents) ||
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
      !object(value.intent) || !validCadMinor(value.intent.quoteCents) || !validCadMinor(value.intent.depositCents) ||
      value.intent.depositCents > value.intent.quoteCents) return null;
  if (value.publicUrl && (!paymentLink(value.publicUrl) || !/^https:\/\/(?:squareup\.com|squareupsandbox\.com)\/pay-invoice\//.test(String(value.publicUrl)))) return null;
  for (const key of ["customerId", "invoiceId", "orderId"]) {
    const ref = value[key];
    if (ref !== undefined && ref !== "" && (typeof ref !== "string" || !/^[A-Za-z0-9_:-]{1,192}$/.test(ref))) return null;
  }
  for (const key of ["cardPaidCents", "outstandingCents", "refundedCents", "invoiceVersion"]) {
    if (value[key] !== undefined && !validCadMinor(value[key])) return null;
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

/** @param {unknown} input @param {boolean} [allowDemoActor] */
export function decodeJob(input, allowDemoActor = false) {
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
  if (input.helpersNeeded != null && !validCadMinor(input.helpersNeeded)) return null;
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
  if (!object(terminal) || !terminalLedger(terminal, allowDemoActor)) return null;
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

/** @param {unknown} input @param {boolean} [allowDemoActor] */
export function decodeList(input, allowDemoActor = false) {
  if (!object(input) || !Array.isArray(input.jobs) || input.jobs.length > 10000 || input.version !== undefined) return null;
  const counts = new Map();
  for (const item of input.jobs) {
    const id = item?.requestId;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const jobs = [];
  for (const item of input.jobs) {
    const job = decodeJob(item, allowDemoActor);
    if (job && counts.get(job.requestId) === 1) jobs.push(job);
  }
  const identityIssueCount = input.identityIssueCount === undefined ? 0 : input.identityIssueCount;
  const rejected = input.rejectedCount === undefined ? 0 : input.rejectedCount;
  if (!validCadMinor(identityIssueCount) || !validCadMinor(rejected)) return null;
  return { jobs, identityIssueCount, rejectedCount: rejected + input.jobs.length - jobs.length };
}

/**
 * Check the returned snapshot against the requested action. Callers still
 * inspect persisted state after an ambiguous write.
 * @param {import("./domain.js").Command} command
 * @param {ReturnType<typeof decodeJob>} job
 */
export function matchesMutation(command, job) {
  if (!job || job.requestId !== command.requestId ||
      ("jobId" in command && command.jobId !== undefined && String(job.jobId) !== command.jobId)) return false;
  /** @type {Record<string, unknown>} */
  const fields = job;
  /** @type {Record<string, unknown>} */
  const billing = job.squareBilling;
  switch (command.action) {
    case "updateBooking": {
      return Object.entries(command).filter(([field]) => !["action", "requestId", "jobId"].includes(field)).every(([field, value]) =>
        Object.prototype.hasOwnProperty.call(job, field) && fields[field] === value);
    }
    case "sendDeposit":
      return job.status === "DEPOSIT_SENT" && instant(fields.depositSentAt) &&
        fields.quoteTotal === command.quoteTotal && fields.depositAmount === command.depositAmount &&
        fields.balanceDue === command.balanceDue && (fields.depositLink || "") === (command.depositLink || "");
    case "confirmBooking":
      return job.status === "CONFIRMED" && requestId(fields.calendarEventId) &&
        fields.calendarEventId !== fields.leadCalendarEventId && instant(fields.confirmedAt);
    case "completeJob":
      return job.status === "DONE" && fields.actualDurationHours === command.actualDurationHours &&
        instant(fields.completedAt);
    case "verifyDeposit":
      return job.squareDepositEvidence.paymentId === command.paymentId;
    case "createBilling":
    case "reconcileBilling":
    case "linkBilling":
      return typeof billing.invoiceId === "string" && billing.invoiceId.length > 0 &&
        instant(billing.checkedAt) &&
        (command.action !== "linkBilling" || billing.invoiceId === command.invoiceId);
    case "communication": {
      const history = job.communications.history;
      if (command.operation === "resolve") {
        return history.some(entry => entry.id === command.messageId && entry.status === command.deliveryStatus);
      }
      const last = history[history.length - 1];
      return last?.status === "PENDING_EXTERNAL" && last.kind === command.kind &&
        last.channel === command.channel && last.language === command.language;
    }
    case "markLost":
    case "cancelBooking":
    case "correctTerminalReason": {
      const history = job.terminalState.history;
      const last = Array.isArray(history) ? history[history.length - 1] : undefined;
      const target = command.action === "markLost" ? "LOST" :
        command.action === "cancelBooking" ? "CANCELLED" : job.status;
      return !job.terminalState.pending && object(last) && job.status === target && last.target === target &&
        last.reasonCode === command.reasonCode && last.reasonNote === command.reasonNote.trim();
    }
  }
}
