import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { describeMarkup, draftFor, fixtures } from "./helpers/dashboard-fixtures.js";

// Captured from the M6 dashboard before the M6.5.0 redesign. Nothing in it may disappear or change availability.
const before = JSON.parse(readFileSync(new URL("./fixtures/dashboard-inventory.json", import.meta.url), "utf8"));

test("redesigned booking views keep every original field, message and control state", async (t) => {
  const vite = await createServer({ server: { middlewareMode: true, ws: false } });
  t.after(() => vite.close());
  const { JobDetail } = await vite.ssrLoadModule("/src/components/JobDetail.jsx");
  const { JobCard } = await vite.ssrLoadModule("/src/components/JobCard.jsx");
  for (const [name, job] of Object.entries(fixtures)) {
    const detail = describeMarkup(renderToStaticMarkup(createElement(JobDetail, { job, quoteDraft: draftFor(job) })));
    const card = describeMarkup(renderToStaticMarkup(createElement(JobCard, { job, isActive: false, onSelect() {} })));
    const everything = detail.text.join("\n");
    for (const line of before[name].detail.text) assert.ok(everything.includes(line), `${name} detail: ${line}`);
    for (const line of before[name].card) assert.ok(card.text.join("\n").includes(line), `${name} card: ${line}`);
    for (const [label, state] of before[name].detail.buttons) {
      assert.ok(detail.buttons.some(([text, now]) => text.includes(label) && now === state), `${name} button: ${label} ${state}`);
    }
    const remaining = [...detail.controls];
    for (const control of before[name].detail.controls) {
      const index = remaining.indexOf(control);
      assert.notEqual(index, -1, `${name} control: ${control}`);
      remaining.splice(index, 1);
    }
  }
});

test("journey line only claims the steps a booking actually reached", async (t) => {
  const vite = await createServer({ server: { middlewareMode: true, ws: false } });
  t.after(() => vite.close());
  const { JourneyLine } = await vite.ssrLoadModule("/src/components/JourneyLine.jsx");
  const render = (job) => renderToStaticMarkup(createElement(JourneyLine, { job }));
  const tips = (html) => html.match(/role="tooltip"/g)?.length || 0;
  assert.equal(tips(render(fixtures.fresh)), 1);
  assert.equal(tips(render(fixtures.quoted)), 2);
  assert.equal(tips(render(fixtures.confirmed)), 3);
  assert.equal(tips(render(fixtures.done)), 4);
  const lost = render(fixtures.lost);
  assert.equal(tips(lost), 2);
  assert.match(lost, /Closed as lost/);
  assert.doesNotMatch(lost, /aria-current="step"/);
  // A pending closure is not a closure.
  assert.doesNotMatch(render(fixtures.pending), /Cancelled|Closed as/);
});
