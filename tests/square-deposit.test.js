import test from "node:test";
import assert from "node:assert/strict";
import { harness } from "./helpers/square-harness.js";

test("deposit evidence persists through actual Sheet serialization and reload; repeats replace one snapshot", () => {
  const h = harness();
  const intakeBefore = JSON.stringify(h.sheets.Sheet1.cells);
  const oldValues = structuredClone(h.sheets.Jobs.cells[1]);
  const first = h.request();
  assert.equal(first.ok, true, first.error);
  assert.equal(first.job.squareDepositEvidence.outcome, "VERIFIED");
  assert.equal(first.job.squareDepositEvidence.customerId, "CUSTOMER-1");
  assert.equal(first.job.squareDepositEvidence.orderId, "ORDER-1");
  assert.equal(first.job.depositPaid, false);
  assert.equal(first.job.status, "DEPOSIT_SENT");
  assert.deepEqual(h.sheets.Jobs.cells[1].slice(0, oldValues.length), oldValues);
  assert.equal(JSON.stringify(h.sheets.Sheet1.cells), intakeBefore);
  assert.equal(JSON.stringify(first).includes("must-not-persist"), false);
  assert.equal(JSON.stringify(first).includes("synthetic-square-token"), false);
  assert.equal(h.context.listJobs_()[0].squareDepositEvidence.paymentId, "PAY-1");
  h.state.payment.updated_at = "2026-12-07T12:01:00Z";
  h.state.payment.refunded_money = { amount: 100, currency: "CAD" };
  assert.equal(h.request().job.squareDepositEvidence.outcome, "REFUND_REVIEW");
  assert.equal(h.sheets.Jobs.cells.length, 2);
  assert.equal(h.state.calls.length, 2);
  assert.equal(h.state.calls[0].url, "https://connect.squareupsandbox.com/v2/payments/PAY-1");
  assert.equal(h.state.calls[0].options.method, "get");
  assert.equal(h.state.calls[0].options.followRedirects, false);
  assert.equal(h.state.acquired, h.state.released);
});

test("both token authorization and payload validation precede Square lookup and save", () => {
  for (const invalid of [{ token: undefined }, { token: "wrong" }, { outcome: "VERIFIED" }, { squareDepositEvidence: {} }, { depositPaid: true }, { requestId: undefined, jobId: "JOB-1" }, { paymentId: "../payments" }, { paymentId: 123 }]) {
    const h = harness();
    const before = JSON.stringify(h.sheets);
    assert.equal(h.request(invalid).ok, false);
    assert.equal(h.state.calls.length, 0);
    assert.equal(JSON.stringify(h.sheets), before);
  }
});

test("Sandbox config, lifecycle, positive deposit and unique identities gate verification", () => {
  for (const change of [
    h => { h.properties.SQUARE_ENVIRONMENT = "production"; },
    h => { delete h.properties.SQUARE_SANDBOX_ACCESS_TOKEN; },
    h => { delete h.properties.SQUARE_SANDBOX_LOCATION_ID; },
    h => { h.sheets.Jobs.cells[1][2] = "NEW"; },
    h => { h.sheets.Jobs.cells[1][h.sheets.Jobs.cells[0].indexOf("depositAmount")] = 0; },
    h => { h.sheets.Sheet1.cells.push([...h.sheets.Sheet1.cells[1]]); },
    h => { h.sheets.Jobs.cells.push([...h.sheets.Jobs.cells[1]]); },
    h => { const row = [...h.sheets.Jobs.cells[1]]; row[1] = "REQ-OTHER"; h.sheets.Jobs.cells.push(row); },
  ]) {
    const h = harness(); change(h);
    assert.equal(h.request().ok, false);
    assert.equal(h.state.calls.length, 0);
    assert.equal(h.state.acquired, h.state.released);
  }
});

test("Square identity, currency, source and malformed evidence cannot overwrite an observation", () => {
  for (const patch of [{ id: "OTHER" }, { reference_id: "OTHER" }, { location_id: "OTHER" }, { source_type: "CASH" }, { source_type: "EXTERNAL" }, { amount_money: { amount: 10000, currency: "USD" } }, { amount_money: { amount: 1.5, currency: "CAD" } }, { status: "UNKNOWN" }, { updated_at: "bad" }, { refunded_money: { amount: -1, currency: "CAD" } }, { refunded_money: { amount: 1, currency: "USD" } }, { refund_ids: "bad" }]) {
    const h = harness(); assert.equal(h.request().ok, true);
    const before = JSON.stringify(h.sheets.Jobs.cells);
    Object.assign(h.state.payment, patch);
    assert.equal(h.request().ok, false);
    assert.equal(JSON.stringify(h.sheets.Jobs.cells), before);
  }
});

test("noncompleted, partial, overpaid and refund observations never verify the deposit", () => {
  for (const [patch, outcome] of [
    [{ status: "APPROVED" }, "PENDING"], [{ status: "PENDING" }, "PENDING"],
    [{ status: "FAILED" }, "FAILED"], [{ status: "CANCELED" }, "CANCELED"],
    [{ amount_money: { amount: 5000, currency: "CAD" } }, "PARTIAL"],
    [{ amount_money: { amount: 15000, currency: "CAD" } }, "AMOUNT_MISMATCH"],
    [{ refund_ids: ["REFUND-1"] }, "REFUND_REVIEW"],
    [{ refunded_money: { amount: 10000, currency: "CAD" } }, "REFUND_REVIEW"],
  ]) {
    const h = harness(); Object.assign(h.state.payment, patch);
    const result = h.request();
    assert.equal(result.ok, true, result.error);
    assert.equal(result.job.squareDepositEvidence.outcome, outcome);
    assert.equal(result.job.depositPaid, false);
  }
});

test("provider failures preserve evidence, never expose response details, and allow retry", () => {
  for (const flag of ["networkFailure", "invalidJson", "httpStatus"]) {
    const h = harness(); assert.equal(h.request().ok, true);
    const before = JSON.stringify(h.sheets.Jobs.cells);
    h.state[flag] = flag === "httpStatus" ? 401 : true;
    assert.equal(h.request().error, "Square deposit lookup failed; retry verification.");
    assert.equal(JSON.stringify(h.sheets.Jobs.cells), before);
    h.state[flag] = flag === "httpStatus" ? 200 : false;
    assert.equal(h.request().ok, true);
  }
});

test("uncertain or missing Sheet saves fail closed and retries converge; payment identity cannot be replaced", () => {
  for (const flag of ["failSave", "dropSave", "uncertainSave"]) {
    const h = harness(); h.sheets.Jobs[flag] = true;
    assert.equal(h.request().error, "Square deposit save could not be verified; reload and recheck.");
    h.sheets.Jobs[flag] = false;
    assert.equal(h.request().ok, true);
    assert.equal(h.sheets.Jobs.cells.length, 2);
    assert.equal(h.request({ paymentId: "PAY-2" }).error, "Square deposit payment cannot be replaced.");
    assert.equal(h.state.calls.length, 2);
    assert.equal(h.state.acquired, h.state.released);
  }
});

test("recheck uses the current saved deposit without changing financial or operator facts", () => {
  const h = harness(); assert.equal(h.request().ok, true);
  h.sheets.Jobs.cells[1][h.sheets.Jobs.cells[0].indexOf("depositAmount")] = 200;
  h.state.payment.updated_at = "2026-12-07T12:01:00Z";
  const result = h.request();
  assert.equal(result.job.squareDepositEvidence.expectedDepositCents, 20000);
  assert.equal(result.job.squareDepositEvidence.outcome, "PARTIAL");
  assert.equal(result.job.depositAmount, 200);
  assert.equal(result.job.depositPaid, false);
});

test("terminal booking can recheck only its already linked standalone payment", () => {
  const h = harness(); assert.equal(h.request().ok, true);
  h.sheets.Jobs.cells[1][h.sheets.Jobs.cells[0].indexOf("status")] = "LOST";
  h.sheets.Sheet1.cells[1][h.sheets.Sheet1.cells[0].indexOf("Status")] = "LOST";
  h.state.payment.updated_at = "2026-12-07T12:01:00Z";
  h.state.payment.refunded_money = { amount: 1000, currency: "CAD" };
  assert.equal(h.request().job.squareDepositEvidence.outcome, "REFUND_REVIEW");
  assert.equal(h.request({ paymentId: "PAY-OTHER" }).ok, false);
});

test("standalone refund evidence resists stale and equal-time conflicts, replays and advances", () => {
  const h = harness();
  h.state.payment.refunded_money = { amount: 500, currency: "CAD" };
  const initial = h.request().job.squareDepositEvidence;
  const before = structuredClone(h.sheets.Jobs.cells);
  h.state.now = "2026-12-08T00:00:00Z";
  h.sheets.Jobs.failSave = true;
  assert.deepEqual(h.request().job.squareDepositEvidence, initial);
  h.sheets.Jobs.failSave = false;
  delete h.state.payment.refunded_money;
  for (const [time, error] of [["2026-12-07T11:59:59Z", /stale/], ["2026-12-07T07:00:00-05:00", /conflict/]]) {
    h.state.payment.updated_at = time;
    assert.match(h.request().error, error);
    assert.deepEqual(h.sheets.Jobs.cells, before);
  }
  h.state.payment.updated_at = "2026-12-07T12:00:01Z";
  h.state.payment.refunded_money = { amount: 900, currency: "CAD" };
  assert.equal(h.request().job.squareDepositEvidence.refundedCents, 900);
});

test("same display ID supports independent creation, editing and payment lookup by Request ID", () => {
  const { sheets, context, request } = harness();
  const second = [...sheets.Sheet1.cells[1]];
  second[1] = "REQ-2";
  sheets.Sheet1.cells.push(second);
  const first = structuredClone(sheets.Jobs.cells[1]);
  const job = context.getExistingJobRecord_({ requestId: "REQ-2", jobId: "JOB-1" });
  context.saveJobRecord_({ ...job, operatorNotes: "Second only" });
  assert.equal(sheets.Jobs.cells.length, 3);
  context.saveJobRecord_({ ...job, operatorNotes: "Second edited" });
  assert.deepEqual(sheets.Jobs.cells[1], first);
  assert.equal(context.billingJob_("REQ-2").operatorNotes, "Second edited");
  const saved = structuredClone(sheets.Jobs.cells[2]);
  assert.equal(request().job.squareDepositEvidence.outcome, "VERIFIED");
  assert.deepEqual(sheets.Jobs.cells[2], saved);
});

test("missing, duplicate, orphan and conflicting identities stop before mutation", () => {
  for (const change of [
    s => { s.Sheet1.cells[1][1] = ""; },
    s => { s.Jobs.cells[1][1] = ""; },
    s => { s.Jobs.cells[1][1] = "REQ-ORPHAN"; },
    s => s.Jobs.cells.push([...s.Jobs.cells[1]]),
    s => s.Sheet1.cells.push([...s.Sheet1.cells[1]]),
    s => s.Jobs.cells[0].push("Request ID"),
    () => {},
  ]) {
    const { context, sheets } = harness();
    change(sheets);
    const before = JSON.stringify(sheets);
    for (const payload of [{ jobId: "JOB-1" }, { requestId: "REQ-1", jobId: "WRONG" }]) {
      assert.throws(() => context.getExistingJobRecord_(payload));
    }
    if (change.length) assert.throws(() => context.getExistingJobRecord_({ requestId: "REQ-1" }));
    assert.equal(JSON.stringify(sheets), before);
  }
});

test("Jobs insertion and edits preserve literal text, typed fields, formulas and unowned cells", () => {
  const { context, sheets } = harness();
  const sheet = sheets.Jobs;
  const headers = sheet.cells[0];
  headers.splice(4, 0, "Manual", "Calculated");
  sheet.cells.pop();
  const job = {
    ...context.getExistingJobRecord_({ requestId: "REQ-1" }),
    preferredDate: "2026-12-15", preferredTime: "09:30",
    depositSentAt: "2026-12-07T18:00:00.000Z",
  };
  const col = field => headers.indexOf(field) + 1;
  for (const value of ["=1+2", "  =1+2", "+15550100", "-123", "@test", "'=literal", "00123"]) {
    context.saveJobRecord_({ ...job, customerName: value, operatorNotes: value, additionalNotes: value });
    for (const field of ["customerName", "operatorNotes", "additionalNotes"]) {
      const cell = sheet.getRange(2, col(field));
      assert.equal(cell.getValues()[0][0], value);
      assert.equal(cell.getFormulas()[0][0], "");
    }
    for (const field of ["quoteTotal", "depositAmount", "balanceDue", "depositPaid",
      "preferredDate", "preferredTime", "depositSentAt"]) {
      assert.equal(sheet.getRange(2, col(field)).getValues()[0][0], job[field]);
    }
    sheet.cells[1][4] = "manual";
    sheet.formulas[[2, 6]] = "=1+1";
    sheet.formulas[[2, col("balanceDue")]] = "=500-100";
  }
  context.saveJobRecord_(job);
  assert.equal(sheet.cells[1][4], "manual");
  assert.equal(sheet.getRange(2, 6).getFormula(), "=1+1");
  assert.equal(sheet.getRange(2, col("balanceDue")).getFormula(), "=500-100");
  assert.equal(context.sheetLiteral_(new Date(0)).getTime(), 0);
});
