import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { demoJobs } from "../src/lib/demoJobs.js";

const vite = await createServer({ server: { middlewareMode: true, ws: false } });
after(() => vite.close());

async function render(name, props) {
  const component = (await vite.ssrLoadModule("/src/components/" + name + ".jsx"))[name];
  return renderToStaticMarkup(createElement(component, { jobs: [], ...props }));
}

for (const page of ["WeekPage", "DispatchPage", "PipelinePage", "FinancesPage"]) {
  test(page + " separates unavailable, stale and empty records", async () => {
    const pending = await render(page, { isLoading: true });
    const failed = await render(page, { dataError: "Connection interrupted." });
    const stale = await render(page, { jobs: demoJobs, dataError: "Incomplete list." });
    assert.match(pending, /role="status".*Loading jobs/);
    assert.match(failed, /role="alert".*Connection interrupted.*Retry/);
    assert.match(stale, /Incomplete list/);
    for (const state of [pending, failed, stale]) {
      assert.doesNotMatch(state, /Nothing owed|No bookings|All caught up|Booked value|>Open<|Alex Example/);
    }
  });
}

test("sample payouts, tax, crew and margin never appear on live Finances", async () => {
  const live = await render("FinancesPage", { isDemo: false });
  const demo = await render("FinancesPage", { isDemo: true, jobs: demoJobs });
  assert.match(live, /Nothing owed on booked work/);
  for (const text of ["Square payout", "HST to set aside", "Estimated margin", "Demo capacity"]) {
    assert.ok(!live.includes(text));
    assert.ok(demo.includes(text));
  }
});

test("the queue pages 1,000 synthetic records and keeps a deep selection reachable", async () => {
  const jobs = Array.from({ length: 1000 }, (_, i) => ({ ...demoJobs[0], requestId: String(i), customerName: "Record " + i }));
  const initial = await render("QueueList", { jobs });
  assert.equal(initial.match(/class="job-card /g)?.length, 40);
  assert.match(initial, /960 remaining/);
  const deep = await render("QueueList", { jobs, selectedRequestId: "90" });
  assert.match(deep, /Record 90</);
  assert.match(deep, /Show previous 40 bookings \(80 earlier\)/);
  const last = await render("QueueList", { jobs, selectedRequestId: "999" });
  assert.equal(last.match(/class="job-card /g)?.length, 40);
  assert.match(last, /Record 999</);
  assert.match(last, /960 earlier/);
  assert.doesNotMatch(last, /remaining/);
  assert.doesNotMatch(deep, /Record 120</);
});

test("each collected amount reconciles to included activity without invented payment dates", async () => {
  const { activity, summarise, collected } = await import("../src/lib/finance.js");
  const rows = activity(demoJobs);
  assert.equal(rows.filter(row => !row.excluded).reduce((sum, row) => sum + row.amount, 0), summarise(demoJobs).collected);
  assert.ok(rows.some(row => row.excluded && row.job.status === "CANCELLED"));
  assert.ok(rows.every(row => !row.when));
  const mixed = { status: "DONE", quoteTotal: 100, depositAmount: 30, balanceDue: 70, balanceCollected: true,
    squareBilling: { intent: { quoteCents: 10000, depositCents: 3000 }, depositOutcome: "VERIFIED" } };
  assert.equal(collected(mixed).source, "mixed");
  // Finances opens on the month in progress, so date every record today to keep the check steady as the calendar moves.
  const { torontoToday } = await import("../src/lib/schedule.js");
  const thisMonth = demoJobs.map((job) => ({ ...job, preferredDate: torontoToday() }));
  const html = await render("FinancesPage", { jobs: thisMonth, isDemo: true });
  assert.match(html, /Cancelled, excluded from Collected/);
  assert.match(html, /Payment dates are unavailable/);
  assert.match(html, /<table>.*<th scope="col">Not booked yet/);
  assert.doesNotMatch(html, /\(sample\)|Sample history/);
  assert.doesNotMatch(html, /Newest first|class="spark/);
});

test("dispatch makes estimated routing explicit and exposes one tab stop plus date input", async () => {
  const html = await render("DispatchPage", { jobs: demoJobs });
  assert.match(html, /Suggested order \(demo\)/);
  assert.doesNotMatch(html, /Best route|shortest drive/);
  assert.equal(html.match(/class="daypick__day" tabindex="0"/gi)?.length, 1);
  assert.match(html, /type="date"/);
});
