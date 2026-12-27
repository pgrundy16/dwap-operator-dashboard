// Display-only reading of saved payment facts. "Square verified" appears only for provider evidence that
// matches the current amounts; operator attestations are always labelled as such.
import { isCalledOff } from "./stages.js";
const REVIEW = ["REFUND_REVIEW", "RECONCILIATION_REQUIRED", "AMOUNT_MISMATCH"];
const cents = (value) => Math.round(Number(value) * 100);

export function paymentEvidence(job) {
  const billing = job.squareBilling || {};
  const standalone = job.squareDepositEvidence || {};
  const stale = Boolean(billing.intent) &&
    (billing.intent.quoteCents !== cents(job.quoteTotal) || billing.intent.depositCents !== cents(job.depositAmount));
  const standaloneCurrent = standalone.expectedDepositCents === cents(job.depositAmount);
  const outcomes = [billing.depositOutcome, billing.balanceOutcome, standaloneCurrent ? standalone.outcome : undefined];
  const needsReview = outcomes.some((outcome) => REVIEW.includes(outcome));
  return {
    stale,
    needsReview,
    outcomes,
    depositVerified: !stale && !needsReview &&
      (billing.depositOutcome === "VERIFIED" || (standaloneCurrent && standalone.outcome === "VERIFIED")),
    balanceVerified: !stale && !needsReview && billing.balanceOutcome === "VERIFIED",
  };
}

export function paymentStatus(job) {
  if (job.quoteTotal === null || job.quoteTotal === undefined) return { label: "Not quoted", tone: "idle" };
  const evidence = paymentEvidence(job);
  if (evidence.needsReview) return { label: "Needs payment review", tone: "alert" };
  if (evidence.stale) return { label: "Amounts changed, reconcile", tone: "alert" };
  if (isCalledOff(job.status)) {
    const review = job.terminalState?.financialReview;
    return review?.refundReviewRequired || review?.balanceReviewRequired || review?.invoiceReviewRequired
      ? { label: "Closed, review funds", tone: "alert" }
      : { label: "Closed", tone: "idle" };
  }
  if (evidence.balanceVerified && evidence.depositVerified) return { label: "Paid, Square verified", tone: "verified" };
  if (job.balanceCollected) return { label: "Balance collected, operator marked", tone: "noted" };
  if (evidence.depositVerified) return { label: "Deposit Square verified", tone: "verified" };
  if (evidence.outcomes.includes("PENDING")) return { label: "Payment pending", tone: "waiting" };
  if (evidence.outcomes.includes("PARTIAL")) return { label: "Partly paid", tone: "waiting" };
  if (job.depositPaid) return { label: "Deposit paid, operator marked", tone: "noted" };
  if (job.status === "NEW") return { label: "Not requested", tone: "idle" };
  return { label: "Not paid", tone: "waiting" };
}
