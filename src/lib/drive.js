// A dispatch day as a list of timed steps, so the truck on the map can be asked where it should be at any minute.
// Everything here comes from the same demo estimates as the route list. Nothing is a tracked position.

/** @typedef {{x: number, y: number}} Point */
/** @typedef {{t0: number, t1: number, from: Point, to: Point, stop: string, label: string}} Step */

// Streets run along a grid: across first, then up or down. The same shape the route line is drawn with.
/** @param {Point} a @param {Point} b */
export const gridLength = (a, b) => Math.abs(b.x - a.x) + Math.abs(b.y - a.y);

/**
 * @param {{start: number, end: number, id: string, name: string, pickup: Point, dropoff: Point | null, leg: number, move: number}[]} jobs in driving order
 * @param {Point} depot @param {number} back minutes from the last stop to the depot
 * @returns {Step[]}
 */
export function daySteps(jobs, depot, back) {
  /** @type {Step[]} */
  const steps = [];
  let at = depot; let clock = jobs.length ? jobs[0].start - jobs[0].leg : 0;
  /** @param {number} until @param {Point} to @param {string} stop @param {string} label */
  const push = (until, to, stop, label) => {
    const t1 = Math.max(clock, until);
    if (t1 > clock || at !== to) steps.push({ t0: clock, t1, from: at, to, stop, label });
    clock = t1; at = to;
  };
  for (const job of jobs) {
    push(job.start - job.leg, at, job.id, "Waiting for the next job");
    push(job.start, job.pickup, job.id, `Driving empty to ${job.name}`);
    if (!job.dropoff) { push(job.end, at, job.id, `Working at ${job.name}`); continue; }
    const time = Math.max(0, job.end - clock);
    const move = Math.min(job.move, time * 0.6);
    push(clock + (time - move) * 0.55, at, job.id, `Loading for ${job.name}`);
    push(clock + move, job.dropoff, job.id, `Driving loaded for ${job.name}`);
    push(job.end, at, job.id, `Unloading for ${job.name}`);
  }
  push(clock + back, depot, "home", "Driving back to the depot");
  return steps;
}

/** @param {Step[]} steps @param {number} minute */
export function truckAt(steps, minute) {
  let done = 0;
  for (let i = 0; i < steps.length; i += 1) {
    const { t0, t1, from, to } = steps[i];
    const length = gridLength(from, to);
    if (minute > t1 && i < steps.length - 1) { done += length; continue; }
    const travelled = length * (t1 > t0 ? Math.min(1, Math.max(0, (minute - t0) / (t1 - t0))) : 1);
    const across = Math.abs(to.x - from.x);
    const side = Math.sign(to.x - from.x);
    const x = travelled < across ? from.x + side * travelled : to.x;
    const y = travelled < across ? from.y : from.y + Math.sign(to.y - from.y) * (travelled - across);
    return { x, y, side, step: steps[i], index: i, done: done + travelled };
  }
  return null;
}
