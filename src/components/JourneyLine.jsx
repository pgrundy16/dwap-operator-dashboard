import { useEffect, useRef, useState } from "react";
import { formatCurrency, formatDateTime, formatHours } from "../lib/formatters";
import { paymentEvidence, paymentStatus } from "../lib/paymentStatus";
import { isCalledOff } from "../lib/stages";

const STEPS = ["New", "Quote recorded", "Confirmed", "Done"];
const REACHED = { NEW: 0, DEPOSIT_SENT: 1, CONFIRMED: 2, DONE: 3 };
const words = (value) => value ? value.replaceAll("_", " ").toLowerCase() : "not checked";

function notes(job, index) {
  const evidence = paymentEvidence(job);
  if (index === 0) return [
    ["Submitted", formatDateTime(job.submittedAt)],
    job.status === "NEW" ? ["Still needed", "Quote and deposit recorded"] : null,
  ];
  if (index === 1) return [
    ["Recorded", job.depositSentAt ? formatDateTime(job.depositSentAt) : "No timestamp saved"],
    ["Quote / deposit", `${formatCurrency(job.quoteTotal)} / ${formatCurrency(job.depositAmount)}`],
    ["Payment", paymentStatus(job).label],
    job.squareBilling?.checkedAt ? ["Invoice deposit", `${words(job.squareBilling.depositOutcome)}, checked ${formatDateTime(job.squareBilling.checkedAt)}`] : null,
    job.squareDepositEvidence?.checkedAt ? ["Card check", `${words(job.squareDepositEvidence.outcome)}, checked ${formatDateTime(job.squareDepositEvidence.checkedAt)}`] : null,
    job.status === "DEPOSIT_SENT" ? ["Still needed", "Verify acceptance, payment and schedule, then confirm"] : null,
  ];
  if (index === 2) return [
    ["Confirmed", job.confirmedAt ? formatDateTime(job.confirmedAt) : "No timestamp saved"],
    ["Calendar", job.calendarEventId ? "Jobs event linked" : "No event ID in this record"],
    ["Balance evidence", evidence.balanceVerified ? "Square verified" : job.balanceCollected ? "Operator marked collected" : "Not verified"],
    job.status === "CONFIRMED" ? ["Still needed", "Actual duration, then mark done"] : null,
  ];
  return [
    ["Completed", job.completedAt ? formatDateTime(job.completedAt) : "No timestamp saved"],
    ["Actual time", formatHours(job.actualDurationHours)],
    ["Balance", evidence.balanceVerified ? "Square verified" : job.balanceCollected ? "Operator marked collected" : `${formatCurrency(job.balanceDue)} not recorded as collected`],
  ];
}

export function JourneyLine({ job }) {
  const closed = isCalledOff(job.status);
  const closure = job.terminalState?.history?.filter((item) => !item.correction).at(-1);
  const reached = closed ? REACHED[closure?.source] ?? (job.status === "CANCELLED" ? 2 : 0) : REACHED[job.status] ?? 0;
  // Opening a booking draws the line from the start; a booking that moves on draws only the stretch it just reached.
  const [from, setFrom] = useState({ reached, start: 0, moved: false });
  if (from.reached !== reached) setFrom({ reached, start: Math.max(0, Math.min(from.reached + 1, reached)), moved: reached > from.reached });
  const lineRef = useRef(null);
  useEffect(() => {
    // Off screen, the drawing waits until the line scrolls into view.
    const line = lineRef.current;
    if (typeof IntersectionObserver !== "function") return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) { line.dataset.waiting = ""; return; }
      delete line.dataset.waiting;
      observer.disconnect();
    });
    observer.observe(line);
    return () => { observer.disconnect(); delete line.dataset.waiting; };
  }, [reached]);
  return (
    <div ref={lineRef} className={`journey${closed ? " journey--closed" : ""}`} data-stage={job.status} data-moved={from.moved || undefined}>
      <div className="journey__track" aria-hidden="true"><span style={{ width: `${(reached / (STEPS.length - 1)) * 100}%` }} /></div>
      <ol aria-label="Booking journey">
        {STEPS.map((step, index) => {
          const done = index <= reached;
          const current = !closed && index === reached;
          return (
            <li key={step} className={done ? current ? "is-current" : "is-done" : "is-ahead"} aria-current={current ? "step" : undefined} style={{ "--step": Math.max(0, index - from.start) }}>
              {done ? (
                <span className="journey__step">
                  <i />
                  <span>{step}</span>
                  <span className="journey__tip" aria-hidden="true">
                    {notes(job, index).filter(Boolean).map(([label, value]) => <span key={label}><b>{label}</b>{value}</span>)}
                  </span>
                </span>
              ) : (
                <span className="journey__step"><i /><span>{step}</span><span className="visually-hidden">, not reached</span></span>
              )}
            </li>
          );
        })}
      </ol>
      <details className="journey__details">
        <summary>Step details</summary>
        <dl>
          {STEPS.map((step, index) => index <= reached ? notes(job, index).filter(Boolean).map(([label, value]) => <div key={`${step}-${label}`}><dt>{step}: {label}</dt><dd>{value}</dd></div>) : null)}
        </dl>
      </details>
      {closed ? <p className="journey__closed">{job.status === "LOST" ? "Closed as lost" : "Cancelled"}{closure?.at ? ` · ${formatDateTime(closure.at)}` : ""}</p> : null}
    </div>
  );
}
