import { formatCurrency } from "./formatters.js";
import { paymentEvidence } from "./paymentStatus.js";

// The line shown after a job is marked done: what happened, and money still owing when the saved record says so.
export function doneMessage(job) {
  const owing = !job.balanceCollected && !paymentEvidence(job).balanceVerified && Number(job.balanceDue) > 0;
  return `${job.customerName} is marked done.${owing ? ` ${formatCurrency(job.balanceDue)} balance still to collect.` : ""}`;
}

export function confirmedMessage(job, demo) {
  const name = job.customerName || "Booking";
  if (demo) return `${name} is confirmed in this demo. No calendar or customer was contacted.`;
  const calendar = job.calendarEventId ? " and linked to the Jobs calendar" : "";
  return `${name} is confirmed${calendar}. Review the confirmation in Messages before sending.`;
}
