import { paymentEvidence } from "./paymentStatus.js";

function torontoDate(value) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(value);
}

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

// Today and month figures for the header and lead metrics. Only jobs in the loaded list are counted.
export function calculateTodayMetrics(jobs, today = new Date()) {
  const todayToronto = torontoDate(today);
  const month = todayToronto.slice(0, 7);
  const scheduledToday = jobs.filter((job) => ["CONFIRMED", "DONE"].includes(job.status) && job.preferredDate === todayToronto);
  const depositUnpaid = jobs.filter((job) => ["DEPOSIT_SENT", "CONFIRMED"].includes(job.status) &&
    Number(job.depositAmount) > 0 && !job.depositPaid && !paymentEvidence(job).depositVerified).length;
  const collectToday = scheduledToday.reduce((total, job) =>
    total + (job.balanceCollected || paymentEvidence(job).balanceVerified ? 0 : Number(job.balanceDue || 0)), 0);
  const completedThisMonth = jobs.filter((job) => job.status === "DONE" &&
    (job.completedAt ? torontoDate(new Date(job.completedAt)) : job.preferredDate || "").startsWith(month));
  const monthRevenue = completedThisMonth.reduce((total, job) => total + Number(job.quoteTotal || 0), 0);
  return { jobsToday: scheduledToday.length, depositUnpaid, collectToday, monthRevenue, monthCompleted: completedThisMonth.length };
}
