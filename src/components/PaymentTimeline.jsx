import { memo } from "react";
import { Icon } from "./icons";
import { formatCurrency } from "../lib/formatters";
import { paymentEvidence } from "../lib/paymentStatus";

const has = (value) => value !== null && value !== undefined && value !== "";

// Quote, deposit and balance on one line, each with where the claim comes from:
// Square-verified provider evidence, an operator attestation, or nothing yet.
function stepsFor(job) {
  const evidence = paymentEvidence(job);
  const review = evidence.needsReview || evidence.stale;
  const reviewChip = { tone: "alert", icon: "alert", text: evidence.stale ? "Amounts changed, reconcile" : "Needs review" };
  const deposit = review ? reviewChip
    : evidence.depositVerified ? { tone: "verified", icon: "check", text: "Square verified" }
    : job.depositPaid ? { tone: "noted", icon: "edit", text: "Operator marked paid" }
    : has(job.depositAmount) ? { tone: "waiting", icon: "clock", text: "Not paid" }
    : { tone: "idle", icon: "minus", text: "Awaiting quote" };
  const balance = review ? reviewChip
    : evidence.balanceVerified ? { tone: "verified", icon: "check", text: "Square verified" }
    : job.balanceCollected ? { tone: "noted", icon: "edit", text: "Operator marked collected" }
    : has(job.balanceDue) ? { tone: "waiting", icon: "clock", text: "Outstanding" }
    : { tone: "idle", icon: "minus", text: "Awaiting quote" };
  return [
    { key: "quote", label: "Quote", amount: job.quoteTotal, chip: has(job.quoteTotal) ? { tone: "noted", icon: "edit", text: "Operator recorded" } : { tone: "idle", icon: "minus", text: "Not quoted" } },
    { key: "deposit", label: "Deposit", amount: job.depositAmount, chip: deposit },
    { key: "balance", label: "Balance", amount: job.balanceDue, chip: balance },
  ];
}

export const PaymentTimeline = memo(function PaymentTimeline({ job }) {
  return (
    <article className="detail-section pay-timeline-section">
      <div className="detail-section__title-row">
        <h3>Payment</h3>
        <p>Square verified means provider evidence. Operator marked is your own record.</p>
      </div>
      <ol className="pay-timeline" aria-label="Payment timeline">
        {stepsFor(job).map(({ key, label, amount, chip }) => (
          <li key={key} className={`pay-step pay-step--${chip.tone}`}>
            <span className="pay-step__label">{label}</span>
            <strong className="pay-step__amount">{has(amount) ? formatCurrency(amount) : "—"}</strong>
            <span className={`chip chip--${chip.tone}`}><Icon name={chip.icon} size={12} /> {chip.text}</span>
          </li>
        ))}
      </ol>
    </article>
  );
});
