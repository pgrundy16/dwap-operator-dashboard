// Money readings for the Finances page. Display-only: nothing here writes a record. "Verified" means Square evidence
// matches the saved amounts; everything else collected is an operator attestation and is labelled that way.
import { paymentEvidence } from "./paymentStatus.js";
import { addDays, fmtDay, isOpen, torontoToday, weekStart } from "./schedule.js";

const n = (v) => Number(v || 0);
export const HST = 0.13;
export const CREW_RATE = 28; // demo hourly labour rate per helper
export const FUEL_PER_KM = 0.42; // demo

export function collected(job) {
  if (!["CONFIRMED", "DONE"].includes(job.status)) return { deposit: 0, balance: 0, total: 0, source: "none" };
  const ev = paymentEvidence(job);
  const deposit = ev.depositVerified || job.depositPaid ? n(job.depositAmount) : 0;
  const balance = ev.balanceVerified || job.balanceCollected ? n(job.balanceDue) : 0;
  const mixed = deposit > 0 && balance > 0 && ev.depositVerified !== ev.balanceVerified;
  const source = mixed ? "mixed" : (deposit && ev.depositVerified) || (balance && ev.balanceVerified) ? "square" : deposit || balance ? "operator" : "none";
  return { deposit, balance, total: deposit + balance, source };
}

export function summarise(jobs) {
  const live = jobs.filter(isOpen);
  const booked = live.filter((j) => ["CONFIRMED", "DONE"].includes(j.status));
  const open = live.filter((j) => ["NEW", "DEPOSIT_SENT"].includes(j.status));
  const bookedValue = booked.reduce((s, j) => s + n(j.quoteTotal), 0);
  const got = booked.reduce((s, j) => s + collected(j).total, 0);
  const quoted = live.filter((j) => j.quoteTotal !== null && j.quoteTotal !== undefined);
  const stage = (statuses) => { const list = live.filter((j) => statuses.includes(j.status)); return { count: list.length, value: list.reduce((s, j) => s + n(j.quoteTotal), 0) }; };
  const requests = jobs.length;
  const quotedCount = jobs.filter((j) => j.quoteTotal !== null && j.quoteTotal !== undefined).length;
  const depositCount = jobs.filter((j) => ["CONFIRMED", "DONE"].includes(j.status) || (j.status === "CANCELLED" && j.depositPaid)).length;
  const doneCount = jobs.filter((j) => j.status === "DONE").length;
  return {
    bookedValue, collected: got, outstanding: Math.max(bookedValue - got, 0),
    depositsPending: open.filter((j) => j.status === "DEPOSIT_SENT").reduce((s, j) => s + n(j.depositAmount), 0),
    pipelineValue: open.reduce((s, j) => s + n(j.quoteTotal), 0),
    avgJob: quoted.length ? quoted.reduce((s, j) => s + n(j.quoteTotal), 0) / quoted.length : 0,
    hst: bookedValue * HST,
    stages: { NEW: stage(["NEW"]), DEPOSIT_SENT: stage(["DEPOSIT_SENT"]), CONFIRMED: stage(["CONFIRMED"]), DONE: stage(["DONE"]) },
    funnel: [["Requests", requests], ["Quoted", quotedCount], ["Deposit in", depositCount], ["Completed", doneCount]],
    lost: jobs.filter((j) => j.status === "LOST").length, cancelled: jobs.filter((j) => j.status === "CANCELLED").length,
  };
}

export function byService(jobs) {
  const map = new Map();
  jobs.filter((j) => isOpen(j) && j.quoteTotal != null).forEach((j) => map.set(j.serviceType, (map.get(j.serviceType) || 0) + n(j.quoteTotal)));
  return [...map].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

// Balances still owed on booked work, in age buckets measured from the job date.
export function receivables(jobs, today = torontoToday()) {
  const rows = jobs.filter((j) => ["CONFIRMED", "DONE"].includes(j.status)).map((j) => ({ job: j, owed: Math.max(n(j.quoteTotal) - collected(j).total, 0) })).filter((r) => r.owed > 0);
  const days = (j) => Math.round((new Date(`${today}T12:00:00Z`) - new Date(`${j.preferredDate}T12:00:00Z`)) / 86400000);
  const buckets = [["Not yet due", (d) => d <= 0], ["1 to 7 days", (d) => d >= 1 && d <= 7], ["8 to 30 days", (d) => d > 7 && d <= 30], ["Over 30 days", (d) => d > 30]]
    .map(([label, test]) => { const list = rows.filter((r) => test(days(r.job))); return { label, count: list.length, value: list.reduce((s, r) => s + r.owed, 0) }; });
  return { rows: rows.map((r) => ({ ...r, age: days(r.job) })).sort((a, b) => b.age - a.age), buckets };
}

// Periods are read by each job's scheduled date, the one date every booking has; payment dates are not recorded.
const pad = (v) => String(v).padStart(2, "0");
export function monthRange(month) {
  const [year, m] = month.split("-").map(Number);
  return { kind: "month", from: `${month}-01`, to: `${month}-${pad(new Date(Date.UTC(year, m, 0)).getUTCDate())}` };
}
export function shiftMonth(month, by) {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 1 + by, 1)).toISOString().slice(0, 7);
}
export const lastMonth = (today = torontoToday()) => monthRange(shiftMonth(today.slice(0, 7), -1));
export const inRange = (jobs, range) => (range.kind === "all" ? jobs : jobs.filter((j) => j.preferredDate >= range.from && j.preferredDate <= range.to));

export function rangeLabel(range) {
  if (range.kind === "all") return "All time";
  if (range.kind === "month") return fmtDay(range.from, { month: "long", year: "numeric" });
  const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4);
  return `${fmtDay(range.from, { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) })} to ${fmtDay(range.to, { month: "short", day: "numeric", year: "numeric" })}`;
}

// Revenue bars for a period: by week up to about six months, by month beyond that.
export function revenueBuckets(jobs, range, today = torontoToday()) {
  const list = inRange(jobs, range);
  const dated = list.map((j) => j.preferredDate).filter(Boolean).sort();
  const from = range.kind === "all" ? dated[0] : range.from;
  const to = range.kind === "all" ? dated.at(-1) : range.to;
  if (!from || !to) return { unit: "week", buckets: [] };
  const unit = (Date.parse(to) - Date.parse(from)) / 86400000 > 186 ? "month" : "week";
  const buckets = [];
  let start = unit === "week" ? weekStart(from) : `${from.slice(0, 7)}-01`;
  while (start <= to) {
    const next = unit === "week" ? addDays(start, 7) : `${shiftMonth(start.slice(0, 7), 1)}-01`;
    const inside = list.filter((j) => isOpen(j) && j.preferredDate >= start && j.preferredDate < next);
    const booked = inside.filter((j) => ["CONFIRMED", "DONE"].includes(j.status));
    const got = booked.reduce((s, j) => s + collected(j).total, 0);
    const value = booked.reduce((s, j) => s + n(j.quoteTotal), 0);
    const tentative = inside.filter((j) => ["NEW", "DEPOSIT_SENT"].includes(j.status)).reduce((s, j) => s + n(j.quoteTotal), 0);
    const label = fmtDay(start, unit === "week" ? { month: "short", day: "numeric" } : { month: "short", year: "2-digit" });
    buckets.push({ start, label, collected: got, outstanding: Math.max(value - got, 0), tentative, current: today >= start && today < next });
    start = next;
  }
  return { unit, buckets };
}

// Balances on booked work for this week and the two after it, whatever period is on screen.
export function cashAhead(jobs, today = torontoToday()) {
  const range = { kind: "custom", from: weekStart(today), to: addDays(weekStart(today), 20) };
  return revenueBuckets(jobs, range, today).buckets;
}

// Demo crew capacity: three crews working eight hours.
export const CAPACITY_HOURS = 24;
export function capacity(jobs, days) {
  return days.map((d) => {
    const list = jobs.filter((j) => isOpen(j) && j.preferredDate === d);
    const hours = list.reduce((s, j) => s + (n(j.estimatedTimeHours) || 2) * Math.max(1, n(j.helpersNeeded)), 0);
    return { date: d, hours, committed: list.filter((j) => ["CONFIRMED", "DONE"].includes(j.status)).reduce((s, j) => s + (n(j.estimatedTimeHours) || 2) * Math.max(1, n(j.helpersNeeded)), 0) };
  });
}

// Payment activity: Square-verified and operator-marked entries stay visibly different.
export function activity(jobs) {
  const out = [];
  jobs.forEach((j) => {
    const ev = paymentEvidence(j);
    // Booking dates do not establish payment dates. Keep the evidence source per amount.
    if (["CONFIRMED", "DONE", "CANCELLED"].includes(j.status) && (ev.depositVerified || j.depositPaid)) out.push({ id: `${j.requestId}:d`, job: j, kind: "Deposit", amount: n(j.depositAmount), source: ev.depositVerified ? "square" : "operator", excluded: j.status === "CANCELLED" });
    if (["CONFIRMED", "DONE"].includes(j.status) && (ev.balanceVerified || j.balanceCollected)) out.push({ id: `${j.requestId}:b`, job: j, kind: "Balance", amount: n(j.balanceDue), source: ev.balanceVerified ? "square" : "operator", excluded: false });
  });
  return out.sort((a, b) => Number(a.excluded) - Number(b.excluded) || String(a.job.customerName).localeCompare(String(b.job.customerName)));
}

// Demo margin: labour and fuel at sample rates. Clearly an estimate.
export function margin(jobs, driveKmTotal = 0) {
  const done = jobs.filter((j) => ["CONFIRMED", "DONE"].includes(j.status));
  const revenue = done.reduce((s, j) => s + n(j.quoteTotal), 0);
  const labour = done.reduce((s, j) => s + (n(j.actualDurationHours) || n(j.estimatedTimeHours) || 2) * Math.max(1, n(j.helpersNeeded)) * CREW_RATE, 0);
  const fuel = driveKmTotal * FUEL_PER_KM;
  return { revenue, labour, fuel, profit: revenue - labour - fuel, pct: revenue ? (revenue - labour - fuel) / revenue : 0 };
}
