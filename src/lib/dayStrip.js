// @ts-check
// Today's confirmed and finished jobs laid out on a time axis, in Toronto wall time. Pure layout: no clock, no I/O.
/** @param {string | null | undefined} time */
export const toMinutes = (time) => {
  const match = /^(\d{2}):(\d{2})$/.exec(time || "");
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

/** @param {number} minutes */
export function formatClock(minutes) {
  const hour = Math.floor(minutes / 60) % 24;
  const minute = minutes % 60;
  const suffix = hour < 12 ? "a.m." : "p.m.";
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${suffix}`;
}

/**
 * @template {{requestId: string, preferredTime?: string | null, status: string, estimatedTimeHours?: number | null, actualDurationHours?: number | null}} T
 * @param {T[]} jobs @param {{minHours?: number, maxHours?: number}} [options]
 */
export function layoutDay(jobs, { minHours = 7, maxHours = 19 } = {}) {
  const rows = jobs
    .map((job) => {
      const start = toMinutes(job.preferredTime);
      if (start === null) return null;
      const hours = Number(job.status === "DONE" && (job.actualDurationHours ?? 0) > 0 ? job.actualDurationHours : job.estimatedTimeHours);
      const length = Math.round((Number.isFinite(hours) && hours > 0 ? hours : 2) * 60);
      return { job, start, end: Math.min(start + length, 24 * 60) };
    })
    .filter((row) => row !== null)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const first = rows[0];
  if (!first) return { start: 0, end: 0, ticks: [], items: [], lanes: 0 };

  const axisStart = Math.min(minHours * 60, Math.floor(first.start / 60) * 60);
  const axisEnd = Math.max(maxHours * 60, Math.ceil(Math.max(...rows.map((row) => row.end)) / 60) * 60);
  const span = axisEnd - axisStart;
  /** @type {number[]} */
  const laneEnds = [];
  const items = rows.map(({ job, start, end }) => {
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = end;
    return {
      requestId: job.requestId, job, lane,
      left: ((start - axisStart) / span) * 100,
      width: Math.max(((end - start) / span) * 100, 5),
      startLabel: formatClock(start), endLabel: formatClock(end),
    };
  });
  const ticks = [];
  for (let minute = axisStart; minute <= axisEnd; minute += 120) ticks.push({ label: formatClock(minute).replace(":00", ""), left: ((minute - axisStart) / span) * 100 });
  return { start: axisStart, end: axisEnd, ticks, items, lanes: laneEnds.length };
}

// Minutes since midnight in Toronto for a given instant, so the "now" marker follows the same wall clock as the bookings.
export function torontoMinutes(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  /** @param {"hour" | "minute"} type */
  const get = (type) => Number(parts.find((part) => part.type === type)?.value);
  return get("hour") * 60 + get("minute");
}

// Where the "now" line sits on the strip, as a percentage, or null when the clock is outside the axis.
/** @param {number} minutes @param {{start: number, end: number}} axis */
export function nowPosition(minutes, { start, end }) {
  if (!(end > start) || minutes < start || minutes > end) return null;
  return ((minutes - start) / (end - start)) * 100;
}
