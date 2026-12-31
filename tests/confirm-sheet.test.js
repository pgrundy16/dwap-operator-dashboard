import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { describeMarkup, draftFor, fixtures } from "./helpers/dashboard-fixtures.js";

const sourceFiles = (directory) => readdirSync(directory, { withFileTypes: true, recursive: true })
  .filter((entry) => entry.isFile() && /\.jsx?$/.test(entry.name))
  .map((entry) => `${entry.parentPath || entry.path}/${entry.name}`);

test("no screen calls the browser's native confirm except the documented fallback", () => {
  for (const file of sourceFiles(fileURLToPath(new URL("../src", import.meta.url)))) {
    const text = readFileSync(file, "utf8");
    if (file.endsWith("ConfirmSheet.jsx")) continue;
    assert.ok(!/window\.confirm\s*\(/.test(text), `${file} uses window.confirm`);
  }
});

test("confirmation sheet renders closed, and falls back safely without a provider", async (t) => {
  const vite = await createServer({ server: { middlewareMode: true, ws: false } });
  t.after(() => vite.close());
  const { ConfirmProvider, useConfirm } = await vite.ssrLoadModule("/src/components/ConfirmSheet.jsx");
  const html = renderToStaticMarkup(createElement(ConfirmProvider, null, createElement("p", null, "child")));
  assert.match(html, /<dialog[^>]*class="confirm-sheet"/);
  assert.ok(!html.includes("This will"), "closed sheet shows no effects");
  assert.ok(html.includes("child"));
  let asked;
  const Probe = () => { asked = useConfirm(); return null; };
  renderToStaticMarkup(createElement(Probe));
  assert.equal(typeof asked, "function");
  assert.equal(await asked({ title: "x" }), false, "no window, no confirmation");
});

test("lifecycle bar shows one primary next step and a route to lost or cancelled", async (t) => {
  const vite = await createServer({ server: { middlewareMode: true, ws: false } });
  t.after(() => vite.close());
  const { JobDetail } = await vite.ssrLoadModule("/src/components/JobDetail.jsx");
  const labels = (job) => describeMarkup(renderToStaticMarkup(createElement(JobDetail, { job, quoteDraft: draftFor(job) }))).buttons.map(([text]) => text);
  const expected = {
    fresh: { present: ["Record Quote and Deposit", "Mark lead lost"], absent: ["Mark Confirmed", "Mark Done"] },
    quoted: { present: ["Mark Confirmed", "Mark lead lost"], absent: ["Record Quote and Deposit", "Mark Done"] },
    confirmed: { present: ["Mark Done", "Cancel confirmed booking"], absent: ["Record Quote and Deposit", "Mark Confirmed"] },
    done: { present: ["Save booking edits"], absent: ["Mark Done", "Mark Confirmed", "Record Quote and Deposit", "Cancel confirmed booking", "Mark lead lost", "Cancel booking\u2026", "Mark lead lost\u2026"] },
  };
  for (const [name, { present, absent }] of Object.entries(expected)) {
    const found = labels(fixtures[name]);
    for (const label of present) assert.ok(found.some((text) => text.includes(label)), `${name} shows ${label}`);
    for (const label of absent) assert.ok(!found.some((text) => text === label), `${name} hides ${label}`);
  }
  const html = renderToStaticMarkup(createElement(JobDetail, { job: fixtures.fresh, quoteDraft: draftFor(fixtures.fresh) }));
  assert.ok(html.includes("Nothing is sent to the customer"), "next step is explained");
});
