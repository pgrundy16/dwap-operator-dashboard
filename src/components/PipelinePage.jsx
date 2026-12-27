import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { BookingLoadState } from "./PageNote";
import { StatusPill } from "./StatusPill";
import { Icon } from "./icons";
import { formatCurrency, formatJobTime } from "../lib/formatters";
import { paymentStatus } from "../lib/paymentStatus";
import { useStageGlide, withTransition } from "../lib/motion";
import { matchesSearch } from "../lib/search";
import { waitingDays } from "../lib/jobMetrics";

const LANES = [
  ["NEW", "New request", ["NEW"], "Needs a quote and deposit"],
  ["DEPOSIT_SENT", "Quote recorded", ["DEPOSIT_SENT"], "Waiting on the customer"],
  ["CONFIRMED", "Confirmed", ["CONFIRMED"], "Booked in"],
  ["CLOSED", "Done and closed", ["DONE", "LOST", "CANCELLED"], "Finished or ended"],
];
const CLOSED = ["DONE", "LOST", "CANCELLED"];
const LANE_PAGE = 40; // cards drawn per lane before "Show more": keeps a year of closed jobs from slowing the board

const PipeCard = memo(function PipeCard({ job, isActive, onSelect }) {
  const payment = paymentStatus(job);
  const waiting = waitingDays(job);
  const hasQuote = job.quoteTotal !== null && job.quoteTotal !== undefined;
  return (
    <button type="button" data-id={job.requestId} data-stage={job.status} className={`pipe-card pipe-card--${job.status.toLowerCase()}${isActive ? " pipe-card--active ink" : ""}`} aria-current={isActive || undefined} onClick={() => onSelect(job.requestId)}>
      <span className="pipe-card__top"><span className="pipe-card__name">{job.customerName}</span>{CLOSED.includes(job.status) ? <StatusPill status={job.status} /> : null}</span>
      <span className="pipe-card__service">{job.serviceType}</span>
      <span className="pipe-card__when">{formatJobTime(job.preferredDate, job.preferredTime)}</span>
      <span className="pipe-card__route">{job.pickupAddress}{job.dropoffAddress ? ` → ${job.dropoffAddress}` : ""}</span>
      <span className="pipe-card__foot">
        <span className={`payment payment--${payment.tone}`}>{payment.label}</span>
        {hasQuote ? <span className="pipe-card__money">{formatCurrency(job.quoteTotal)}</span> : null}
      </span>
      {waiting !== null && !CLOSED.includes(job.status) ? <span className={`job-card__age${waiting >= 3 ? " job-card__age--stale" : ""}`}>{waiting === 0 ? "waiting since today" : `waiting ${waiting} day${waiting === 1 ? "" : "s"}`}</span> : null}
    </button>
  );
});

// Pipeline: every booking as a card in its stage. A secondary view of the same jobs; selecting a card opens the full
// booking in a side drawer, so every Operations control is still available.
export function PipelinePage(props) {
  if (props.isLoading || props.dataError) return <BookingLoadState {...props} />;
  return <PipelinePageContent {...props} />;
}

function PipelinePageContent({ jobs, selectedRequestId, onSelect, detail, onOpenJob, open: heldOpen, onOpenChange }) {
  const [search, setSearch] = useState("");
  const [ownOpen, setOwnOpen] = useState(false);
  const open = onOpenChange ? heldOpen : ownOpen;
  const setOpen = onOpenChange || setOwnOpen;
  const [showClosed, setShowClosed] = useState(true);
  const [lane, setLane] = useState("NEW");
  const [more, setMore] = useState({});
  const query = useDeferredValue(search).trim();
  const visible = useMemo(() => jobs.filter((job) => (showClosed || !CLOSED.includes(job.status))
    && matchesSearch(job, query)), [jobs, query, showClosed]);
  const lanes = LANES.map(([key, label, statuses, hint]) => {
    const list = visible.filter((job) => statuses.includes(job.status)).sort((a, b) => `${a.preferredDate} ${a.preferredTime}`.localeCompare(`${b.preferredDate} ${b.preferredTime}`));
    const value = list.filter((j) => j.status !== "LOST" && j.status !== "CANCELLED").reduce((t, j) => t + Number(j.quoteTotal || 0), 0);
    return { key, label, hint, list, value };
  });
  useStageGlide(".board__lanes", visible);
  const total = lanes.reduce((t, l) => t + l.list.length, 0);
  const closeRef = useRef(null);
  const openedFrom = useRef(null);
  const pick = async (id) => { if (await onSelect(id)) { openedFrom.current = id; setOpen(true); } };
  const closeDrawer = () => withTransition(() => setOpen(false));
  const wasOpen = useRef(false);
  useEffect(() => {
    // Opening moves focus into the drawer; closing returns it to the card that opened it.
    if (open && !wasOpen.current) closeRef.current?.focus({ preventScroll: true });
    if (!open && wasOpen.current && openedFrom.current) document.querySelector(`.pipe-card[data-id="${CSS.escape(openedFrom.current)}"]`)?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === "Escape" && !document.querySelector("dialog[open]")) withTransition(() => setOpen(false)); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, setOpen]);
  const sectionRef = useRef(null);
  useEffect(() => {
    // The drawer starts below the header so refresh, account and the demo chip stay reachable.
    if (!open) return undefined;
    const place = () => {
      const header = document.querySelector(".app-header");
      const bottom = header ? Math.max(0, Math.round(header.getBoundingClientRect().bottom)) : 0;
      sectionRef.current?.style.setProperty("--drawer-top", window.matchMedia("(max-width: 45em)").matches ? "0px" : `${bottom}px`);
    };
    place();
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => { window.removeEventListener("scroll", place); window.removeEventListener("resize", place); };
  }, [open]);
  useEffect(() => {
    // Where the drawer covers most of the page, nothing behind it takes focus or a tap.
    if (!open) return undefined;
    const narrow = window.matchMedia("(max-width: 68.6875em)");
    const phone = window.matchMedia("(max-width: 45em)");
    const shell = sectionRef.current?.closest(".app-shell");
    const board = [...(sectionRef.current?.children || [])].filter((el) => !el.classList.contains("pipe-drawer"));
    const around = [...(shell?.querySelectorAll(":scope > .app-header, :scope > .skip-link") || [])];
    const apply = () => {
      board.forEach((el) => { el.inert = narrow.matches; });
      around.forEach((el) => { el.inert = phone.matches; });
    };
    apply();
    narrow.addEventListener("change", apply); phone.addEventListener("change", apply);
    return () => {
      narrow.removeEventListener("change", apply); phone.removeEventListener("change", apply);
      [...board, ...around].forEach((el) => { el.inert = false; });
    };
  }, [open]);
  const job = jobs.find((item) => item.requestId === selectedRequestId);
  return (
    <section ref={sectionRef} className={`page pipe${open && detail ? " pipe--open" : ""}`} aria-label="Pipeline">
      <h2 className="visually-hidden">Pipeline</h2>
      <div className="pipe__bar board ink">
      <p className="page-caption" role="status">{query && !total ? <>No bookings match “{query}”. <button type="button" className="button button--ghost" onClick={() => setSearch("")}>Clear search</button></> : <>{total} {total === 1 ? "booking" : "bookings"} {query ? `matching “${query}”` : "by stage"}.</>}</p>
      <div className="pipe__tools">
        <label className="search"><Icon name="search" size={16} /><span className="visually-hidden">Search the pipeline</span>
          <input type="search" placeholder="Search the pipeline" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <button type="button" className="toggle-chip" onClick={() => setShowClosed((v) => !v)}>{showClosed ? "Hide closed" : "Show closed"}</button>
      </div>
      </div>
      <div className="board__chips" role="group" aria-label="Pipeline stage">
        {lanes.map(({ key, label, list }) => <button type="button" key={key} data-stage={key} aria-pressed={lane === key} onClick={() => setLane(key)}>{label} <span>{list.length}</span></button>)}
      </div>
      <div className="board__lanes">
        {lanes.map(({ key, label, hint, list, value }) => (
          <section key={key} className="lane" data-lane={key} data-stage={key} data-current={lane === key || undefined} aria-label={label}>
            <h3 className="lane__title"><span className="lane__name">{label}</span><span className="lane__count">{list.length}</span></h3>
            <p className="lane__sub"><span>{hint}</span><span className="lane__value">{formatCurrency(value)}</span></p>
            <div className="lane__cards">
              {list.length ? list.slice(0, more[key] || LANE_PAGE).map((item) => <PipeCard key={item.requestId} job={item} isActive={open && item.requestId === selectedRequestId} onSelect={pick} />) : <p className="lane__empty">{query ? "No match here" : key === "CLOSED" ? "Nothing finished yet" : key === "NEW" ? "No new requests. All caught up." : "Nothing waiting here"}</p>}
              {list.length > (more[key] || LANE_PAGE) ? <button type="button" className="toggle-chip lane__more" onClick={() => setMore((m) => ({ ...m, [key]: (m[key] || LANE_PAGE) + LANE_PAGE }))}>Show {Math.min(LANE_PAGE, list.length - (more[key] || LANE_PAGE))} more of {list.length - (more[key] || LANE_PAGE)}</button> : null}
            </div>
          </section>
        ))}
      </div>
      {open && detail && job ? (
        <section className="pipe-drawer" aria-label="Open booking">
          <div className="pipe-drawer__bar">
            <button type="button" ref={closeRef} className="button button--ghost" onClick={closeDrawer}><Icon name="close" size={16} /> Close</button>
            <button type="button" className="button button--ghost" onClick={() => onOpenJob(job.requestId)}>Open in Operations</button>
          </div>
          {detail}
        </section>
      ) : null}
    </section>
  );
}
