import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { describeMarkup, draftFor, fixtures } from "./helpers/dashboard-fixtures.js";

// Captured from the M6 dashboard before the M6.5.0 redesign. Nothing in it may disappear or change availability.
const before = JSON.parse(readFileSync(new URL("./fixtures/dashboard-inventory.json", import.meta.url), "utf8"));

// Deliberate presentation changes approved in the M6.5.0 review (December 2026). Everything else in the
// M6 capture must still appear; each entry below says what replaced it and why.
const renamedLines = {
  "1 Example Street -> 2 Sample Avenue": "1 Example Street \u2192 2 Sample Avenue", // route uses a real arrow glyph
  load: "Load", // service-detail keys are shown as readable labels
  "Deposit Sent": "Quote recorded", // the status only records details; nothing is sent
  Received: "New", Quoted: "Quote recorded", // journey steps share the status wording
  "Live job control": "Booking",
  // The closing panel says the same facts in plain words; the shared sign-in is still named, so nobody is credited by mistake.
  "Keep the booking, payment evidence and event identities for review.": "Close work that will not go ahead. Its history and payment records are kept.",
  "LOST closes an unconfirmed lead. CANCELLED closes a confirmed booking and releases its Jobs calendar time. Neither changes Square payment facts or sends a customer message.": "Lost closes an unconfirmed lead. Cancelled closes a confirmed booking and frees its Jobs calendar time. Neither changes Square payments or messages the customer.",
  "Terminal history": "Closing history",
  // Message history reads in words, and its raw timestamp is now shown as a date and time.
  "· EMAIL · en · PENDING EXTERNAL · 2030-02-04T16:00:00Z": "· Email · English · Waiting for you to record the outcome",
  "recorded Feb 5, 10:00 a.m.. Individual attribution is unavailable with the shared dashboard session. Use a reason correction for mistakes; reopening requires a new reviewed workflow.": "recorded Feb 5, 10:00 a.m. The dashboard sign-in is shared, so it cannot say who did this. You can correct the reason. A closed booking cannot be reopened here.",
  LOST: "Lost", CANCELLED: "Cancelled",
  "LOST · PRICE · Synthetic reason · Feb 5, 10:00 a.m. · authenticated shared session": "Lost · Price · Synthetic reason · Feb 5, 10:00 a.m. · shared sign-in",
  "CANCELLED is pending from Feb 5, 10:00 a.m.. Check calendar and Sheets, then retry with the saved reason. Do not start a different transition.": "Cancelling this booking started Feb 5, 10:00 a.m. and has not finished. Check the calendar and the sheet, then retry with the saved reason.",
};
// Removed with the unfinished Map tab; restore with the tab when routing ships.
// The Activity tab is now a numbered timeline that lists only events that have happened, so the three empty "Pending" date cards are gone.
const retiredLines = ["Deposit Details Recorded", "Confirmed", "Completed", "Map", "Soon", "Coming soon", "Route and drive time", "A", "B", "A monochrome route map with drive time for a chosen departure time will appear here."];
// A message draft with no quote figures is no longer printed with "Not set" placeholders; the panel says the draft is not ready.
const retiredLines2 = ["Hello Alex Example,", "Your quote for Small move is Not set. Requested deposit: Not set. Expected balance: Not set.", "Please reply to confirm if you would like to proceed. Thank you."];
// The Schedule tab printed the saved hours again right under the two fields that hold them. The fields stay.
const retiredHours = /^(Estimated Time|Actual Time|[\d.]+h)$/;
const retiredCardLines = ["Quote Not set", "Balance Not set"]; // cards show amounts only once a quote exists
// Lifecycle buttons that were rendered disabled (the next step is primary in the header) are no longer
// rendered at all. An enabled control may never be removed.
const retiredWhenDisabled = ["Record Quote and Deposit", "Mark Confirmed", "Mark Done"];
const retiredButtonsFor = (captured) => captured.detail.buttons.filter(([, state]) => state === "off").map(([label]) => label);

test("redesigned booking views keep every original field, message and control state", async (t) => {
  const vite = await createServer({ server: { middlewareMode: true, ws: false } });
  t.after(() => vite.close());
  const { JobDetail } = await vite.ssrLoadModule("/src/components/JobDetail.jsx");
  const { JobCard } = await vite.ssrLoadModule("/src/components/JobCard.jsx");
  for (const [name, job] of Object.entries(fixtures)) {
    const detail = describeMarkup(renderToStaticMarkup(createElement(JobDetail, { job, quoteDraft: draftFor(job) })));
    const card = describeMarkup(renderToStaticMarkup(createElement(JobCard, { job, isActive: false, onSelect() {} })));
    const everything = detail.text.join("\n");
    for (const line of before[name].detail.text) {
      if (retiredWhenDisabled.includes(line) && !everything.includes(line) && retiredButtonsFor(before[name]).includes(line)) continue;
      if (retiredLines.includes(line) || retiredLines2.includes(line) || retiredHours.test(line)) continue;
      const expected = renamedLines[line] || line;
      assert.ok(everything.includes(expected), `${name} detail: ${expected}`);
    }
    for (const line of before[name].card) {
      if (job.quoteTotal == null && retiredCardLines.includes(line)) continue;
      assert.ok(card.text.join("\n").includes(renamedLines[line] || line), `${name} card: ${line}`);
    }
    for (const [label, state] of before[name].detail.buttons) {
      if (state === "off" && retiredWhenDisabled.includes(label) && !detail.buttons.some(([text]) => text.includes(label))) continue;
      assert.ok(detail.buttons.some(([text, now]) => text.includes(label) && now === state), `${name} button: ${label} ${state}`);
    }
    const remaining = [...detail.controls];
    const expectedControls = [...before[name].detail.controls];
    // M6.5.4 permits a new balance attestation only after completion.
    const checkbox = expectedControls.indexOf("input:checkbox:on");
    if (job.status !== "DONE" && checkbox >= 0) expectedControls[checkbox] = "input:checkbox:off";
    for (const control of expectedControls) {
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
  // Each reached step has a hover tip; the same facts are in one keyboard-reachable "Step details" disclosure.
  const tips = (html) => html.match(/class="journey__tip"/g)?.length || 0;
  assert.doesNotMatch(render(fixtures.done), /tabindex/i, "journey steps are not tab stops");
  assert.match(render(fixtures.done), /<summary>Step details<\/summary>/);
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
