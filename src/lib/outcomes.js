import { formatCurrency } from "./formatters.js";
import { paymentEvidence } from "./paymentStatus.js";

// The line shown after a job is marked done: what happened, and money still owing when the saved record says so.
export function doneMessage(job) {
  const owing = !job.balanceCollected && !paymentEvidence(job).balanceVerified && Number(job.balanceDue) > 0;
  return `${job.customerName} is marked done.${owing ? ` ${formatCurrency(job.balanceDue)} balance still to collect.` : ""}`;
}
