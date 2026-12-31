import { useMemo, useState } from "react";
import { PageNote, BookingLoadState } from "./PageNote";
import { Icon } from "./icons";
import { RoutePlayer } from "./RoutePlayer";
import { useOrderGlide, useSlideIn } from "../lib/motion";
import { formatCurrency } from "../lib/formatters";
import { StatusPill } from "./StatusPill";
import {
  DEPOT, addDays, clockShort, dayStops, driveKm, driveMinutes, fmtDay, isCommitted, jobSpan, jobsByDate,
  minutesLabel, place, torontoToday,
} from "../lib/schedule";

// Greedy nearest-pickup ordering from the depot. A stand-in for a real routing engine, so it ignores customer times.
function optimise(list) {
  const left = list.map((job) => ({ job, p: place(job.pickupAddress), d: place(job.dropoffAddress || job.pickupAddress) }));
  const out = [];
  let at = DEPOT;
  while (left.length) {
    left.sort((a, b) => driveMinutes(at, a.p) - driveMinutes(at, b.p));
    const next = left.shift();
    out.push(next.job);
    at = next.d;
  }
  return out;
}

function plan(list, keepTimes) {
  if (!list.length) return null;
  const rows = [];
  let at = DEPOT; let drive = 0; let km = 0; let clock = null; let idle = 0;
  list.forEach((job, i) => {
    const span = jobSpan(job);
    const length = span.end - span.start;
    const from = place(job.pickupAddress); const to = place(job.dropoffAddress || job.pickupAddress);
    const leg = driveMinutes(at, from);
    drive += leg; km += driveKm(at, from);
    let start;
    if (keepTimes) {
      start = span.start;
      if (i > 0) idle += Math.max(0, start - clock - leg);
    } else {
      start = i === 0 ? span.start : clock + leg;
    }
    rows.push({ job, leg, legKm: driveKm(at, from), start, end: start + length, moved: !keepTimes && start !== span.start, tight: keepTimes && i > 0 && start - clock < leg });
    clock = start + length; at = to;
  });
  const back = driveMinutes(at, DEPOT);
  drive += back; km += driveKm(at, DEPOT);
  return { rows, drive, km: Math.round(km * 10) / 10, idle, back, backKm: driveKm(at, DEPOT), leave: rows[0].start - rows[0].leg, home: clock + back };
}

export function DispatchPage(props) {
  if (props.isLoading || props.dataError) return <BookingLoadState {...props} />;
  return <DispatchPageContent {...props} />;
}

function DispatchPageContent({ jobs, onOpenJob }) {
  const today = torontoToday();
  const byDate = useMemo(() => jobsByDate(jobs), [jobs]);
  const [date, setDate] = useState(() => { for (let i = 0; i < 14; i += 1) { if (byDate.has(addDays(today, i))) return addDays(today, i); } return today; });
  const [mode, setMode] = useState("booked");
  const [stop, setStop] = useState(""); // where the truck on the map is, or is heading
  const [showSummary, setShowSummary] = useState(false); // phones only; wider screens always show the figures
  // Another day arrives from the side it lies on, like another week does.
  useSlideIn(".dispatch .tiles, .dispatch__split, .dispatch > .page-note", date);
  const list = useMemo(() => byDate.get(date) || [], [byDate, date]);
  const booked = useMemo(() => plan(list, true), [list]);
  const best = useMemo(() => plan(optimise(list), false), [list]);
  const shown = mode === "booked" ? booked : best;
  const saves = booked && best ? booked.drive - best.drive : 0;
  const strip = Array.from({ length: 16 }, (_, i) => addDays(today, i - 3));
  function chooseDay(event, index) {
    const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: strip.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(strip.length - 1, target));
    setDate(strip[next]);
    event.currentTarget.parentElement.querySelectorAll(".daypick__day")[next]?.focus();
  }
  const orderedJobs = shown ? shown.rows : [];
  // Pins carry the job's number from the list beside the map: a circle where it is picked up, a square where it goes.
  const stops = orderedJobs.flatMap(({ job }, i) => dayStops([job]).map((s) => ({ ...s, n: i + 1 })));
  const pathPts = [{ ...DEPOT, kind: "depot" }, ...stops, { ...DEPOT, kind: "depot" }];
  const moved = best ? best.rows.filter((r) => r.moved).length : 0;
  useOrderGlide(".route-list", mode);
  const span = shown ? shown.home - shown.leave : 0;
  return (
    <section className="page dispatch" aria-label="Dispatch">
      <h2 className="visually-hidden">Dispatch</h2>
      <div className="board ink">
      <div className="daypick" role="group" aria-label="Choose a day">
        {strip.map((d, index) => {
          const count = (byDate.get(d) || []).length;
          return (
            <button type="button" key={d} className="daypick__day"
              tabIndex={d === (strip.includes(date) ? date : today) ? 0 : -1} data-busy={count > 0 || undefined}
              onKeyDown={(event) => chooseDay(event, index)} aria-pressed={d === date} onClick={() => setDate(d)}>
              <span>{d === today ? "Today" : fmtDay(d, { weekday: "short" })}</span>
              <strong>{fmtDay(d, { day: "numeric" })}</strong>
              <em>{count ? `${count} ${count === 1 ? "job" : "jobs"}` : "–"}</em>
            </button>
          );
        })}
        <label className="daypick__jump">Any date<input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
      </div>

      {shown ? (
        <>
          <button type="button" className="phone-toggle" aria-expanded={showSummary} aria-controls="dispatch-summary" onClick={() => setShowSummary((v) => !v)}>
            <span>Day summary</span><Icon name="chevronDown" size={16} />
          </button>
          <div className="tiles phone-fold" id="dispatch-summary" data-open={showSummary}>
            <div className="tile"><span>Jobs</span><strong>{list.length}</strong><em>{list.filter(isCommitted).length} booked in</em></div>
            <div className="tile"><span>Estimated driving</span><strong>{minutesLabel(shown.drive)}</strong><em>{shown.km} km with depot legs</em></div>
            <div className="tile"><span>Downtime</span><strong>{minutesLabel(shown.idle)}</strong><em>{mode === "booked" ? "gaps between jobs" : "none after reordering"}</em></div>
            <div className="tile"><span>Day length</span><strong>{minutesLabel(span)}</strong><em>{clockShort(shown.leave)} to {clockShort(shown.home)}</em></div>
          </div>
        </>
      ) : null}
      </div>

      {!shown ? <PageNote kind="empty">No bookings on {fmtDay(date, { weekday: "long", month: "long", day: "numeric" })}. Pick a day with jobs to see its route.</PageNote> : (
        <>
          <div className="segmented" role="group" aria-label="Route order">
            <button type="button" aria-pressed={mode === "booked"} onClick={() => setMode("booked")}>Booked times</button>
            <button type="button" aria-pressed={mode === "best"} onClick={() => setMode("best")}>Suggested order (demo)</button>
          </div>
          {mode === "best" ? (
            <PageNote>{saves === 0 ? "Estimated driving time is unchanged" : `Estimated driving time is ${minutesLabel(Math.abs(saves))} ${saves > 0 ? "shorter" : "longer"}`}{moved ? `. This would move ${moved} customer ${moved === 1 ? "time" : "times"}. Nothing is changed.` : ". No customer times move."}</PageNote>
          ) : saves > 0 && list.length > 1 ? <PageNote>A different order could save about {minutesLabel(saves)} of driving. See Suggested order.</PageNote> : null}
          <div className="dispatch__split">
            <ol className="route-list">
              <li className="route-list__depot"><span className="route-list__pin">D</span><span><strong>Leave depot</strong>{clockShort(shown.leave)}</span></li>
              {shown.rows.map(({ job, leg, legKm, start, end, moved: isMoved, tight }, i) => (
                <li key={job.requestId} className="route-list__stop" data-here={stop === job.requestId || undefined} data-stop={job.requestId}>
                  <p className="route-list__leg"><Icon name="route" size={14} /> Drive {minutesLabel(leg)} · {legKm} km{tight ? <span className="route-list__tight">Tight</span> : null}</p>
                  <button type="button" data-stage={job.status} className={`route-card ${isCommitted(job) ? "is-committed" : "is-open"}`} onClick={() => onOpenJob(job.requestId)}>
                    <span className="route-card__n">{i + 1}</span>
                    <span className="route-card__main">
                      <span className="route-card__time">{clockShort(start)} – {clockShort(end)}{isMoved ? <em> moved from {clockShort(jobSpan(job).start)}</em> : null}</span>
                      <strong>{job.customerName}</strong>
                      <span>{job.serviceType} · {job.helpersNeeded} helper{job.helpersNeeded > 1 ? "s" : ""} · {formatCurrency(job.quoteTotal)}</span>
                      <span className="route-card__addr"><b>From</b>{job.pickupAddress}</span>
                      <span className="route-card__addr"><b>To</b>{job.dropoffAddress || "Pickup only"}</span>
                    </span>
                    <StatusPill status={job.status} />
                  </button>
                  {i < shown.rows.length - 1 && mode === "booked" ? (() => { const next = shown.rows[i + 1]; const gap = next.start - end - next.leg; return gap > 0 ? <p className="route-list__idle">Downtime {minutesLabel(gap)}</p> : null; })() : null}
                </li>
              ))}
              <li className="route-list__depot"><p className="route-list__leg"><Icon name="route" size={14} /> Drive {minutesLabel(shown.back)} · {shown.backKm} km</p><span className="route-list__pin">D</span><span><strong>Back at depot</strong>{clockShort(shown.home)}</span></li>
            </ol>
            <div className="dispatch__map"><RoutePlayer rows={shown.rows} leave={shown.leave} home={shown.home} back={shown.back} isToday={date === today} onStop={setStop} stops={stops} path={pathPts} aspect={1.5} label={`Route for ${fmtDay(date, { weekday: "long", month: "long", day: "numeric" })}`} /></div>
          </div>
        </>
      )}
    </section>
  );
}
