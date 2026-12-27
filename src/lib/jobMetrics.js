// @ts-check
/** @typedef {import("../../contracts/domain.js").Job} Job */
import { paymentEvidence } from "./paymentStatus.js";
import { formatClock, toMinutes } from "./dayStrip.js";

/** @param {Date} value */
function torontoDate(value) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(value);
}

/** @param {Job[]} jobs */
export function calculateJobMetrics(jobs, today = new Date()) {
  const todayToronto = torontoDate(today);
  const pending = jobs.filter((job) => job.status === "NEW").length;
  const confirmedToday = jobs.filter((job) => job.status === "CONFIRMED" && job.preferredDate === todayToronto).length;
  const balanceOpen = jobs.reduce((total, job) =>
    total + (["CONFIRMED", "DONE"].includes(job.status) && !job.balanceCollected ? Number(job.balanceDue || 0) : 0), 0);
  const revenueCompleted = jobs.reduce((total, job) =>
    total + (job.status === "DONE" ? Number(job.quoteTotal || 0) : 0), 0);
  const lost = jobs.filter(job => job.status === "LOST").length;
  const cancelled = jobs.filter(job => job.status === "CANCELLED").length;
  return { pending, confirmedToday, balanceOpen, revenueCompleted, lost, cancelled };
}

// Shared definitions, so a tile's number and the queue it filters always agree.
/** @param {Job} job */
export function isScheduledToday(job, today = new Date()) {
  return ["CONFIRMED", "DONE"].includes(job.status) && job.preferredDate === torontoDate(today);
}

/** @param {Job} job */
export function isDepositUnpaid(job) {
  return ["DEPOSIT_SENT", "CONFIRMED"].includes(job.status) &&
    Number(job.depositAmount) > 0 && !job.depositPaid && !paymentEvidence(job).depositVerified;
}

// Work that is finished but not paid for. It stays with the active bookings until the balance is on record.
/** @param {Job} job */
export function owesBalance(job) {
  return job.status === "DONE" && Number(job.balanceDue) > 0 && !job.balanceCollected && !paymentEvidence(job).balanceVerified;
}

// Queue order: what needs the operator first (new, then waiting on deposit, then confirmed), earliest date first.
const QUEUE_RANK = { NEW: 0, DEPOSIT_SENT: 1, CONFIRMED: 2, DONE: 3, LOST: 4, CANCELLED: 5 };
/** @param {Job} a @param {Job} b */
export function compareQueue(a, b) {
  const place = (/** @type {Job} */ job) => (owesBalance(job) ? 2.5 : QUEUE_RANK[job.status] ?? 6);
  const rank = place(a) - place(b);
  if (rank) return rank;
  return `${a.preferredDate || ""} ${a.preferredTime || ""}`.localeCompare(`${b.preferredDate || ""} ${b.preferredTime || ""}`);
}

// Today and month figures for the header and lead metrics. Only jobs in the loaded list are counted.
/** @param {Job[]} jobs */
export function calculateTodayMetrics(jobs, today = new Date()) {
  const todayToronto = torontoDate(today);
  const month = todayToronto.slice(0, 7);
  const scheduledToday = jobs.filter((job) => isScheduledToday(job, today));
  const depositUnpaid = jobs.filter(isDepositUnpaid).length;
  const collectToday = scheduledToday.reduce((total, job) =>
    total + (job.balanceCollected || paymentEvidence(job).balanceVerified ? 0 : Number(job.balanceDue || 0)), 0);
  const completedThisMonth = jobs.filter((job) => job.status === "DONE" &&
    (job.completedAt ? torontoDate(new Date(job.completedAt)) : job.preferredDate || "").startsWith(month));
  const monthRevenue = completedThisMonth.reduce((total, job) => total + Number(job.quoteTotal || 0), 0);
  return { jobsToday: scheduledToday.length, depositUnpaid, collectToday, monthRevenue, monthCompleted: completedThisMonth.length };
}

// Dispatch-board grouping: the queue reads as the work that needs the operator, in the order it needs them.
export const QUEUE_GROUPS = [
  ["needs-quote", "Needs a quote"],
  ["awaiting-deposit", "Awaiting deposit"],
  ["overdue", "Past date, still confirmed"],
  ["today", "Today"],
  ["upcoming", "Upcoming"],
  ["balance-due", "Balance to collect"],
  ["completed", "Completed"],
  ["closed", "Closed"],
];

/** @param {Job} job */
export function queueGroup(job, today = new Date()) {
  switch (job.status) {
    case "NEW": return "needs-quote";
    case "DEPOSIT_SENT": return "awaiting-deposit";
    case "CONFIRMED": {
      const day = torontoDate(today);
      if (job.preferredDate && job.preferredDate < day) return "overdue";
      return job.preferredDate === day ? "today" : "upcoming";
    }
    case "DONE": return owesBalance(job) ? "balance-due" : "completed";
    default: return "closed";
  }
}

// How long a lead has been waiting on the operator, as whole Toronto calendar days. Only open leads age.
/** @param {Job} job */
export function waitingDays(job, today = new Date()) {
  const since = job.status === "NEW" ? job.submittedAt : job.status === "DEPOSIT_SENT" ? (job.depositSentAt || job.submittedAt) : "";
  const start = since ? new Date(since) : null;
  if (!start || Number.isNaN(start.getTime())) return null;
  const days = Math.round((Date.parse(`${torontoDate(today)}T00:00:00Z`) - Date.parse(`${torontoDate(start)}T00:00:00Z`)) / 86400000);
  return Math.max(days, 0);
}

// Schedule conflicts. A booking occupies its start time plus its estimated hours (two hours when no estimate is saved),
// on its own date, in Toronto wall time. Only open bookings take part: closed and finished ones no longer hold a slot.
const HOLDS_A_SLOT = ["NEW", "DEPOSIT_SENT", "CONFIRMED"];

/** @param {Job} job */
export function bookingWindow(job) {
  const start = toMinutes(job.preferredTime);
  if (!job.preferredDate || start === null) return null;
  const hours = Number(job.estimatedTimeHours);
  const length = Math.round((Number.isFinite(hours) && hours > 0 ? hours : 2) * 60);
  return { date: job.preferredDate, start, end: Math.min(start + length, 24 * 60) };
}

// Who overlaps `subject`. "hard" means the other booking is already confirmed, so the slot is taken. "soft" means the
// other one is still only a request, so the operator is choosing between them. `subject` may be an unsaved draft.
/** @param {Job} subject @param {Job[]} jobs */
export function findConflicts(subject, jobs) {
  if (!HOLDS_A_SLOT.includes(subject.status)) return [];
  const mine = bookingWindow(subject);
  if (!mine) return [];
  const found = [];
  for (const other of jobs) {
    if (other.requestId === subject.requestId || !HOLDS_A_SLOT.includes(other.status)) continue;
    const theirs = bookingWindow(other);
    if (!theirs || theirs.date !== mine.date || theirs.start >= mine.end || mine.start >= theirs.end) continue;
    const from = Math.max(mine.start, theirs.start);
    const to = Math.min(mine.end, theirs.end);
    found.push({
      job: other, level: other.status === "CONFIRMED" ? "hard" : "soft",
      from, to, label: `${formatClock(from)} to ${formatClock(to)}`,
    });
  }
  return found.sort((a, b) => (a.level === b.level ? a.from - b.from : a.level === "hard" ? -1 : 1));
}

// requestId -> conflicts, for every booking that has any. One pass per date, so a long queue stays cheap.
/** @param {Job[]} jobs */
export function conflictMap(jobs) {
  /** @type {Map<string, Job[]>} */
  const byDate = new Map();
  for (const job of jobs) {
    if (!HOLDS_A_SLOT.includes(job.status) || !job.preferredDate) continue;
    byDate.set(job.preferredDate, [...(byDate.get(job.preferredDate) || []), job]);
  }
  const map = new Map();
  for (const sameDay of byDate.values()) {
    if (sameDay.length < 2) continue;
    for (const job of sameDay) {
      const found = findConflicts(job, sameDay);
      if (found.length) map.set(job.requestId, found);
    }
  }
  return map;
}

/** @param {{level:string}[] | null} conflicts */
export function conflictLevel(conflicts) {
  return !conflicts?.length ? null : conflicts.some((item) => item.level === "hard") ? "hard" : "soft";
}
