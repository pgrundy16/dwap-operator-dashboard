import assert from "node:assert/strict";
import { test } from "node:test";
import { daySteps, truckAt } from "../src/lib/drive.js";

const depot = { x: 0, y: 0 };
const job = (id, start, end, pickup, dropoff) => ({ id, name: id, start, end, pickup, dropoff, leg: 20, move: 30 });

test("the truck leaves the depot, is at each pickup when the job starts, and ends back at the depot", () => {
  const steps = daySteps([job("a", 540, 660, { x: 100, y: 50 }, { x: 200, y: 50 }), job("b", 780, 900, { x: 0, y: 90 }, null)], depot, 15);
  assert.deepEqual([steps[0].t0, steps.at(-1).t1], [520, 915]);
  const at = (minute) => { const { x, y } = truckAt(steps, minute); return [x, y]; };
  assert.deepEqual(at(520), [0, 0]);
  assert.deepEqual(at(540), [100, 50]);
  assert.deepEqual(at(660), [200, 50]);
  assert.deepEqual(at(780), [0, 90]);
  assert.deepEqual(at(915), [0, 0]);
  assert.match(truckAt(steps, 700).step.label, /Waiting/);
  for (let i = 1; i < steps.length; i += 1) assert.equal(steps[i].t0, steps[i - 1].t1, "no gap between steps");
});

test("overlapping jobs never send the clock backwards", () => {
  const steps = daySteps([job("a", 540, 660, { x: 100, y: 50 }, { x: 200, y: 50 }), job("b", 600, 640, { x: 0, y: 90 }, { x: 10, y: 10 })], depot, 15);
  for (const step of steps) assert.ok(step.t1 >= step.t0);
  assert.ok(truckAt(steps, 9999).done > 0);
});
