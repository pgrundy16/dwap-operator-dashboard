import { command } from "../contracts/scalars.js";
import test from "node:test";
import assert from "node:assert/strict";
import { harness } from "./helpers/square-harness.js";

test("Script accepts all v0 action shapes and rejects forged attribution", () => {
  const { context } = harness();
  for (const body of [
    { action: "confirmBooking" }, { action: "completeJob", actualDurationHours: 1 },
    { action: "updateBooking", operatorNotes: "" },
    { action: "sendDeposit", quoteTotal: 0.3, depositAmount: 0.1, balanceDue: 0.2 },
    { action: "createBilling" }, { action: "linkBilling", invoiceId: "inv:a" },
    { action: "reconcileBilling" }, { action: "verifyDeposit", paymentId: "p" },
    { action: "communication", operation: "approve", kind: "CONFIRMATION", language: "fr", channel: "EMAIL", policyConfirmed: true },
    { action: "communication", operation: "resolve", messageId: "m", deliveryStatus: "FAILED" },
    ...["markLost", "cancelBooking", "correctTerminalReason"].map(action => ({ action, reasonCode: "OTHER", reasonNote: "Synthetic" })),
  ]) {
    const valid = { requestId: "REQ-1", ...body };
    assert(command(valid));
    assert(context.DashboardContracts.command(valid));
    context.validateDashboardPayload_(body.action, valid);
    assert.throws(() => context.validateDashboardPayload_(body.action, { ...valid, actor: "operator" }));
  }
});

test("completion requires positive explicit hours before locking", () => {
  const { context } = harness();
  for (const hours of [0, undefined]) {
    assert.throws(() => context.validateDashboardPayload_("completeJob", { requestId: "REQ-1", actualDurationHours: hours }), /duration/);
  }
});

test("malformed histories cannot become an empty ledger during the next edit", () => {
  for (const field of ["communications", "terminalState", "squareBilling", "squareDepositEvidence"]) {
    const { sheets, request, state } = harness();
    const [headers, row] = sheets.Jobs.cells;
    if (!headers.includes(field)) headers.push(field);
    row[headers.indexOf(field)] = "{";
    const snapshot = structuredClone(sheets.Jobs.cells);
    const result = request({ action: "updateBooking", operatorNotes: "changed", paymentId: undefined });
    assert.equal(result.ok, false, field);
    assert.deepEqual(sheets.Jobs.cells, snapshot);
    assert.equal(state.calls.length, 0);
  }
});

test("Script rejects empty patches, invalid hours, controls and excessive UTF-8 bytes before locking", () => {
  const { request, state } = harness();
  for (const patch of [{}, { operatorNotes: "x\u0001" }, { estimatedTimeHours: 1e-20 }, { operatorNotes: "😀".repeat(4900) }]) {
    assert.equal(request({ action: "updateBooking", paymentId: undefined, ...patch }).ok, false);
    assert.equal(state.acquired, 0);
  }
});

test("an unfinished job cannot be marked collected", () => {
  const { request, sheets } = harness();
  const snapshot = structuredClone(sheets.Jobs.cells);
  const result = request({ action: "updateBooking", paymentId: undefined, balanceCollected: true });
  assert.equal(result.ok, false);
  assert.deepEqual(sheets.Jobs.cells, snapshot);
});

test("a corrupt overlay suppresses its intake without suppressing an unrelated booking", () => {
  const { request, sheets } = harness();
  const [headers, row] = sheets.Sheet1.cells;
  const second = [...row];
  second[headers.indexOf("requestId")] = "REQ-2";
  second[headers.indexOf("jobId")] = "JOB-2";
  sheets.Sheet1.cells.push(second);
  sheets.Jobs.cells[1][sheets.Jobs.cells[0].indexOf("communications")] = '{"history":[null]}';
  const result = request({ action: "listJobs", requestId: undefined, paymentId: undefined });
  assert.deepEqual(result.jobs?.map(job => job.requestId), ["REQ-2"]);
  assert.equal(result.identityIssueCount, 1);
});

test("Script redirects never forward credentials and malformed responses fail closed", async t => {
  const { dispatchScript } = await import("../server/appsScript.js");
  const url = "https://script.google.com/macros/s/synthetic/exec";
  const live = globalThis.fetch;
  t.after(() => { globalThis.fetch = live; });
  for (const target of ["https://foreign.invalid/macros/echo", "https://script.googleusercontent.com/macros/echo?test=1"]) {
    const calls = [];
    globalThis.fetch = async (dest, init) => {
      calls.push(init);
      return calls.length === 1 ? Response.redirect(target, 302) : Response.json({ ok: true });
    };
    if (target.includes("foreign")) {
      await assert.rejects(dispatchScript(url, "{}"));
      assert.equal(calls.length, 1);
    } else {
      assert.deepEqual(await dispatchScript(url, "{}"), { ok: true });
      assert.equal(calls[1].method, "GET");
      assert.equal(calls[1].body, undefined);
    }
  }
  for (const reply of ["", "{", " ".repeat(4194305) + "{}"]) {
    globalThis.fetch = async () => new Response(reply);
    await assert.rejects(dispatchScript(url, "{}"));
  }
});

test("client rejects invalid envelopes, expired sign-ins, malformed records and wrong receipts", async t => {
  const api = await import("../src/lib/api.js");
  const saved = globalThis.fetch;
  t.after(() => { globalThis.fetch = saved; });
  const job = { jobId: "J", requestId: "R", status: "NEW" };
  for (const data of [{}, { jobs: [] }, { ok: true, jobs: [], identityIssueCount: -1 }, { ok: true, version: 1, jobs: [] }]) {
    globalThis.fetch = async () => Response.json(data);
    await assert.rejects(api.fetchJobs());
  }
  globalThis.fetch = async () => Response.json({ ok: true, authenticated: true, expiresAt: 1, operator: { name: "A", role: "admin" }, stepUpUntil: 1 });
  await assert.rejects(api.getSession(), /Invalid session response/);
  globalThis.fetch = async () => Response.json({ ok: true, job });
  await assert.rejects(api.updateBooking({ requestId: "other", operatorNotes: "safe" }));
  for (const patch of [{ requestId: " R" }, { status: "UNKNOWN" }, { balanceCollected: "false" },
    { communications: { history: [null] } }, { terminalState: [] }, { quoteTotal: 1.005 },
    { squareBilling: { depositOutcome: "VERIFIED" } }, { depositLink: "https://user:pass@example.invalid" }]) {
    globalThis.fetch = async () => Response.json({ ok: true, jobs: [{ ...job, ...patch }] });
    assert.equal((await api.fetchJobs()).rejectedCount, 1);
  }
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw Error(); };
  await assert.rejects(api.completeJob({ requestId: "R", actualDurationHours: 0 }));
  await assert.rejects(api.updateBooking({ requestId: "R", actor: "admin" }));
  assert.equal(calls, 0);
});

test("the public reader accepts all demo jobs and strips provider-only state", async () => {
  const { decodeJob, decodeList } = await import("../contracts/jobs.js");
  const { demoJobs } = await import("../src/lib/demoJobs.js");
  const result = decodeList({ jobs: demoJobs });
  assert.equal(result.jobs.length, demoJobs.length);
  const paid = structuredClone(demoJobs.find(job => job.status === "DONE"));
  paid.squareBilling.intent.key = "private";
  paid.squareBilling.eventIds = ["private"];
  assert(!JSON.stringify(decodeJob(paid)).includes("private"));
  paid.squareBilling.payments[0].refundedCents = 1;
  assert.equal(decodeJob(paid), null);
});

test("internal fields cannot be supplied in public identity-only commands", async () => {
  const { context } = harness();
  for (const action of ["confirmBooking", "createBilling", "reconcileBilling"]) {
    const valid = { action, requestId: "REQ-1" };
    for (const parse of [command, context.DashboardContracts.command]) {
      assert(parse(valid));
      for (const extra of [{ role: "admin" }, { version: 1 }, { requestId: " x " }, JSON.parse('{"__proto__":{}}')]) {
        assert(!parse({ ...valid, ...extra }));
      }
    }
  }
});

test("conflicting identity and status block edits, duplicate groups are suppressed in full", () => {
  for (const field of ["jobId", "status", "duplicate"]) {
    const { request, sheets, state } = harness();
    const [headers, row] = sheets.Jobs.cells;
    if (field === "duplicate") sheets.Jobs.cells.push([...row]);
    else row[headers.indexOf(field)] = field === "status" ? "DONE" : "OTHER";
    const snapshot = JSON.stringify(sheets);
    const list = request({ action: "listJobs", requestId: undefined, paymentId: undefined });
    assert.deepEqual(list.jobs, []);
    assert(list.identityIssueCount > 0);
    assert.equal(request({ action: "updateBooking", operatorNotes: "test", paymentId: undefined }).ok, false);
    assert.equal(JSON.stringify(sheets), snapshot);
    assert.equal(state.calls.length, 0);
  }
});

test("CAD edits operate on integer cents, preserve omissions and clear explicitly", () => {
  const { request } = harness();
  const update = patch => request({ action: "updateBooking", paymentId: undefined, ...patch });
  assert.equal(update({ quoteTotal: 0.3, depositAmount: 0.1 }).job.balanceDue, 0.2);
  assert.equal(update({ operatorNotes: "untouched" }).job.balanceDue, 0.2);
  assert.equal(update({ quoteTotal: null, depositAmount: null }).job.balanceDue, null);
});

test("draft arithmetic does not leak binary residues or accept partial CAD input", async () => {
  const { buildQuoteDraft, mergeDraft } = await import("../src/lib/draft.js");
  const { decimal } = await import("../contracts/scalars.js");
  const draft = buildQuoteDraft({ quoteTotal: 0.3, depositAmount: 0.1 });
  assert.equal(draft.balanceDue, 0.2);
  assert.equal(mergeDraft(draft, draft, { ...draft, quoteTotal: "0.70" }).balanceDue, 0.6);
  for (const invalid of ["0x10", "1e2", "12 dollars", "1.001", " ", "", "-1"]) assert(Number.isNaN(decimal(invalid)));
  assert.equal(decimal(".50"), 0.5);
  assert.equal(decimal("0"), 0);
});

test("contact links refuse header controls even at trimmed edges", async () => {
  const { phoneHref, emailHref } = await import("../src/lib/contactLinks.js");
  for (const value of ["a@example.invalid\r", "a%0A@example.invalid", "a%0d@example.invalid"]) assert.equal(emailHref(value), null);
  assert.equal(phoneHref("514\n5550100"), null);
});

test("terminal ledger rejects malformed history and invalid pending transitions", async () => {
  const { terminalLedger } = await import("../contracts/scalars.js");
  const { demoJobs } = await import("../src/lib/demoJobs.js");
  const ledger = structuredClone(demoJobs.find(job => job.status === "LOST").terminalState);
  assert.equal(terminalLedger(ledger), true);
  assert.equal(terminalLedger({ ...ledger, financialReview: [] }), false);
  assert.equal(terminalLedger({ ...ledger, history: [{ ...ledger.history[0], reasonCode: "WEATHER" }] }), false);
  const pending = {
    target: "LOST", source: "NEW", reasonCode: "PRICE", reasonNote: "Sample note",
    startedAt: "2026-11-04T15:00:00Z", actor: "authenticated_dashboard_session",
  };
  assert.equal(terminalLedger({ ...ledger, history: [], pending }), true);
  assert.equal(terminalLedger({ ...ledger, history: [], pending: { ...pending, source: "CONFIRMED" } }), false);
  assert.equal(terminalLedger({ ...ledger, history: [], pending: { ...pending, actor: "demo_session" } }), false);
});

test("mutation receipts prove the requested effect even when the booking identity matches", async () => {
  const { decodeJob, matchesMutation } = await import("../contracts/jobs.js");
  const base = { requestId: "REQ", jobId: "JOB", status: "NEW" };
  const examples = [
    [{ action: "updateBooking", operatorNotes: "New note" }, { operatorNotes: "New note" }, { operatorNotes: "Old note" }],
    [{ action: "sendDeposit", quoteTotal: 100, depositAmount: 25, balanceDue: 75 },
      { status: "DEPOSIT_SENT", quoteTotal: 100, depositAmount: 25, balanceDue: 75, depositSentAt: "2026-12-17T20:00:00Z" },
      { quoteTotal: 100, depositAmount: 25, balanceDue: 75 }],
    [{ action: "confirmBooking" },
      { status: "CONFIRMED", confirmedAt: "2026-12-17T20:00:00Z", calendarEventId: "jobs", leadCalendarEventId: "lead" },
      { status: "CONFIRMED", confirmedAt: "2026-12-17T20:00:00Z", calendarEventId: "lead", leadCalendarEventId: "lead" }],
    [{ action: "completeJob", actualDurationHours: 2 },
      { status: "DONE", completedAt: "2026-12-17T20:00:00Z", actualDurationHours: 2 },
      { status: "DONE", completedAt: "2026-12-17T20:00:00Z", actualDurationHours: 1 }],
  ];
  for (const [action, accepted, stale] of examples) {
    const input = { requestId: base.requestId, ...action };
    assert.equal(command(input), true);
    assert.equal(matchesMutation(input, decodeJob({ ...base, ...accepted })), true, input.action);
    assert.equal(matchesMutation(input, decodeJob({ ...base, ...stale })), false, input.action);
  }
});
