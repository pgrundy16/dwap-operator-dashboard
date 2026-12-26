import { useEffect, useMemo, useRef, useState } from "react";
import { PageNote, BookingLoadState } from "./PageNote";
import { Icon } from "./icons";
import { AnimatedNumber } from "./AnimatedNumber";
import { formatCurrency } from "../lib/formatters";
import { activity, byService, capacity, margin, receivables, summarise, weeklyRevenue, CAPACITY_HOURS, HST } from "../lib/finance";
import { addDays, dayTimeline, fmtDay, jobsByDate, torontoToday } from "../lib/schedule";

const money = formatCurrency;
const compact = (v) => (v >= 1000 ? `$${(v / 1000).toFixed(v >= 10000 || v % 1000 === 0 ? 0 : 1)}k` : `$${Math.round(v)}`);

function Kpi({ label, value, format = money, note, tone }) {
  return (
    <article className={`kpi${tone ? ` kpi--${tone}` : ""}`}>
      <span className="kpi__label">{label}</span>
      <strong className="kpi__value"><AnimatedNumber value={value} format={format} /></strong>
      <span className="kpi__note">{note}</span>
    </article>
  );
}

function Card({ title, sub, children, flag }) {
  return (
    <section className="fcard">
      <div className="fcard__head"><h3>{title}</h3>{flag ? <span className="demo-flag">{flag}</span> : sub ? <p>{sub}</p> : null}</div>
      {children}
    </section>
  );
}

function WeeklyChart({ data }) {
  // Drawn in real pixels at the width it is shown, so labels stay 12px on a phone instead of shrinking with the picture.
  const ref = useRef(null);
  const [cw, setCw] = useState(720);
  useEffect(() => {
    const el = ref.current; if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([entry]) => setCw(Math.max(200, Math.round(entry.contentRect.width))));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const W = cw; const H = 250; const B = 28; const T = 12;
  const max = Math.max(...data.map((d) => d.collected + d.outstanding + d.tentative), 1000);
  // Round steps, so the scale reads $1k, $2k, $3k rather than quarters of the tallest bar.
  const step = [250, 500, 1000, 2000, 2500, 5000, 10000, 25000, 50000].find((size) => max / size <= 5) || Math.ceil(max / 250000) * 50000;
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const [gutter, setGutter] = useState(56);
  useEffect(() => {
    const labels = ref.current?.querySelectorAll(".chart__scale");
    if (!labels?.length) return;
    const measure = () => setGutter(Math.ceil(Math.max(...Array.from(labels, (label) => label.getComputedTextLength()))) + 12);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    labels.forEach((label) => observer.observe(label));
    return () => observer.disconnect();
  }, [top]);
  const L = Math.min(gutter, W / 2);
  const bw = (W - L) / data.length;
  const y = (v) => T + (H - T - B) * (1 - v / top);
  return (
    <svg ref={ref} className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Revenue by week: collected, still owed, and not booked yet">
      <defs><pattern id="hatchS" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" className="chart__hatch" /></pattern></defs>
      {ticks.map((v) => <g key={v}><line className="chart__grid" x1={L} x2={W} y1={y(v)} y2={y(v)} /><text className="chart__tick chart__scale" x={L - 8} y={y(v) + 4} textAnchor="end">{compact(v)}</text></g>)}
      {data.map((d, i) => {
        const x = L + i * bw + bw * 0.18; const w = bw * 0.64;
        const hC = (d.collected / top) * (H - T - B); const hO = (d.outstanding / top) * (H - T - B); const hT = (d.tentative / top) * (H - T - B);
        const base = H - B;
        return (
          <g key={d.start} className={d.current ? "chart__col is-current" : "chart__col"}>
            <rect className={d.sample ? "chart__bar chart__bar--sample" : "chart__bar chart__bar--collected"} x={x} y={base - hC} width={w} height={hC} />
            {d.sample ? <rect fill="url(#hatchS)" x={x} y={base - hC} width={w} height={hC} /> : null}
            <rect className="chart__bar chart__bar--owed" x={x} y={base - hC - hO} width={w} height={hO} />
            <rect className="chart__bar chart__bar--tentative" x={x} y={base - hC - hO - hT} width={w} height={hT} />
            {(data.length - 1 - i) % Math.max(1, Math.ceil(54 / bw)) === 0 ? <text className="chart__tick" x={i === data.length - 1 ? W - 2 : x + w / 2} y={H - 8} textAnchor={i === data.length - 1 ? "end" : "middle"}>{d.label}</text> : null}
          </g>
        );
      })}
    </svg>
  );
}

function HBars({ rows, format = money, tone }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="hbars">
      {rows.map((r) => (
        <li key={r.name}><span className="hbars__name">{r.name}</span><span className="hbars__track"><i className={`hbars__fill${r.tone || tone ? ` hbars__fill--${r.tone || tone}` : ""}`} style={{ width: `${Math.max((r.value / max) * 100, r.value ? 3 : 0)}%` }} /></span><span className="hbars__value">{format(r.value)}{r.note ? <em>{r.note}</em> : null}</span></li>
      ))}
    </ul>
  );
}

function Capacity({ rows, today }) {
  return (
    <div className="cap" role="img" aria-label="Crew hours booked against demo capacity for the next two weeks">
      {rows.map((r) => (
        <div key={r.date} className={`cap__day${r.date === today ? " is-today" : ""}${[0, 6].includes(new Date(`${r.date}T12:00:00Z`).getUTCDay()) ? " is-weekend" : ""}`}>
          <span className="cap__bar" title={`${r.hours} of ${CAPACITY_HOURS} crew hours`}><i className="cap__fill cap__fill--open" style={{ height: `${Math.min(r.hours / CAPACITY_HOURS, 1) * 100}%` }} /><i className="cap__fill" style={{ height: `${Math.min(r.committed / CAPACITY_HOURS, 1) * 100}%` }} /></span>
          <span className="cap__label">{fmtDay(r.date, { weekday: "narrow" })}<b>{fmtDay(r.date, { day: "numeric" })}</b></span>
        </div>
      ))}
    </div>
  );
}

export function FinancesPage(props) {
  if (props.isLoading || props.dataError) return <BookingLoadState {...props} />;
  return <FinancesPageContent {...props} />;
}

function FinancesPageContent({ jobs, onOpenJob, isDemo }) {
  const today = torontoToday();
  const s = useMemo(() => summarise(jobs), [jobs]);
  const weekly = useMemo(() => weeklyRevenue(jobs, isDemo), [jobs, isDemo]);
  const ar = useMemo(() => receivables(jobs, today), [jobs, today]);
  const svc = useMemo(() => byService(jobs), [jobs]);
  const feed = useMemo(() => activity(jobs), [jobs]);
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => addDays(today, i)), [today]);
  const cap = useMemo(() => capacity(jobs, days), [jobs, days]);
  const km = useMemo(() => { let total = 0; const by = jobsByDate(jobs); days.forEach((d) => { const l = by.get(d); if (l) total += dayTimeline(l).driveTotal * 0.55; }); return total; }, [jobs, days]);
  const mg = useMemo(() => margin(jobs, km), [jobs, km]);
  const forward = weekly.filter((w) => w.start >= weekly.find((x) => x.current).start);
  const share = (value) => `${Math.round((Math.max(value, 0) / Math.max(s.collected + s.outstanding, 1)) * 100)}%`;
  const funnelMax = Math.max(...s.funnel.map((f) => f[1]), 1);
  const todayLabel = fmtDay(today, { weekday: "long", month: "long", day: "numeric" });
  return (
    <section className="page fin" aria-label="Finances">
      <h2 className="visually-hidden">Finances</h2>
      <div className="board ink">
      <p className="page-caption">As of {todayLabel}, in CAD.</p>
      <div className="kpis">
        <Kpi label="Booked value" value={s.bookedValue} note="Confirmed and done" />
        <Kpi label="Collected" value={s.collected} note="Confirmed and done only. Cancellations excluded." tone="green" />
        <Kpi label="Owed" value={s.outstanding} note="Unpaid, on booked work" tone={s.outstanding ? "blue" : undefined} />
      </div>
      {/* The three figures as one picture: what is booked splits into what is in and what is still owed. */}
      {s.bookedValue > 0 ? <div className="split" aria-hidden="true"><i className="split__in" style={{ flexGrow: Math.max(s.collected, 0) }}><b>{share(s.collected)} collected</b></i><i className="split__owed" style={{ flexGrow: Math.max(s.outstanding, 0) }}><b>{share(s.outstanding)} owed</b></i></div> : null}
      <details className="finance-extra">
        <summary>Quotes and pipeline</summary>
        <div className="kpis">
        <Kpi label="Deposits pending" value={s.depositsPending} note="Quotes waiting on a deposit" tone="blue" />
        <Kpi label="Open pipeline" value={s.pipelineValue} note="New and quoted, not yet booked" />
        <Kpi label="Average job" value={s.avgJob} note="Across quoted jobs" />
        </div>
      </details>
      </div>

      <div className="fgrid">
        <div className="fgrid__main">
        <Card title="Revenue by week" flag={isDemo ? "Hatched bars are samples" : undefined}>
          <WeeklyChart data={weekly} />
          <details className="finance-extra">
            <summary>Weekly amounts in CAD</summary>
            <div className="weekly-values" tabIndex={0} role="region" aria-label="Weekly revenue table">
              <table>
                <caption>Amounts by scheduled week</caption>
                <thead><tr><th scope="col">Week of</th><th scope="col">Collected</th><th scope="col">Owed</th><th scope="col">Not booked yet</th></tr></thead>
                <tbody>{weekly.map((week) => (
                  <tr key={week.start}>
                    <th scope="row">{week.start}{week.sample ? " (sample)" : ""}</th>
                    <td>{money(week.collected)}</td><td>{money(week.outstanding)}</td><td>{money(week.tentative)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </details>
          <ul className="legend legend--chart">
            <li><i className="legend__swatch legend__swatch--collected" />Collected</li>
            <li><i className="legend__swatch legend__swatch--owed" />Owed</li>
            <li><i className="legend__swatch legend__swatch--tentative" />Not booked yet</li>
            {isDemo ? <li><i className="legend__swatch legend__swatch--sample" />Sample history</li> : null}
          </ul>
        </Card>
        <Card title="What customers still owe" sub="Booked work, by age">
          <div className="aging">
            {ar.buckets.map((b) => <div key={b.label} className={`aging__bucket${b.value ? "" : " is-zero"}`}><span>{b.label}</span><strong>{money(b.value)}</strong><em>{b.count} {b.count === 1 ? "job" : "jobs"}</em></div>)}
          </div>
          {ar.rows.length ? (
            <ul className="ledger-lite">
              {ar.rows.map(({ job, owed, age }) => (
                <li key={job.requestId}><button type="button" onClick={() => onOpenJob(job.requestId)}><span className="ledger-lite__name"><strong>{job.customerName}</strong><span>{job.serviceType} · {fmtDay(job.preferredDate, { month: "short", day: "numeric" })}</span></span><span className={`ledger-lite__age${age > 7 ? " is-late" : ""}`}>{age > 0 ? `${age} day${age === 1 ? "" : "s"} past` : age === 0 ? "Today" : `In ${-age} day${age === -1 ? "" : "s"}`}</span><span className="ledger-lite__money">{formatCurrency(owed)}</span></button></li>
              ))}
            </ul>
          ) : <PageNote kind="empty">Nothing owed on booked work.</PageNote>}
        </Card>
        <Card title="Payment activity" sub="By customer. Payment dates are unavailable.">
          {feed.length ? (
            <ul className="activity">
              {feed.map((a) => (
                <li key={a.id}><button type="button" onClick={() => onOpenJob(a.job.requestId)}>
                  <span className={`src src--${a.source}`}><Icon name={a.source === "square" ? "check" : "edit"} size={14} />{a.source === "square" ? "Square verified" : "Operator marked"}</span>
                  <span className="activity__main"><strong>{a.job.customerName}</strong><span>{a.kind}{a.excluded ? " · Cancelled, excluded from Collected" : ""}</span></span>
                  <span className="activity__amt">{formatCurrency(a.amount)}</span>
                </button></li>
              ))}
            </ul>
          ) : <PageNote kind="empty">No payments recorded yet.</PageNote>}
        </Card>
        </div>
        <div className="fgrid__side">
        <Card title="Where the money is" sub="Quoted value by stage">
          <ul className="stagebars">
            {[["NEW", "New request"], ["DEPOSIT_SENT", "Quote recorded"], ["CONFIRMED", "Confirmed"], ["DONE", "Done"]].map(([k, name]) => (
              <li key={k} className={`stagebars__row stagebars__row--${k.toLowerCase()}`} data-stage={k}><i aria-hidden="true" /><span>{name}</span><strong>{s.stages[k].value || !s.stages[k].count ? money(s.stages[k].value) : "Not quoted"}</strong><em>{s.stages[k].count} {s.stages[k].count === 1 ? "job" : "jobs"}</em></li>
            ))}
          </ul>
          <p className="fcard__foot">{s.lost} lost, {s.cancelled} cancelled, not counted</p>
        </Card>
        <Card title="Request to completed" sub="How requests progress to completion">
          <ol className="funnel">
            {s.funnel.map(([name, count], i) => (
              <li key={name} data-stage={["NEW", "DEPOSIT_SENT", "CONFIRMED", "DONE"][i]}><span>{name}</span><i style={{ width: `${(count / funnelMax) * 100}%` }} /><strong>{count}</strong>{i ? <em>{s.funnel[i - 1][1] ? Math.round((count / s.funnel[i - 1][1]) * 100) : 0}%</em> : null}</li>
            ))}
          </ol>
        </Card>
        <Card title="Cash still to come" sub="Balances on booked jobs, by week">
          <HBars rows={forward.map((w) => ({ name: `Week of ${w.label}`, value: w.outstanding, tone: "blue" }))} />
          <p className="fcard__foot">Collect on the day or invoice through Square.</p>
        </Card>
        <Card title="Revenue by service" sub="Quoted value">
          <HBars rows={svc} />
        </Card>
        </div>
        {isDemo ? <details className="finance-samples"><summary>Sample estimates <span>Crew load, payout, HST and margin, worked out from demo rates</span></summary><div className="fgrid__samples">
        <Card title="Crew load, next 14 days" flag="Demo capacity">
          <Capacity rows={cap} today={today} />
          <p className="fcard__foot">Crew-hours booked against three sample crews of eight hours. Green is confirmed work, grey may still change.</p>
        </Card>
        <Card title="Square payout" flag="Sample">
          <p className="bigfig">{money(Math.round(s.collected * 0.971))}</p>
          <p className="fcard__foot">Illustration only. Assumes a 2.9% fee on all collections. No payout is scheduled here.</p>
        </Card>
        <Card title="HST to set aside" flag={`Sample · ${Math.round(HST * 100)}%`}>
          <p className="bigfig">{money(Math.round(s.hst))}</p>
          <p className="fcard__foot">Estimate only. Confirm your filing rules and whether quotes include tax.</p>
        </Card>
        <Card title="Estimated margin" flag="Demo rates">
          <p className="bigfig">{Math.round(mg.pct * 100)}%</p>
          <dl className="fcard__dl"><div><dt>Booked</dt><dd>{money(mg.revenue)}</dd></div><div><dt>Crew labour</dt><dd>−{money(Math.round(mg.labour))}</dd></div><div><dt>Fuel</dt><dd>−{money(Math.round(mg.fuel))}</dd></div><div className="is-total"><dt>Left over</dt><dd>{money(Math.round(mg.revenue) - Math.round(mg.labour) - Math.round(mg.fuel))}</dd></div></dl>
        </Card>
        </div></details> : null}
      </div>
    </section>
  );
}
