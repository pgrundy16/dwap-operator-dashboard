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
  assert.doesNotMatch(deep, /Record 120</);
});
