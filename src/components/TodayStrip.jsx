import { useEffect, useState } from "react";
import { layoutDay, nowPosition, torontoMinutes } from "../lib/dayStrip";
import { conflictLevel } from "../lib/jobMetrics";
import { Icon } from "./icons";
import { isPhone } from "../lib/screen";

// "Today" as a dispatch board: each confirmed or finished job as a block on a time axis. Selecting a block opens the
// booking. On phones the axis drops away and the same blocks become a plain list in time order.
export function TodayStrip({ jobs, selectedRequestId, onSelect, conflicts }) {
  const { items, ticks, lanes, start, end } = layoutDay(jobs);
  const [minutes, setMinutes] = useState(() => torontoMinutes());
  const [open, setOpen] = useState(() => !isPhone());
  useEffect(() => {
    const timer = window.setInterval(() => setMinutes(torontoMinutes()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const now = nowPosition(minutes, { start, end });
  if (!items.length) return null;
  return (
    <section className="today-strip" aria-label="Today's schedule" data-open={open}>
      <div className="today-strip__head">
        <h2>Today</h2>
        <span>{items.length} {items.length === 1 ? "job" : "jobs"}</span>
        <button type="button" className="today-strip__toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? "Hide" : "Show"}</button>
      </div>
      <div className="today-strip__axis" aria-hidden="true">
        {ticks.filter((tick) => now === null || Math.abs(tick.left - now) > 7).map((tick) => <span key={tick.label} data-last={tick.left >= 99 || undefined} style={{ left: `${tick.left}%` }}>{tick.label}</span>)}
      </div>
      <ol className="today-strip__track" style={{ "--lanes": lanes }}>
        {now === null ? null : <li className="today-strip__now" aria-hidden="true" style={{ "--now": `${now}%` }}><span>Now</span></li>}
        {items.map(({ requestId, job, lane, left, width, startLabel, endLabel }, index) => (
          <li key={requestId} style={{ "--left": `${left}%`, "--width": `${width}%`, "--lane": lane, "--n": Math.min(index, 6) }}>
            <button type="button" data-stage={job.status} className={`today-block today-block--${job.status.toLowerCase()}`} data-conflict={conflictLevel(conflicts?.get(requestId)) || undefined} aria-current={requestId === selectedRequestId || undefined} title={`${job.customerName}, ${startLabel} to ${endLabel}${conflicts?.has(requestId) ? ". Overlaps another booking." : ""}`} onClick={() => onSelect(job)}>
              <span className="today-block__time">{startLabel.replace(":00", "")} to {endLabel.replace(":00", "")}</span>
              <span className="today-block__name">{job.customerName}</span>
              {job.status === "DONE" ? <Icon name="check" size={14} /> : null}
              <span className="visually-hidden">{job.status === "DONE" ? "Done" : "Confirmed"}</span>
            </button>
          </li>
        ))}
      </ol>
      {items.every(({ job }) => job.status === "DONE")
        ? <p className="today-strip__wrap" role="status"><Icon name="check" size={16} />{items.length === 1 ? "Today's job is done." : `All ${items.length} of today's jobs are done.`}</p> : null}
    </section>
  );
}
