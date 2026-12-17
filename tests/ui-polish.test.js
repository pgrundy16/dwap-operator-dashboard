import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { draftFor, fixtures } from "./helpers/dashboard-fixtures.js";
import { compareQueue, isDepositUnpaid } from "../src/lib/jobMetrics.js";

const load = async (t) => {
  const vite = await createServer({ server: { middlewareMode: true, ws: false } });
  t.after(() => vite.close());
  return vite;
};

test("queue puts what needs the operator first, earliest date first", () => {
  const jobs = [
    { status: "DONE", preferredDate: "2030-03-01" }, { status: "CONFIRMED", preferredDate: "2030-03-05" },
    { status: "NEW", preferredDate: "2030-03-09" }, { status: "DEPOSIT_SENT", preferredDate: "2030-03-02" },
    { status: "NEW", preferredDate: "2030-03-03" }, { status: "LOST", preferredDate: "2030-02-01" },
  ];
  assert.deepEqual(jobs.sort(compareQueue).map((job) => `${job.status}:${job.preferredDate}`),
    ["NEW:2030-03-03", "NEW:2030-03-09", "DEPOSIT_SENT:2030-03-02", "CONFIRMED:2030-03-05", "DONE:2030-03-01", "LOST:2030-02-01"]);
});

test("the deposit tile and its queue filter use one definition", () => {
  assert.equal(isDepositUnpaid({ status: "DEPOSIT_SENT", depositAmount: 100, depositPaid: false }), true);
  assert.equal(isDepositUnpaid({ status: "DEPOSIT_SENT", depositAmount: 100, depositPaid: true }), false);
  assert.equal(isDepositUnpaid({ status: "NEW", depositAmount: 100, depositPaid: false }), false);
});

test("payment timeline says where each claim comes from", async (t) => {
  const vite = await load(t);
  const { PaymentTimeline } = await vite.ssrLoadModule("/src/components/PaymentTimeline.jsx");
  const render = (job) => renderToStaticMarkup(createElement(PaymentTimeline, { job }));
  assert.match(render(fixtures.fresh), /Not quoted/);
  assert.match(render(fixtures.quoted), /Operator recorded/);
  assert.match(render(fixtures.quoted), /Not paid/);
  assert.match(render(fixtures.confirmed), /Operator marked paid/);
  const verified = { ...fixtures.confirmed, depositPaid: false,
    squareBilling: { intent: { quoteCents: 50000, depositCents: 10000 }, depositOutcome: "VERIFIED", balanceOutcome: "UNPAID" } };
  assert.match(render(verified), /Square verified/);
  assert.match(render({ ...verified, squareBilling: { ...verified.squareBilling, depositOutcome: "REFUND_REVIEW" } }), /Needs review/);
});

test("no unfinished destinations are shown, and status wording matches the journey", async (t) => {
  const vite = await load(t);
  const { JobDetail } = await vite.ssrLoadModule("/src/components/JobDetail.jsx");
  const { AppHeader } = await vite.ssrLoadModule("/src/components/AppHeader.jsx");
  const { StatusPill } = await vite.ssrLoadModule("/src/components/StatusPill.jsx");
  const detail = renderToStaticMarkup(createElement(JobDetail, { job: fixtures.quoted, quoteDraft: draftFor(fixtures.quoted) }));
  assert.ok(!/Soon|Coming soon|role="tab"[^>]*>Map/.test(detail));
  const header = renderToStaticMarkup(createElement(AppHeader, { status: "ok", monthName: "March", monthRevenue: 0, monthCompleted: 0, onRefresh() {} }));
  assert.ok(!header.includes("Soon") && !header.includes("Dispatch"));
  assert.match(renderToStaticMarkup(createElement(StatusPill, { status: "DEPOSIT_SENT" })), /Quote recorded/);
  assert.match(detail, /Quote recorded/);
});

test("demo records cover every lifecycle state without live payment links", async (t) => {
  const vite = await load(t);
  const { demoJobs } = await vite.ssrLoadModule("/src/lib/demoJobs.js");
  assert.deepEqual([...new Set(demoJobs.map((job) => job.status))].sort(), ["CANCELLED", "CONFIRMED", "DEPOSIT_SENT", "DONE", "LOST", "NEW"]);
  assert.equal(new Set(demoJobs.map((job) => job.requestId)).size, demoJobs.length);
  for (const job of demoJobs) {
    assert.match(job.requestId, /^demo-request-/);
    assert.match(job.email, /@example\.invalid$/);
    assert.ok(!JSON.stringify(job).includes("pay-invoice"));
  }
});

test("stylesheets keep text at or above 12px", () => {
  for (const file of ["../src/styles.css", "../src/tokens.css", "../src/components/LoginGate.css"]) {
    const css = readFileSync(new URL(file, import.meta.url), "utf8");
    for (const [, size] of css.matchAll(/font-size:\s*([0-9.]+)rem/g)) assert.ok(Number(size) >= 0.8, `${file}: ${size}rem`);
    for (const [, size] of css.matchAll(/--text-[a-z0-9]+:\s*([0-9.]+)rem/g)) assert.ok(Number(size) >= 0.8, `${file}: token ${size}rem`);
    assert.doesNotMatch(css, /font-size:\s*[0-9.]+px/, `${file}: font sizes stay relative to the user's browser setting`);
  }
});
