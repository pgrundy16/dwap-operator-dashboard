import { StatusPill } from "./StatusPill";
import { formatCurrency, formatJobTime } from "../lib/formatters";
import { paymentStatus } from "../lib/paymentStatus";

export function JobCard({ job, isActive, onSelect }) {
  const payment = paymentStatus(job);
  return (
    <button
      type="button"
      className={`job-card ${isActive ? "job-card--active" : ""}`}
      aria-current={isActive || undefined}
      onClick={() => onSelect(job.requestId)}
    >
      <span className="job-card__header">
        <span className="job-card__name">{job.customerName}</span>
        <StatusPill status={job.status} />
      </span>
      <span className="job-card__service">{job.serviceType}</span>
      <span className="job-card__meta-grid">
        <span>{formatJobTime(job.preferredDate, job.preferredTime)}</span>
        <span>{job.helpersNeeded} helper{job.helpersNeeded > 1 ? "s" : ""}</span>
        <span>Quote {formatCurrency(job.quoteTotal)}</span>
        <span>{["LOST", "CANCELLED"].includes(job.status) ? "Recorded balance" : "Balance"} {formatCurrency(job.balanceDue)}</span>
      </span>
      <span className="job-card__route-grid">
        <span className="job-card__route"><strong>From</strong><span>{job.pickupAddress}</span></span>
        <span className="job-card__route"><strong>To</strong><span>{job.dropoffAddress || "Pickup only"}</span></span>
      </span>
      <span className={`payment payment--${payment.tone}`}>{payment.label}</span>
    </button>
  );
}
