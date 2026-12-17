// Money readings for the Finances page. Display-only: nothing here writes a record. "Verified" means Square evidence
// matches the saved amounts; everything else collected is an operator attestation and is labelled that way.
import { paymentEvidence } from "./paymentStatus.js";
import { addDays, isOpen, torontoToday, weekStart } from "./schedule.js";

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

// Weekly bars. Weeks with no data use sample history only in demo mode, and say so.
export function weeklyRevenue(jobs, isDemo, today = torontoToday(), back = 5, forward = 2) {
  const start = weekStart(today);
  const sample = [3180, 3620, 2940, 4010, 3470, 3890];
  return Array.from({ length: back + forward + 1 }, (_, i) => {
    const ws = addDays(start, (i - back) * 7); const we = addDays(ws, 6);
    const inWeek = jobs.filter((j) => isOpen(j) && j.preferredDate >= ws && j.preferredDate <= we);
    const booked = inWeek.filter((j) => ["CONFIRMED", "DONE"].includes(j.status));
    const got = booked.reduce((s, j) => s + collected(j).total, 0);
    const value = booked.reduce((s, j) => s + n(j.quoteTotal), 0);
    const tentative = inWeek.filter((j) => ["NEW", "DEPOSIT_SENT"].includes(j.status)).reduce((s, j) => s + n(j.quoteTotal), 0);
    const isSample = isDemo && i < back && value === 0;
    const base = isSample ? sample[i % sample.length] : 0;
    return { start: ws, label: new Date(`${ws}T12:00:00Z`).toLocaleDateString("en-CA", { timeZone: "UTC", month: "short", day: "numeric" }), collected: isSample ? base : got, outstanding: isSample ? 0 : Math.max(value - got, 0), tentative, sample: isSample, current: ws === start };
  });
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
