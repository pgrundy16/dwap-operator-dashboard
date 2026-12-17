export function selectBooking(jobs, requestId) {
  return requestId ? jobs.find(job => job.requestId === requestId) : jobs[0];
}

export function matchesExpectedFields(job, expectedFields) {
  if (!job || typeof job !== "object") return false;
  return Object.entries(expectedFields).every(([field, expected]) =>
    (job[field] ?? null) === (expected ?? null));
}

export function hasCommunicationOutcome(job, messageId, status) {
  return Array.isArray(job?.communications?.history) &&
    job.communications.history.some((item) => item.id === messageId && item.status === status);
}

export function hasConfirmedCalendarEvent(job) {
  return job?.status === "CONFIRMED" && typeof job.calendarEventId === "string" && job.calendarEventId.length > 0;
}

export function hasPersistedActionReceipt(job, receipt, requestId, field) {
  const evidence = receipt?.[field];
  return Boolean(job?.requestId === requestId && receipt?.requestId === requestId &&
    evidence && typeof evidence === "object" && !Array.isArray(evidence) && Object.keys(evidence).length > 0 &&
    JSON.stringify(job[field]) === JSON.stringify(evidence));
}

export async function recoverSavedJob(reload, matches) {
  try {
    const persisted = await reload();
    return matches(persisted) ? persisted : null;
  } catch {
    return null;
  }
}

export function hasRecoveredInvoice(job, previous) {
  const saved = job?.squareBilling;
  const prior = previous.squareBilling;
  return Boolean(saved && job.requestId === previous.requestId && saved.requestId === job.requestId &&
    saved.environment === "sandbox" && saved.customerId && saved.orderId && saved.invoiceId &&
    (!prior?.customerId || prior.customerId === saved.customerId) &&
    (!prior?.orderId || prior.orderId === saved.orderId) &&
    (!prior?.invoiceId || prior.invoiceId === saved.invoiceId) &&
    saved.intent?.quoteCents === Math.round(previous.quoteTotal * 100) &&
    saved.intent?.depositCents === Math.round(previous.depositAmount * 100) &&
    saved.status && saved.status !== "DRAFT" && saved.publicUrl && !saved.lastError &&
    Number.isFinite(Date.parse(saved.checkedAt)) &&
    (!prior?.checkedAt || Date.parse(saved.checkedAt) > Date.parse(prior.checkedAt)));
}
