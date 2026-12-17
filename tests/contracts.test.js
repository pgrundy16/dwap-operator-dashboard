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
