import { Icon } from "./icons";
import { DEPOT, clockShort, driveMinutes, fmtDay, isCommitted, jobSpan, minutesLabel, place, torontoToday } from "../lib/schedule";
import { torontoMinutes } from "../lib/dayStrip";

// One line on every page: the next committed job and how far away it is. Drive time is a demo estimate.
export function NextUp({ jobs, onOpen, skipToday = false }) {
  const today = torontoToday();
  const nowMin = torontoMinutes();
  const upcoming = jobs
    .filter((job) => job.status === "CONFIRMED" && job.preferredDate && (job.preferredDate > today || (job.preferredDate === today && jobSpan(job).end > nowMin)))
    .sort((a, b) => `${a.preferredDate} ${a.preferredTime}`.localeCompare(`${b.preferredDate} ${b.preferredTime}`));
  const next = upcoming[0];
  if (!next || (skipToday && next.preferredDate === today)) return null;
  const { start } = jobSpan(next);
  const sameDay = jobs.filter((j) => isCommitted(j) && j.preferredDate === next.preferredDate && jobSpan(j).end <= start && j.requestId !== next.requestId).sort((a, b) => jobSpan(b).end - jobSpan(a).end)[0];
  const from = sameDay ? place(sameDay.dropoffAddress || sameDay.pickupAddress) : DEPOT;
  const drive = driveMinutes(from, place(next.pickupAddress));
  const when = next.preferredDate === today ? clockShort(start) : `${fmtDay(next.preferredDate, { weekday: "short" })} ${clockShort(start)}`;
  const inMin = next.preferredDate === today ? start - nowMin : null;
  return (
    <p className="nextup" role="status">
      <span className="nextup__tag">Next</span>
      <button type="button" className="nextup__job" onClick={() => onOpen(next.requestId)}>
        <strong>{when}</strong> {next.customerName}<span className="nextup__service"> · {next.serviceType}</span>
      </button>
      <span className="nextup__meta">{inMin !== null && inMin > 0 ? `in ${minutesLabel(inMin)} · ` : inMin !== null ? "in progress" : ""}{inMin !== null && inMin <= 0 ? "" : <>about {minutesLabel(drive)} drive (est.) <Icon name="route" size={14} /></>}</span>
    </p>
  );
}
