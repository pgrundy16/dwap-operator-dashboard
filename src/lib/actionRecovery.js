export function selectBooking(jobs, requestId) {
  return jobs.find(job => job.requestId === requestId) || jobs[0];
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
