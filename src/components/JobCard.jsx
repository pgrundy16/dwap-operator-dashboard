import { memo } from "react";
import { StatusPill } from "./StatusPill";
import { formatCurrency, formatJobTime } from "../lib/formatters";
import { paymentStatus } from "../lib/paymentStatus";
import { waitingDays } from "../lib/jobMetrics";
import { Icon } from "./icons";

export const JobCard = memo(function JobCard({ job, isActive, onSelect, index = 0, conflict = null }) {
  const payment = paymentStatus(job);
  const waiting = waitingDays(job);
  const hasQuote = job.quoteTotal !== null && job.quoteTotal !== undefined;
  return (
    <button
      type="button"
      className={`job-card ${isActive ? "job-card--active" : ""} ${["CONFIRMED", "DONE"].includes(job.status) ? "job-card--committed" : ["NEW", "DEPOSIT_SENT"].includes(job.status) ? "job-card--open" : ""}`}
      aria-current={isActive || undefined}
      style={{ "--i": Math.min(index, 6) }}
      onClick={(event) => onSelect(job.requestId, "operations", event.currentTarget)}
    >
      <span className="job-card__header">
        <span className="job-card__name">{job.customerName}</span>
        <StatusPill status={job.status} />
      </span>
      <span className="job-card__service">{job.serviceType}{waiting === null ? "" : <span className={`job-card__age${waiting >= 3 ? " job-card__age--stale" : ""}`}> · {waiting === 0 ? "waiting since today" : `waiting ${waiting} day${waiting === 1 ? "" : "s"}`}</span>}</span>
      <span className="job-card__meta-grid">
        <span>{formatJobTime(job.preferredDate, job.preferredTime)}</span>
        <span>{job.helpersNeeded} helper{job.helpersNeeded > 1 ? "s" : ""}</span>
        {hasQuote ? <span>Quote {formatCurrency(job.quoteTotal)}</span> : null}
        {hasQuote ? <span>{["LOST", "CANCELLED"].includes(job.status) ? "Recorded balance" : "Balance"} {formatCurrency(job.balanceDue)}</span> : null}
      </span>
      <span className="job-card__route-grid">
        <span className="job-card__route"><strong className="job-card__label visually-hidden">From</strong><span>{job.pickupAddress}</span></span>
        <span className="job-card__route"><strong className="job-card__label visually-hidden">To</strong><span>{job.dropoffAddress || "Pickup only"}</span></span>
      </span>
      <span className={`payment payment--${payment.tone}`}>{payment.label}</span>
      {conflict ? <span className={`conflict-flag conflict-flag--${conflict}`}><Icon name="alert" size={14} />{conflict === "hard" ? "Time conflict" : "Overlaps another request"}</span> : null}
    </button>
  );
});
