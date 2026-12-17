// @ts-check
import { cents, instant, object, paymentLink } from "../../contracts/scalars.js";

/** An explicit Request ID selects exactly one row. A repeated ID is ambiguous, so it selects nothing. Without an ID the first row is returned for callers that only want a default. @template {{ requestId: string }} T @param {T[]} jobs @param {string | null | undefined} requestId */
export function selectBooking(jobs, requestId) {
  if (!requestId) return jobs[0];
  const matches = jobs.filter(job => job.requestId === requestId);
  return matches.length === 1 ? matches[0] : undefined;
}

/** @param {unknown} job @param {Record<string, unknown>} expectedFields */
export function matchesExpectedFields(job, expectedFields) {
  if (!object(job)) return false;
  return Object.entries(expectedFields).every(([field, expected]) =>
    (job[field] ?? null) === (expected ?? null));
}

/** @param {unknown} job @param {string} messageId @param {"SENT" | "FAILED"} status */
export function hasCommunicationOutcome(job, messageId, status) {
  return object(job) && object(job.communications) && Array.isArray(job.communications.history) &&
    job.communications.history.some((item) => object(item) && item.id === messageId && item.status === status);
}

/** @param {unknown} job */
export function hasConfirmedCalendarEvent(job) {
  return object(job) && job.status === "CONFIRMED" && typeof job.calendarEventId === "string" && job.calendarEventId.length > 0;
}

/** @param {unknown} job @param {unknown} receipt @param {string} requestId @param {"communications" | "terminalState" | "squareBilling" | "squareDepositEvidence"} field */
export function hasPersistedActionReceipt(job, receipt, requestId, field) {
  if (!object(job) || !object(receipt)) return false;
  const evidence = receipt[field];
  return Boolean(job.requestId === requestId && receipt.requestId === requestId &&
    object(evidence) && Object.keys(evidence).length > 0 &&
    JSON.stringify(job[field]) === JSON.stringify(evidence));
}

/** @template T @param {() => Promise<T>} reload @param {(persisted: T) => boolean} matches */
export async function recoverSavedJob(reload, matches) {
  try {
    const persisted = await reload();
    return matches(persisted) ? persisted : null;
  } catch {
    return null;
  }
}

/** @param {unknown} job @param {unknown} previous */
export function hasRecoveredInvoice(job, previous) {
  if (!object(job) || !object(previous) || !object(job.squareBilling)) return false;
  const saved = job.squareBilling;
  const prior = object(previous.squareBilling) ? previous.squareBilling : undefined;
  const quote = cents(previous.quoteTotal), deposit = cents(previous.depositAmount);
  const checkedAt = saved.checkedAt;
  const priorCheckedAt = prior?.checkedAt;
  return Boolean(job.requestId === previous.requestId && saved.requestId === job.requestId &&
    saved.environment === "sandbox" && saved.customerId && saved.orderId && saved.invoiceId &&
    (!prior?.customerId || prior.customerId === saved.customerId) &&
    (!prior?.orderId || prior.orderId === saved.orderId) &&
    (!prior?.invoiceId || prior.invoiceId === saved.invoiceId) &&
    quote !== null && deposit !== null && object(saved.intent) &&
    saved.intent.quoteCents === quote && saved.intent.depositCents === deposit &&
    saved.status && saved.status !== "DRAFT" && saved.publicUrl && paymentLink(saved.publicUrl) && !saved.lastError &&
    typeof checkedAt === "string" && instant(checkedAt) &&
    (!priorCheckedAt || (typeof priorCheckedAt === "string" && instant(priorCheckedAt) &&
      Date.parse(checkedAt) > Date.parse(priorCheckedAt))));
}
