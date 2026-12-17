import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildQuoteDraft, mergeDraft } from "../src/lib/draft.js";
import { fetchJobs, updateBooking } from "../src/lib/api.js";

const job = { quoteTotal: 500, depositAmount: 100, depositLink: "", preferredDate: "2030-01-02", preferredTime: "09:00", estimatedTimeHours: 2, operatorNotes: "", actualDurationHours: null, balanceCollected: false };

test("a refresh keeps what the operator typed when the save did not land", () => {
  const saved = buildQuoteDraft(job);
  const typed = { ...saved, operatorNotes: "call back after 5", quoteTotal: "650" };
  const merged = mergeDraft(saved, buildQuoteDraft(job), typed);
  assert.equal(merged.operatorNotes, "call back after 5");
  assert.equal(merged.quoteTotal, "650");
  assert.equal(merged.balanceDue, 550);
});

test("untouched fields follow the refreshed booking, and a landed save leaves the draft clean", () => {
  const before = buildQuoteDraft(job);
  const after = buildQuoteDraft({ ...job, preferredTime: "10:30", operatorNotes: "saved" });
  const typed = { ...before, operatorNotes: "saved", depositAmount: "100.0" };
  const merged = mergeDraft(before, after, typed);
  assert.equal(merged.preferredTime, "10:30");
  assert.deepEqual(Object.keys(after).filter((key) => String(merged[key]) !== String(after[key])), []);
});

test("a different field edited elsewhere is not overwritten by stale text", () => {
  const before = buildQuoteDraft(job);
  const after = buildQuoteDraft({ ...job, quoteTotal: 700 });
  const merged = mergeDraft(before, after, { ...before, operatorNotes: "mine" });
  assert.equal(merged.quoteTotal, 700);
  assert.equal(merged.operatorNotes, "mine");
});

test("a network failure reads as a connection problem, not a raw browser error", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  for (const call of [() => fetchJobs(), () => updateBooking({ requestId: "x", operatorNotes: "test" })]) {
    await assert.rejects(call(), (error) => {
      assert.match(error.message, /Could not reach the server/);
      assert.doesNotMatch(error.message, /Failed to fetch/);
      assert.equal(error.status, 0);
      return true;
    });
  }
});

test("touch targets, tokens and motion follow the audit", () => {
  const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
  assert.match(css, /@media \(max-width: 860px\), \(pointer: coarse\)[^}]*\.job-filters button[^}]*min-height: (?:44px|var\(--target-touch\))/s);
  assert.doesNotMatch(css, /!important; transition-duration|animation-duration: 1ms/);
  // The workspace is flat; the floating dock is the one deliberate frosted element, so blur may appear only in its rule.
  assert.doesNotMatch(css.replace(/\.dock \{[^}]*\}/, ""), /backdrop-filter/);
  const tokens = readFileSync(new URL("../src/tokens.css", import.meta.url), "utf8");
  assert.match(tokens, /:root\s*\{/);
  assert.deepEqual(css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(/g) || [], [], "colours live in tokens.css, not in styles.css");
});
