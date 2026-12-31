import { useEffect, useMemo, useRef, useState } from "react";
import { PageNote, BookingLoadState } from "./PageNote";
import { Icon } from "./icons";
import { StatusPill } from "./StatusPill";
import { openDayFrom, useSlideIn } from "../lib/motion";
import { formatCurrency } from "../lib/formatters";
import { conflictLevel, conflictMap } from "../lib/jobMetrics";
import { PaymentLabel } from "./PaymentLabel";
import { torontoMinutes } from "../lib/dayStrip";
import {
  addDays, axisFor, clockShort, dayCrew, dayTimeline, fmtDay, hoursTicks, isCommitted, jobSpan, jobsByDate,
  minutesLabel, overlapLanes, torontoToday, weekDays, weekLabel, weekStart,
} from "../lib/schedule";

// Committed (confirmed, done) jobs are solid and carry a lock or tick: they are booked. Open requests are
// dashed outlines: they may still change.
function Commit({ job }) {
  if (job.status === "DONE") return <span className="commit commit--done"><Icon name="check" size={14} />Done</span>;
  if (isCommitted(job)) return <span className="commit"><Icon name="lock" size={14} />Confirmed</span>;
  return <span className="commit commit--open">{job.status === "NEW" ? "New request" : "Quote recorded"}</span>;
}

function Legend() {
  return (
    <ul className="legend" aria-label="Legend">
      <li><i className="legend__swatch legend__swatch--committed" />Booked: confirmed or done</li>
      <li><i className="legend__swatch legend__swatch--open" />Not booked yet: needs a quote or a deposit</li>
      <li><i className="legend__swatch legend__swatch--travel" />Travel</li>
    </ul>
  );
}

function dayStats(list) {
  const t = dayTimeline(list);
  return {
    count: list.length,
    value: list.filter((j) => isCommitted(j)).reduce((s, j) => s + Number(j.quoteTotal || 0), 0),
    pending: list.filter((j) => !isCommitted(j)).reduce((s, j) => s + Number(j.quoteTotal || 0), 0),
    drive: t.driveTotal, idle: t.idleTotal,
  };
}

export function WeekPage(props) {
  if (props.isLoading || props.dataError) return <BookingLoadState {...props} />;
  return <WeekPageContent {...props} />;
}

function WeekPageContent({ jobs, onOpenJob, day: heldDay, onDay, anchor: heldAnchor, onAnchor }) {
  const today = torontoToday();
  const conflicts = useMemo(() => conflictMap(jobs), [jobs]);
  // The app keeps the day and the week, so Back returns to them. Without it the page keeps its own.
  const [ownDay, setOwnDay] = useState(null);
  const [ownAnchor, setOwnAnchor] = useState(null);
  const [showDates, setShowDates] = useState(false); // phones only; wider screens always show the date controls
  const day = onDay ? heldDay : ownDay;
  const setDay = onDay || setOwnDay;
  const anchor = (onAnchor ? heldAnchor : ownAnchor) || weekStart(today);
  const setAnchor = onAnchor || setOwnAnchor;
  const lastDay = useRef(null);
  const openDay = (d, trigger) => { if (d) lastDay.current = trigger; openDayFrom(d || day, () => setDay(d)); };
  const wasDay = useRef(false);
  useEffect(() => {
    // Back from a day returns focus to the day button that opened it.
    if (!day && wasDay.current && lastDay.current) document.getElementById(lastDay.current)?.focus();
    wasDay.current = Boolean(day);
  }, [day]);
  useSlideIn(".week__body, .week-agenda", anchor);
  const byDate = useMemo(() => jobsByDate(jobs), [jobs]);
  const days = weekDays(anchor);
  const weekJobs = days.flatMap((d) => byDate.get(d) || []);
  const spans = weekJobs.map(jobSpan);
  const axis = axisFor(spans, 7 * 60, 18 * 60);
  const [now] = useState(() => torontoMinutes());
  const goto = (key) => { if (key) { setAnchor(weekStart(key)); setShowDates(false); } };

  if (day) {
    return <DayFocus date={day} list={byDate.get(day) || []} today={today} onBack={() => openDay(null)} onDay={setDay} onOpenJob={onOpenJob} />;
  }
  const px = 58;
  const weekValue = weekJobs.filter(isCommitted).reduce((s, j) => s + Number(j.quoteTotal || 0), 0);
  return (
    <section className="page week" aria-label="Week">
      <h2 className="visually-hidden">Week</h2>
      <div className="board ink">
      <div className="page-head">
        <div className="week__nav">
          <button type="button" className="icon-button" aria-label="Previous week" onClick={() => setAnchor(addDays(anchor, -7))}><Icon name="chevronLeft" /></button>
          <strong className="week__range">{weekLabel(anchor)}</strong>
          <button type="button" className="icon-button" aria-label="Next week" onClick={() => setAnchor(addDays(anchor, 7))}><Icon name="chevronRight" /></button>
          <button type="button" className="phone-toggle week__more-toggle" aria-expanded={showDates} aria-controls="week-dates" aria-label="Other dates" onClick={() => setShowDates((v) => !v)}>
            <Icon name="week" /><Icon name="chevronDown" size={14} />
          </button>
          <div className="week__more phone-fold" id="week-dates" data-open={showDates}>
            <button type="button" className="button button--secondary" onClick={() => { setAnchor(weekStart(today)); setShowDates(false); }} disabled={anchor === weekStart(today)}>This week</button>
            <label className="week__jump">Go to date<input type="date" value="" onChange={(e) => goto(e.target.value)} aria-label="Go to any date" /></label>
          </div>
        </div>
      </div>
      <div className="page-summary">
        <p><strong>{weekJobs.length}</strong> {weekJobs.length === 1 ? "job" : "jobs"} this week</p>
        <p><strong>{weekJobs.filter(isCommitted).length}</strong> booked in</p>
        <p className="page-summary__value"><strong>{formatCurrency(weekValue)}</strong> booked value</p>
      </div>
      </div>
      <Legend />

      <div className="week__grid" style={{ "--hours": axis.span / 60, "--px": `${px}px`, "--days": days.map((d) => { const list = byDate.get(d) || []; return `minmax(0, ${list.length ? 1 + 0.5 * (Math.max(...overlapLanes(list).map((item) => item.lanes)) - 1) : 0.72}fr)`; }).join(" ") }}>
        <div className="week__axis" aria-hidden="true">
          <div className="week__corner" />
          <div className="week__axis-body">{hoursTicks(axis).map((m) => <span key={m} style={{ top: `${((m - axis.start) / 60) * px}px` }}>{clockShort(m)}</span>)}</div>
        </div>
        {days.map((d) => {
          const list = byDate.get(d) || [];
          const stats = dayStats(list);
          const timeline = dayTimeline(list);
          const isToday = d === today;
          return (
            <div key={d} data-day-open={d} className={`week__day${isToday ? " is-today" : ""}${list.length ? "" : " is-empty"}`}>
              <button type="button" className="week__head" id={`week-header-${d}`} onClick={(event) => openDay(d, event.currentTarget.id)} data-day={d}>
                <span className="week__dow">{fmtDay(d, { weekday: "short" })}</span>{" "}
                <span className="week__date">{fmtDay(d, { day: "numeric" })}</span>{" "}
                <span className="week__meta">{list.length ? `${list.length} ${list.length === 1 ? "job" : "jobs"} · ${stats.value + stats.pending > 0 ? formatCurrency(stats.value + stats.pending) : "not quoted"}` : "Open day"}</span>
              </button>
              <div className="week__body" style={{ height: `${(axis.span / 60) * px}px` }}>
                {hoursTicks(axis).map((m) => <i key={m} className="week__line" style={{ top: `${((m - axis.start) / 60) * px}px` }} />)}
                {isToday && now >= axis.start && now <= axis.end ? <i className="week__now" style={{ top: `${((now - axis.start) / 60) * px}px` }} aria-hidden="true" /> : null}
                {timeline.gaps.filter((g) => g.kind === "travel" && g.label === "Drive to next job").map((g, i) => (
                  <span key={`t${i}`} className={`week__travel${g.clash ? " is-clash" : ""}${g.tight ? " is-tight" : ""}`} style={{ top: `${((g.start - axis.start) / 60) * px}px`, "--drive": `${Math.max(((g.end - g.start) / 60) * px, 4)}px` }}>
                    {g.tight ? <Icon name="alert" size={12} /> : null}{g.clash ? "Time conflict" : `${minutesLabel(g.minutes)} drive${g.tight ? ", tight" : ""}`}
                  </span>
                ))}
                {overlapLanes(list).map(({ job, start, end, lane, lanes }) => {
                  const height = Math.max(((end - start) / 60) * px - 3, 34);
                  return (
                    <button type="button" key={job.requestId} data-day-job={job.requestId} id={`week-block-${job.requestId}`} title={`${job.customerName}, ${clockShort(start)} to ${clockShort(end)}`} onClick={(event) => openDay(d, event.currentTarget.id)}
                      data-stage={job.status} className={`wblock wblock--${job.status.toLowerCase()}${isCommitted(job) ? " is-committed" : " is-open"}${height < 84 ? " is-compact" : ""}${lanes > 1 ? " is-narrow" : ""}`}
                      style={{ top: `${((start - axis.start) / 60) * px}px`, height: `${height}px`, left: `calc(${(lane / lanes) * 100}% + 4px)`, width: `calc(${100 / lanes}% - 8px)`, right: "auto" }}>
                      <span className="wblock__time">{clockShort(start)}{lanes > 1 ? null : <> – {clockShort(end)}</>}</span>
                      <span className="wblock__name">{job.customerName}</span>
                      <span className="wblock__service">{job.serviceType}</span>
                      <Commit job={job} />
                      <PaymentLabel job={job} className="wblock__pay" />
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="week-agenda">
        {days.map((d) => {
          const list = byDate.get(d) || [];
          return (
            <section key={d} data-day-open={d} className={`agenda-day${d === today ? " is-today" : ""}`}>
              <button type="button" className="agenda-day__head" id={`week-agenda-${d}`} onClick={(event) => openDay(d, event.currentTarget.id)}>
                <span><strong>{fmtDay(d, { weekday: "long" })}</strong> {fmtDay(d, { month: "short", day: "numeric" })}</span>
                <span>{list.length ? `${list.length} ${list.length === 1 ? "job" : "jobs"}` : "Open"}<Icon name="chevronRight" size={16} /></span>
              </button>
              {list.map((job) => { const { start, end } = jobSpan(job); return (
                <button type="button" key={job.requestId} data-day-job={job.requestId} id={`week-row-${job.requestId}`} onClick={(event) => openDay(d, event.currentTarget.id)} data-stage={job.status} className={`agenda-job ${isCommitted(job) ? "is-committed" : "is-open"} agenda-job--${job.status.toLowerCase()}`}>
                  <span className="agenda-job__time">{clockShort(start)}<br />{clockShort(end)}</span>
                  <span className="agenda-job__main"><strong>{job.customerName}</strong><span>{job.serviceType}</span>{conflicts.has(job.requestId) ? <span className={`conflict-flag conflict-flag--${conflictLevel(conflicts.get(job.requestId))}`}><Icon name="alert" size={14} />{conflictLevel(conflicts.get(job.requestId)) === "hard" ? "Time conflict" : "Overlaps another request"}</span> : null}</span>
                  <Commit job={job} />
                </button>); })}
            </section>
          );
        })}
      </div>
    </section>
  );
}

// One day, in detail: jobs, travel and downtime, and crew, as three timelines on one shared axis.
function DayFocus({ date, list, today, onBack, onDay, onOpenJob }) {
  const timeline = useMemo(() => dayTimeline(list), [list]);
  const crew = useMemo(() => dayCrew(list), [list]);
  const all = [...timeline.jobs, ...timeline.gaps.filter((g) => g.start >= 0)];
  const rawAxis = axisFor(all, 24 * 60, 0);
  const axis = rawAxis.span >= 360 ? rawAxis : axisFor([{ start: rawAxis.start, end: rawAxis.start + 360 }], 24 * 60, 0);
  const [now] = useState(() => torontoMinutes());
  const pos = (m) => `${((m - axis.start) / axis.span) * 100}%`;
  const wid = (a, b) => `${((b - a) / axis.span) * 100}%`;
  const stats = dayStats(list);
  const long = fmtDay(date, { weekday: "long", month: "long", day: "numeric" });
  const committed = list.filter(isCommitted).length;
  const headingRef = useRef(null);
  const [showSummary, setShowSummary] = useState(false); // phones only; wider screens always show the figures
  useEffect(() => { headingRef.current?.focus({ preventScroll: true }); }, [date]);
  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape" && !document.querySelector("dialog[open]") && !event.defaultPrevented) onBack(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onBack]);
  return (
    <section className="page day" data-day-open={date} aria-label={`Schedule for ${long}`}>
      <div className="board ink">
      <div className="page-head">
        <div>
          <button type="button" className="back-link" onClick={onBack}><Icon name="arrowLeft" size={16} /> Week</button>
          <h2 ref={headingRef} tabIndex={-1}>{long}</h2>
          <p>{date === today ? "Today" : date < today ? "Past day" : "Upcoming day"}. Times are Toronto time.</p>
        </div>
        <div className="week__nav">
          <button type="button" className="icon-button" aria-label="Previous day" onClick={() => onDay(addDays(date, -1))}><Icon name="chevronLeft" /></button>
          <button type="button" className="icon-button" aria-label="Next day" onClick={() => onDay(addDays(date, 1))}><Icon name="chevronRight" /></button>
        </div>
      </div>
      <button type="button" className="phone-toggle" aria-expanded={showSummary} aria-controls="day-summary" onClick={() => setShowSummary((v) => !v)}>
        <span>Day summary</span><Icon name="chevronDown" size={16} />
      </button>
      <div className="tiles phone-fold" id="day-summary" data-open={showSummary}>
        <div className="tile"><span>Jobs</span><strong>{list.length}</strong><em>{committed} booked in</em></div>
        <div className="tile"><span>Booked value</span><strong>{formatCurrency(stats.value)}</strong><em>{formatCurrency(stats.pending)} not booked yet</em></div>
        <div className="tile"><span>Driving (demo)</span><strong>{minutesLabel(stats.drive)}</strong><em>including depot legs</em></div>
        <div className="tile"><span>Downtime (demo)</span><strong>{minutesLabel(stats.idle)}</strong><em>between jobs</em></div>
      </div>
      </div>
      <Legend />
      {list.length > 0 && <p className="timeline-hint">Scroll sideways to see later hours.</p>}
      {list.length === 0 ? <PageNote kind="empty">No bookings on this day. Open days can take new work.</PageNote> : (
        <div className="tl" tabIndex={0} role="region" aria-label="Day timeline" style={{ "--ticks": hoursTicks(axis).length - 1 }}>
          <div className="tl__axis" aria-hidden="true">
            {hoursTicks(axis, 60).map((m) => <span key={m} style={{ left: pos(m) }}>{clockShort(m)}</span>)}
          </div>
          <div className="tl__row">
            <h3 className="tl__label">Jobs</h3>
            <div className="tl__track">
              {date === today && now >= axis.start && now <= axis.end ? <i className="tl__now" style={{ left: pos(now) }} aria-hidden="true"><b>Now</b></i> : null}
              {timeline.jobs.map(({ job, start, end }) => (
                <button type="button" key={job.requestId} data-day-job={job.requestId} onClick={() => onOpenJob(job.requestId)} title="Open booking"
                  data-stage={job.status} className={`tblock tblock--job ${isCommitted(job) ? "is-committed" : "is-open"} tblock--${job.status.toLowerCase()}`} style={{ left: pos(start), width: wid(start, end) }}>
                  <span className="tblock__time">{clockShort(start)} – {clockShort(end)}</span>
                  <span className="tblock__name">{job.customerName}</span>
                  <Commit job={job} />
                </button>
              ))}
            </div>
          </div>
          <div className="tl__row">
            <h3 className="tl__label">Travel and downtime <em>demo</em></h3>
            <div className="tl__track">
              {timeline.gaps.map((g, i) => (
                <span key={i} className={`tblock tblock--${g.kind}${g.tight ? " is-tight" : ""}`} style={{ left: pos(g.start), width: wid(g.start, g.end) }} title={`${g.label}: ${minutesLabel(g.minutes)}`}>
                  <span className="tblock__time">{g.kind === "travel" ? "Drive" : "Idle"} {minutesLabel(g.kind === "travel" ? g.minutes : g.minutes)}</span>
                  {g.tight ? <span className="tblock__warn">{g.clash ? "Conflict" : "Tight"}</span> : null}
                </span>
              ))}
            </div>
          </div>
          <div className="tl__row">
            <h3 className="tl__label">Crew <em>demo</em></h3>
            <div className="tl__track">
              {crew.map(({ job, crew: c, start, end, short }) => (
                <span key={job.requestId} className={`tblock tblock--crew${short ? " is-short" : ""}`} style={{ left: pos(start), width: wid(start, end) }} title={`${c.name}: ${c.members}`}>
                  <span className="tblock__time">{c.name}</span>
                  <span className="tblock__name">{c.members}</span>
                  {short ? <span className="tblock__warn">Needs {job.helpersNeeded}</span> : null}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
      {list.length ? (
        <ol className="day-list">
          {list.map((job) => { const { start, end } = jobSpan(job); return (
            <li key={job.requestId}>
              <button type="button" data-stage={job.status} className={`day-row ${isCommitted(job) ? "is-committed" : "is-open"}`} onClick={() => onOpenJob(job.requestId)}>
                <span className="day-row__time">{clockShort(start)} – {clockShort(end)}</span>
                <span className="day-row__main"><strong>{job.customerName}</strong><span>{job.serviceType} · {job.helpersNeeded} helper{job.helpersNeeded > 1 ? "s" : ""}</span><span className="day-row__route">{job.pickupAddress}{job.dropoffAddress ? ` → ${job.dropoffAddress}` : ""}</span></span>
                <StatusPill status={job.status} />
                <PaymentLabel job={job} />
                <span className="day-row__money">{formatCurrency(job.quoteTotal)}</span>
              </button>
            </li>); })}
        </ol>
      ) : null}
    </section>
  );
}
