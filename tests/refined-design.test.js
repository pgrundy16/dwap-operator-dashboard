import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { draftFor, fixtures } from "./helpers/dashboard-fixtures.js";
import { compareQueue, owesBalance, queueGroup } from "../src/lib/jobMetrics.js";
import { bookingLines } from "../src/lib/formatters.js";

test("the billing step never says a deposit is in unless it is on record", async (t) => {
  const vite = await createServer({ server: { middlewareMode: true, ws: false } });
  t.after(() => vite.close());
  const { JobDetail } = await vite.ssrLoadModule("/src/components/JobDetail.jsx");
  const base = { ...Object.values(fixtures)[0], quoteTotal: 400, depositAmount: 100, squareBilling: undefined, squareDepositEvidence: undefined, terminalState: undefined };
  const step = (extra) => {
    const job = { ...base, ...extra };
    return renderToStaticMarkup(createElement(JobDetail, { job, quoteDraft: draftFor(job) })).match(/class="billing-next".*?<\/p>/s)[0];
  };
  assert.match(step({ status: "CONFIRMED", depositPaid: false }), /not on record as paid/);
  assert.match(step({ status: "CONFIRMED", depositPaid: true }), /The deposit is on record/);
  assert.match(step({ status: "DEPOSIT_SENT", depositPaid: false, communications: { history: [] } }), /No quote message is on record.*Open Messages/s);
  assert.match(step({ status: "DEPOSIT_SENT", depositPaid: false, communications: { history: [{ kind: "QUOTE_DEPOSIT", status: "SENT" }] } }), /Waiting on the deposit/);
});

test("a confirmation names the customer before the record it changes", () => {
  assert.deepEqual(bookingLines({ customerName: "Sample Person", jobId: "J-1", requestId: "r-1" }), [["Booking", "Sample Person, J-1"], ["Request ID", "r-1"]]);
});

test("the jump palette gives every kind of result its own room", async (t) => {
  const vite = await createServer({ server: { middlewareMode: true, ws: false } });
  t.after(() => vite.close());
  const { CommandPalette } = await vite.ssrLoadModule("/src/components/CommandPalette.jsx");
  const jobs = Array.from({ length: 30 }, (_, n) => ({ ...Object.values(fixtures)[0], requestId: `r-${n}` }));
  const html = renderToStaticMarkup(createElement(CommandPalette, { open: true, jobs, commands: [{ id: "help", label: "Help", run() {} }], onClose() {}, onSelectJob() {}, onTab() {} }));
  for (const label of ["Bookings", "Actions", "Open Activity tab", "Help"]) assert.ok(html.includes(label), label);
});

test("finished work stays active until its balance is on record", () => {
  const done = { status: "DONE", balanceDue: 240, quoteTotal: 340, depositAmount: 100, balanceCollected: false };
  assert.equal(owesBalance(done), true);
  assert.equal(queueGroup(done), "balance-due");
  assert.equal(owesBalance({ ...done, balanceCollected: true }), false);
  assert.equal(owesBalance({ ...done, balanceDue: 0 }), false);
  assert.ok(compareQueue(done, { ...done, balanceCollected: true }) < 0);
});
