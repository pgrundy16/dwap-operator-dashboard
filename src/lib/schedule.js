// Scheduling helpers shared by Week, Dispatch and Finances. Pure functions, Toronto wall time, no I/O.
// Travel, crew and map geometry are DEMO ESTIMATES: the app does not hold coordinates or crew availability yet.
import { formatClock, toMinutes } from "./dayStrip.js";
import { isCalledOff } from "./stages.js";

export { formatClock, toMinutes };

const DAY = 86400000;
export const parseDate = (key) => new Date(`${key}T12:00:00Z`);
export const dateKey = (date) => date.toISOString().slice(0, 10);
export const addDays = (key, n) => dateKey(new Date(parseDate(key).getTime() + n * DAY));
export function torontoToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
// Weeks run Monday to Sunday.
export function weekStart(key) {
  const day = (parseDate(key).getUTCDay() + 6) % 7;
  return addDays(key, -day);
}
export const weekDays = (start) => Array.from({ length: 7 }, (_, i) => addDays(start, i));
export const fmtDay = (key, opts) => new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", ...opts }).format(parseDate(key));
export function weekLabel(start) {
  const end = addDays(start, 6);
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return `${fmtDay(start, { month: "short", day: "numeric" })} – ${fmtDay(end, sameMonth ? { day: "numeric" } : { month: "short", day: "numeric" })}, ${end.slice(0, 4)}`;
}

export const COMMITTED = ["CONFIRMED", "DONE"];
export const isCommitted = (job) => COMMITTED.includes(job.status);
export const isOpen = (job) => !isCalledOff(job.status);

export function jobSpan(job) {
  const start = toMinutes(job.preferredTime) ?? 9 * 60;
  const hours = Number(job.status === "DONE" && job.actualDurationHours > 0 ? job.actualDurationHours : job.estimatedTimeHours);
  const length = Math.round((Number.isFinite(hours) && hours > 0 ? hours : 2) * 60);
  return { start, end: Math.min(start + length, 24 * 60) };
}

export function jobsByDate(jobs) {
  const map = new Map();
  for (const job of jobs) {
    if (!isOpen(job) || !job.preferredDate) continue;
    if (!map.has(job.preferredDate)) map.set(job.preferredDate, []);
    map.get(job.preferredDate).push(job);
  }
  for (const list of map.values()) list.sort((a, b) => jobSpan(a).start - jobSpan(b).start);
  return map;
}

// ---- Demo geometry: a stable pseudo-location for any address, on a 1000 x 640 map ----
function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export const DEPOT = { id: "depot", label: "Depot", x: 500, y: 330 };
export function place(address) {
  const key = String(address || "").trim().toLowerCase();
  const h = hash(key);
  return { x: 90 + (h % 820), y: 70 + ((h >>> 11) % 500) };
}
// Street-grid distance, so legs read like driving, not flying.
export const driveMinutes = (a, b) => Math.max(6, Math.round((Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) * 0.038 + 5));
export const driveKm = (a, b) => Math.round(((Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) * 0.017 + 1.2) * 10) / 10;

// Stops for a day: each job contributes a pickup and, when there is one, a dropoff.
export function dayStops(list) {
  const stops = [];
  list.forEach((job) => {
    stops.push({ id: `${job.requestId}:p`, job, kind: "pickup", label: job.pickupAddress, ...place(job.pickupAddress) });
    if (job.dropoffAddress) stops.push({ id: `${job.requestId}:d`, job, kind: "dropoff", label: job.dropoffAddress, ...place(job.dropoffAddress) });
  });
  return stops;
}

// Travel and downtime between jobs, in booked order. The drive from a job's dropoff to the next pickup is travel; what is
// left of the gap is downtime. A drive longer than the gap is flagged as a squeeze.
export function dayTimeline(list) {
  const jobs = list.map((job) => ({ job, ...jobSpan(job), from: place(job.pickupAddress), to: place(job.dropoffAddress || job.pickupAddress) }));
  const gaps = [];
  let driveTotal = 0;
  let idleTotal = 0;
  let prev = { end: null, at: DEPOT };
  const legs = [];
  jobs.forEach((item, index) => {
    const drive = driveMinutes(prev.at, item.from);
    if (index === 0) {
      const leave = item.start - drive;
      gaps.push({ kind: "travel", start: leave, end: item.start, minutes: drive, label: "Depot to first pickup" });
      driveTotal += drive;
    } else {
      const free = item.start - prev.end;
      const travel = Math.min(drive, Math.max(free, 0));
      gaps.push({ kind: "travel", start: prev.end, end: prev.end + travel, minutes: drive, label: "Drive to next job", tight: drive > free, clash: free < 0 });
      if (free > drive) { gaps.push({ kind: "idle", start: prev.end + drive, end: item.start, minutes: free - drive, label: "Downtime" }); idleTotal += free - drive; }
      driveTotal += drive;
    }
    legs.push({ job: item.job, drive });
    // The move itself is also a drive, but it sits inside the job block.
    prev = { end: item.end, at: item.to };
  });
  const last = jobs[jobs.length - 1];
  let returnDrive = 0;
  if (last) {
    returnDrive = driveMinutes(last.to, DEPOT);
    gaps.push({ kind: "travel", start: last.end, end: last.end + returnDrive, minutes: returnDrive, label: "Return to depot" });
    driveTotal += returnDrive;
  }
  return { jobs, gaps, driveTotal, idleTotal, legs, returnDrive };
}

// Demo crews. Real availability does not exist yet; this keeps the timeline honest about being sample data.
export const DEMO_CREWS = [
  { id: "A", name: "Crew A", members: "Sam, Jo", size: 2 },
  { id: "B", name: "Crew B", members: "Lee, Maya, Ray", size: 3 },
  { id: "C", name: "Crew C", members: "Kit", size: 1 },
];
export function dayCrew(list) {
  const free = Object.fromEntries(DEMO_CREWS.map((c) => [c.id, 0]));
  return list.map((job) => {
    const { start, end } = jobSpan(job);
    const need = Math.max(1, Number(job.helpersNeeded) || 1);
    const pick = DEMO_CREWS.filter((c) => free[c.id] <= start).sort((a, b) => Math.abs(a.size - need) - Math.abs(b.size - need))[0] || DEMO_CREWS[0];
    free[pick.id] = end;
    return { job, crew: pick, start, end, short: pick.size < need };
  });
}

export function axisFor(blocks, min = 7 * 60, max = 19 * 60) {
  let lo = min; let hi = max;
  blocks.forEach((b) => { lo = Math.min(lo, Math.floor(b.start / 60) * 60); hi = Math.max(hi, Math.ceil(b.end / 60) * 60); });
  if (hi <= lo) { lo = 8 * 60; hi = 17 * 60; }
  return { start: lo, end: hi, span: hi - lo };
}
export const hoursTicks = ({ start, end }, step = 60) => { const t = []; for (let m = start; m <= end; m += step) t.push(m); return t; };
export const clockShort = (m) => formatClock(m).replace(":00 ", " ").replace(".m.", "m").replace(/\./g, "");
export const minutesLabel = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`);

// Side-by-side lanes for jobs that overlap in time, so none is hidden behind another.
export function overlapLanes(list) {
  const items = list.map((job) => ({ job, ...jobSpan(job), lane: 0, lanes: 1 })).sort((a, b) => a.start - b.start || a.end - b.end);
  let cluster = []; let clusterEnd = -1;
  const flush = () => { const n = Math.max(1, ...cluster.map((c) => c.lane + 1)); cluster.forEach((c) => { c.lanes = n; }); cluster = []; };
  items.forEach((item) => {
    if (cluster.length && item.start >= clusterEnd) { flush(); clusterEnd = -1; }
    const used = new Set(cluster.filter((c) => c.end > item.start).map((c) => c.lane));
    let lane = 0; while (used.has(lane)) lane += 1;
    item.lane = lane; cluster.push(item); clusterEnd = Math.max(clusterEnd, item.end);
  });
  flush();
  return items;
}
