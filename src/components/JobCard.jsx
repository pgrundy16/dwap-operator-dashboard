import { memo } from "react";
import { StatusPill } from "./StatusPill";
import { formatCurrency, formatJobTime } from "../lib/formatters";
import { paymentStatus } from "../lib/paymentStatus";
import { waitingDays } from "../lib/jobMetrics";
import { Icon } from "./icons";

export const JobCard = memo(function JobCard({ job, isActive, onSelect, index = 0, conflict = null }) {
  const payment = paymentStatus(job);
  const waiting = waitingDays(job);
  const closed = ["LOST", "CANCELLED"].includes(job.status);
  const hasQuote = job.quoteTotal !== null && job.quoteTotal !== undefined;
  return (
    <button
      type="button"
      className={`job-card ${isActive ? "job-card--active ink" : ""}`}
      aria-current={isActive || undefined}
      style={{ "--i": Math.min(index, 6) }}
      onClick={(event) => onSelect(job.requestId, "operations", event.currentTarget)}
    >
      <span className="job-card__header">
        <span className="job-card__name">{job.customerName}</span>
        {/* The group heading already names every open stage, so only an ended booking repeats its status by sight. */}
        <span className={closed ? undefined : "visually-hidden"}><StatusPill status={job.status} /></span>
        {!closed && waiting !== null ? <span className={`job-card__age${waiting >= 3 ? " job-card__age--stale" : ""}`}>{waiting === 0 ? "waiting since today" : `waiting ${waiting} day${waiting === 1 ? "" : "s"}`}</span> : null}
      </span>
      <span className="job-card__when">{formatJobTime(job.preferredDate, job.preferredTime)}</span>
      <span className="job-card__service"><span>{job.serviceType}</span><span>{job.helpersNeeded} helper{job.helpersNeeded > 1 ? "s" : ""}</span></span>
      <span className="job-card__route">
        <strong className="visually-hidden">From</strong><span>{job.pickupAddress}</span>
        <i aria-hidden="true"> → </i>
        <strong className="visually-hidden">To</strong><span>{job.dropoffAddress || "Pickup only"}</span>
      </span>
      <span className="job-card__money">
        <span className={`payment payment--${payment.tone}`}>{payment.label}</span>
        {hasQuote ? <span className="job-card__amounts"><span>Quote {formatCurrency(job.quoteTotal)}</span><span>{closed ? "Recorded balance" : "Balance"} {formatCurrency(job.balanceDue)}</span></span> : null}
      </span>
      {conflict ? <span className={`conflict-flag conflict-flag--${conflict}`}><Icon name="alert" size={14} />{conflict === "hard" ? "Time conflict" : "Overlaps another request"}</span> : null}
    </button>
  );
});
