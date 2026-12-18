import { decodeJob } from "../contracts/jobs.js";
import test from "node:test";
import assert from "node:assert/strict";
import jobsHandler from "../api/jobs.js";
import { rebase } from "./helpers/relay.js";
import sessionHandler from "./helpers/legacy-session.js";
import { harness } from "./helpers/square-harness.js";

function billingHarness() {
  const h = harness();
  const provider = { location: { id: "LOCATION-1", country: "CA", currency: "CAD", timezone: "America/Toronto" }, created: { customers: 0, orders: 0, invoices: 0, publish: 0 }, keys: new Map(), payments: {}, refunds: {}, loseAt: "", failAt: "" };
  h.state.respond = (url, options) => {
    const path = decodeURIComponent(url.split("/v2/")[1]);
    const body = options.payload && JSON.parse(options.payload);
    if (provider.failAt === path) throw Error("private provider failure");
    let data;
    if (body) {
      const type = path.endsWith("/publish") ? "publish" : path;
      const existing = provider.keys.get(body.idempotency_key);
      if (existing) {
        assert.deepEqual(body, existing.body, "retry must have an identical provider request");
        data = structuredClone(existing.data);
      } else {
        if (type === "invoices" && provider.minimumDueDate && body.invoice.payment_requests.some(r => r.due_date < provider.minimumDueDate)) {
          provider.dateRejections = (provider.dateRejections || 0) + 1;
          return { getResponseCode: () => 400, getContentText: () => JSON.stringify({ errors: [{ code: "BAD_REQUEST", field: "invoice.payment_requests", detail: "Due on date must be on or after scheduled date" }] }) };
        }
        provider.created[type]++;
        if (type === "customers") data = { customer: { id: "CUSTOMER-1", reference_id: body.reference_id } };
        if (type === "orders") {
          provider.order = { ...body.order, state: "OPEN", id: "ORDER-1", total_money: { amount: body.order.line_items[0].base_price_money.amount, currency: "CAD" }, tenders: [] };
          data = { order: provider.order };
        }
        if (type === "invoices") {
          const deposit = body.invoice.payment_requests.find(r => r.request_type === "DEPOSIT")?.fixed_amount_requested_money.amount || 0;
          provider.invoice = { ...body.invoice, id: "inv:INVOICE-1", version: 0, status: "DRAFT", payment_requests: body.invoice.payment_requests.map(r => ({ ...r,
            computed_amount_money: { amount: r.request_type === "DEPOSIT" ? deposit : provider.order.total_money.amount - deposit, currency: "CAD" }, total_completed_amount_money: { amount: 0, currency: "CAD" } })) };
          data = { invoice: provider.invoice };
        }
        if (type === "publish") {
          assert.equal(provider.invoice.delivery_method, "SHARE_MANUALLY");
          provider.invoice.status = "UNPAID"; provider.invoice.version++;
          provider.invoice.public_url = "https://squareup.com/pay-invoice/invtmp:synthetic";
          data = { invoice: provider.invoice };
        }
        assert.ok(data, path);
        provider.keys.set(body.idempotency_key, { body: structuredClone(body), data: structuredClone(data) });
      }
      if (provider.loseAt === path) { provider.loseAt = ""; throw Error("response lost after provider creation"); }
    } else if (path.startsWith("invoices?")) {
      const cursor = new URL(url).searchParams.get("cursor") || "";
      data = provider.listPages ? provider.listPages[cursor] : { invoices: provider.invoice ? [provider.invoice] : [] };
    } else if (path === "locations") data = { locations: [provider.location] };
    else if (path.startsWith("invoices/")) data = { invoice: provider.invoice };
    else if (path.startsWith("orders/")) data = { order: provider.order };
    else if (path.startsWith("payments/")) data = { payment: provider.payments[path.slice(9)] };
    else if (path.startsWith("refunds/")) data = { refund: provider.refunds[path.slice(8)] };
    else throw Error("Unexpected provider path: " + path);
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify(data) };
  };
  function action(action = "createBilling", extra = {}) { return h.request({ action, paymentId: undefined, ...extra }); }
  function settle(deposit, balance = 0, paymentStatus = "COMPLETED") {
    provider.invoice.status = deposit + balance >= provider.order.total_money.amount ? "PAID" : deposit + balance > 0 ? "PARTIALLY_PAID" : "UNPAID";
    provider.invoice.payment_requests.forEach(r => { r.total_completed_amount_money.amount = r.request_type === "DEPOSIT" ? deposit : balance; });
    const amount = deposit + balance || 10000;
    const prior = provider.payments["PAY-1"];
    const updatedAt = prior ? new Date(Date.parse(prior.updated_at) + 1000).toISOString() : "2026-12-07T12:00:00Z";
    provider.payments["PAY-1"] = { id: "PAY-1", order_id: "ORDER-1", location_id: "LOCATION-1", source_type: "CARD", status: paymentStatus, amount_money: { amount, currency: "CAD" }, updated_at: updatedAt };
    provider.order.tenders = [{ id: "PAY-1" }];
  }
  const webhook = (eventId = "EVENT-1", resourceType = "invoice", resourceId = "inv:INVOICE-1", extra = {}) => h.request({ action: "squareWebhook", token: h.properties.SQUARE_WEBHOOK_TOKEN, requestId: undefined, paymentId: undefined, eventId, resourceType, resourceId, ...extra });
  return { ...h, provider, action, settle, webhook };
}

function assertOk(result) { assert.equal(result.ok, true, result.error); return result.job; }

test("billing creation and webhook reconciliation hold the script lock at provider mutations and reads", () => {
  const h = billingHarness();
  const respond = h.state.respond;
  let checks = 0;
  h.state.respond = (url, options) => {
    if (url.endsWith("/v2/invoices") && options.payload) {
      checks++;
      assert.match(h.action().error, /workbook is busy/);
      assert.match(h.action("reconcileBilling").error, /workbook is busy/);
      assert.match(h.webhook().error, /workbook is busy/);
    }
    if (checks === 1 && url.includes("/v2/payments/")) {
      checks++;
      assert.match(h.action("reconcileBilling").error, /workbook is busy/);
    }
    return respond(url, options);
  };
  const intake = structuredClone(h.sheets.Sheet1.cells);
  const first = assertOk(h.action());
  assert.equal(assertOk(h.action()).squareBilling.invoiceId, first.squareBilling.invoiceId);
  h.settle(10000, 40000);
  assert.equal(h.webhook().processed, true);
  const saved = assertOk(h.action("reconcileBilling"));
  assert.equal(checks, 2);
  assert.equal(saved.requestId, first.requestId);
  assert.equal(saved.calendarEventId, first.calendarEventId);
  assert.equal(saved.leadCalendarEventId, first.leadCalendarEventId);
  assert.equal(saved.squareBilling.invoiceId, first.squareBilling.invoiceId);
  assert.equal(saved.squareBilling.balanceOutcome, "VERIFIED");
  assert.deepEqual(saved.squareBilling.eventIds, ["EVENT-1"]);
  assert.deepEqual(h.sheets.Sheet1.cells, intake);
  assert.deepEqual(h.provider.created, { customers: 1, orders: 1, invoices: 1, publish: 1 });
  assert.equal(h.state.acquired, h.state.released);
});

test("webhook retries after dropped persistence or a successful write with failed readback", () => {
  for (const fault of ["dropped", "readback"]) {
    const h = billingHarness();
    const first = assertOk(h.action());
    const readJob = h.context.billingJob_;
    h.settle(10000, 40000);
    if (fault === "dropped") h.sheets.Jobs.dropSave = true;
    else {
      h.context.billingJob_ = requestId => {
        const saved = readJob(requestId);
        if (saved.squareBilling.eventIds.includes("EVENT-1")) throw Error("Simulated Jobs readback failure");
        return saved;
      };
    }
    assert.match(h.webhook().error, /save is uncertain/);
    const afterFailure = readJob("REQ-1").squareBilling;
    assert.equal(afterFailure.invoiceId, first.squareBilling.invoiceId);
    assert.equal(afterFailure.eventIds.includes("EVENT-1"), fault === "readback");
    assert.equal(afterFailure.balanceOutcome === "VERIFIED", fault === "readback");
    h.context.billingJob_ = readJob;
    h.sheets.Jobs.dropSave = false;
    const retry = h.webhook();
    assert.equal(retry.processed, true);
    assert.equal(Boolean(retry.duplicate), fault === "readback");
    const saved = readJob("REQ-1").squareBilling;
    assert.equal(saved.balanceOutcome, "VERIFIED");
    assert.deepEqual(Array.from(saved.eventIds), ["EVENT-1"]);
    assert.equal(h.webhook().duplicate, true);
    assert.deepEqual(h.provider.created, { customers: 1, orders: 1, invoices: 1, publish: 1 });
  }
});

test("Google Sheets and Square permission failures preserve billing state and recover on the same request", () => {
  const h = billingHarness();
  const originalOpen = h.context.SpreadsheetApp.openById;
  const baseline = structuredClone(h.sheets.Jobs.cells);
  delete h.properties.DASHBOARD_SPREADSHEET_ID;
  assert.equal(h.action().ok, false);
  h.properties.DASHBOARD_SPREADSHEET_ID = "synthetic-sheet";
  h.context.SpreadsheetApp.openById = () => { throw Error("Synthetic Sheets access denied"); };
  assert.equal(h.action().ok, false);
  assert.deepEqual(h.sheets.Jobs.cells, baseline);
  assert.equal(h.state.calls.length, 0);
  h.context.SpreadsheetApp.openById = originalOpen;
  const respond = h.state.respond;
  delete h.properties.SQUARE_SANDBOX_ACCESS_TOKEN;
  assert.match(h.action().error, /not configured/);
  h.properties.SQUARE_SANDBOX_ACCESS_TOKEN = "synthetic-square-token";
  h.state.respond = (url, options) => url.endsWith("/v2/customers") ? {
    getResponseCode: () => 403,
    getContentText: () => JSON.stringify({ errors: [{ code: "INSUFFICIENT_SCOPES" }] }),
  } : respond(url, options);
  assert.match(h.action().error, /403 \/ INSUFFICIENT_SCOPES/);
  const intent = h.context.billingJob_("REQ-1").squareBilling.intent;
  assert.equal(h.provider.created.customers, 0);
  h.state.respond = respond;
  assert.deepEqual(assertOk(h.action()).squareBilling.intent, JSON.parse(JSON.stringify(intent)));
  assert.deepEqual(h.provider.created, { customers: 1, orders: 1, invoices: 1, publish: 1 });
});

test("communication approval and resolution reject contention at the Jobs write boundary", () => {
  const h = billingHarness();
  const approve = { action: "communication", operation: "approve", kind: "QUOTE_DEPOSIT", channel: "EMAIL", language: "en", policyConfirmed: true, paymentId: undefined };
  const resolve = { action: "communication", operation: "resolve", messageId: "synthetic-message", deliveryStatus: "SENT", paymentId: undefined };
  const save = h.context.saveJobRecord_;
  h.context.saveJobRecord_ = job => {
    assert.match(h.request(approve).error, /workbook is busy/);
    assert.match(h.request(resolve).error, /workbook is busy/);
    save(job);
  };
  const approved = assertOk(h.request(approve));
  assert.equal(approved.communications.history.length, 1);
  assert.equal(approved.communications.history[0].status, "PENDING_EXTERNAL");
  assert.match(h.request(approve).error, /already approved/);
  const resolved = assertOk(h.request(resolve));
  assert.equal(resolved.communications.history.length, 1);
  assert.equal(resolved.communications.history[0].status, "SENT");
  assert.match(h.request(resolve).error, /already recorded/);
  assert.equal(h.state.calls.length, 0);
  assert.equal(h.state.acquired, h.state.released);
});

test("billing creates one customer/order/invoice/link from saved amounts and repeats without external duplicates", () => {
  const h = billingHarness(), before = structuredClone(h.sheets.Jobs.cells[1]), intake = JSON.stringify(h.sheets.Sheet1.cells);
  const job = assertOk(h.action());
  assert.equal(job.squareBilling.status, "UNPAID");
  assert.equal(job.squareBilling.invoiceId, "inv:INVOICE-1");
  assert.equal(job.squareBilling.depositOutcome, "UNPAID");
  assert.equal(job.squareBilling.balanceOutcome, "UNPAID");
  assert.equal(job.squareBilling.publicUrl, "https://squareup.com/pay-invoice/invtmp:synthetic");
  assert.equal(h.provider.order.reference_id, "REQ-1");
  assert.equal(h.provider.invoice.primary_recipient.customer_id, "CUSTOMER-1");
  assert.equal(h.provider.invoice.delivery_method, "SHARE_MANUALLY");
  assert.ok(h.provider.invoice.payment_requests.every(r => r.automatic_payment_source === "NONE" && r.tipping_enabled === false && !r.reminders));
  assert.deepEqual(h.sheets.Jobs.cells[1].slice(0, before.length), before);
  assert.equal(JSON.stringify(h.sheets.Sheet1.cells), intake);
  assertOk(h.action());
  assert.deepEqual(h.provider.created, { customers: 1, orders: 1, invoices: 1, publish: 1 });
  assert.equal(h.sheets.Jobs.cells.length, 2);
  assert.equal(h.state.acquired, h.state.released);
});

test("lost responses at each provider creation step resume identical idempotent requests", () => {
  for (const path of ["customers", "orders", "invoices", "invoices/inv:INVOICE-1/publish"]) {
    const h = billingHarness(); h.provider.loseAt = path;
    assert.equal(h.action().ok, false, path);
    assert.ok(h.context.billingJob_("REQ-1").squareBilling.intent);
    assertOk(h.action());
    assert.deepEqual(h.provider.created, { customers: 1, orders: 1, invoices: 1, publish: 1 }, path);
    assert.equal(h.state.acquired, h.state.released);
  }
});

test("intent readback gates external writes; failed and uncertain saves remain retryable", () => {
  for (const flag of ["dropSave", "failSave", "uncertainSave"]) {
    const h = billingHarness(); h.sheets.Jobs[flag] = true;
    assert.match(h.action().error, /save is uncertain/);
    assert.equal(h.state.calls.filter(call => call.options.method === "post").length, 0);
    h.sheets.Jobs[flag] = false;
    assertOk(h.action());
    assert.deepEqual(h.provider.created, { customers: 1, orders: 1, invoices: 1, publish: 1 });
  }
});

test("identifier save failures after provider creation recover with the same keys and no duplicate resources", () => {
  for (const target of ["customers", "orders", "invoices"]) {
    const h = billingHarness(), respond = h.state.respond;
    let inject = true;
    h.state.respond = (url, options) => {
      const result = respond(url, options);
      if (inject && options.method === "post" && url.endsWith("/" + target)) {
        inject = false; h.sheets.Jobs.dropSave = true;
      }
      return result;
    };
    assert.match(h.action().error, /save is uncertain/);
    h.sheets.Jobs.dropSave = false;
    assertOk(h.action());
    assert.deepEqual(h.provider.created, { customers: 1, orders: 1, invoices: 1, publish: 1 });
  }
});

test("existing payment attestations cannot accidentally produce another invoice", () => {
  for (const field of ["depositPaid", "balanceCollected"]) {
    const h = billingHarness();
    h.sheets.Jobs.cells[1][h.sheets.Jobs.cells[0].indexOf(field)] = true;
    assert.match(h.action().error, /existing payment needs invoice recovery/);
    assert.equal(h.state.calls.filter(call => call.options.method === "post").length, 0);
  }
});

test("externally modified drafts cannot publish customer messages or automatic charges", () => {
  for (const mutate of [
    h => { h.provider.invoice.delivery_method = "EMAIL"; },
    h => { h.provider.invoice.payment_requests[0].automatic_payment_source = "CARD_ON_FILE"; },
    h => { h.provider.invoice.payment_requests[0].reminders = [{ relative_scheduled_days: 1 }]; },
    h => { h.provider.order.reference_id = "OTHER"; },
  ]) {
    const h = billingHarness(); h.provider.failAt = "invoices/inv:INVOICE-1/publish";
    assert.equal(h.action().ok, false); mutate(h); h.provider.failAt = "";
    assert.equal(h.action().ok, false);
    assert.equal(h.provider.created.publish, 0);
  }
});

test("invoice reconciliation independently proves deposit then full balance without changing attestations", () => {
  const h = billingHarness(); assertOk(h.action());
  h.settle(10000);
  let job = assertOk(h.action("reconcileBilling"));
  assert.equal(job.squareBilling.depositOutcome, "VERIFIED");
  assert.equal(job.squareBilling.balanceOutcome, "UNPAID");
  assert.equal(job.squareBilling.outstandingCents, 40000);
  h.settle(10000, 40000);
  job = assertOk(h.action("reconcileBilling"));
  assert.equal(job.squareBilling.balanceOutcome, "VERIFIED");
  assert.equal(job.squareBilling.outstandingCents, 0);
  assert.equal(job.balanceCollected, false); assert.equal(job.depositPaid, false); assert.equal(job.status, "DEPOSIT_SENT");
  assertOk(h.action("reconcileBilling"));
  assert.equal(h.context.billingJob_("REQ-1").squareBilling.cardPaidCents, 50000);
  assert.equal(h.context.billingJob_("REQ-1").squareBilling.paymentIds.length, 1);
});

test("pending, failed, canceled, partial, refunds and unsupported remittances never prove full collection", () => {
  for (const [setup, expected] of [
    [h => h.settle(0, 0, "PENDING"), "PENDING"],
    [h => h.settle(0, 0, "APPROVED"), "PENDING"],
    [h => h.settle(0, 0, "FAILED"), "FAILED"],
    [h => h.settle(0, 0, "CANCELED"), "CANCELED"],
    [h => h.settle(5000), "PARTIAL"],
    [h => { h.settle(10000, 40000); h.provider.payments["PAY-1"].refunded_money = { amount: 100, currency: "CAD" }; }, "REFUND_REVIEW"],
    [h => { h.settle(10000, 40000); h.provider.payments["PAY-1"].refund_ids = ["REFUND-1"]; }, "REFUND_REVIEW"],
    [h => { h.settle(10000, 40000); h.provider.payments["PAY-1"].source_type = "CASH"; }, "RECONCILIATION_REQUIRED"],
    [h => { h.settle(10000, 40000); h.provider.invoice.status = "CANCELED"; }, "CANCELED"],
    [h => { h.settle(10000, 40000); h.provider.invoice.status = "FAILED"; }, "FAILED"],
  ]) {
    const h = billingHarness(); assertOk(h.action()); setup(h);
    assert.equal(assertOk(h.action("reconcileBilling")).squareBilling.depositOutcome, expected);
  }
});

test("a $200 invoice with a $50 deposit reports all five card evidence thresholds independently", () => {
  for (const [cardTotal, depositOutcome, balanceOutcome] of [
    [0, "UNPAID", "UNPAID"],
    [2500, "PARTIAL", "UNPAID"],
    [5000, "VERIFIED", "UNPAID"],
    [12500, "VERIFIED", "PARTIAL"],
    [20000, "VERIFIED", "VERIFIED"],
  ]) {
    const h = billingHarness();
    assertOk(h.action("updateBooking", { quoteTotal: 200, depositAmount: 50 }));
    assertOk(h.action());
    const depositPaid = Math.min(cardTotal, 5000);
    const balancePaid = cardTotal - depositPaid;
    if (cardTotal) h.settle(depositPaid, balancePaid);
    if (balancePaid) {
      const depositPayment = h.provider.payments["PAY-1"];
      depositPayment.amount_money.amount = depositPaid;
      h.provider.payments["PAY-2"] = { ...depositPayment, id: "PAY-2", amount_money: { amount: balancePaid, currency: "CAD" } };
      h.provider.order.tenders.push({ payment_id: "PAY-2" });
    }
    const job = assertOk(h.action("reconcileBilling"));
    assert.equal(job.squareBilling.cardPaidCents, cardTotal);
    assert.equal(job.squareBilling.outstandingCents, 20000 - cardTotal);
    assert.equal(job.squareBilling.depositOutcome, depositOutcome);
    assert.equal(job.squareBilling.balanceOutcome, balanceOutcome);
    assert.equal(job.depositPaid, false);
    assert.equal(job.balanceCollected, false);
  }
});

test("refund review retains net card outstanding and external remittance never becomes card evidence", () => {
  const refunded = billingHarness(); assertOk(refunded.action()); refunded.settle(10000, 40000);
  refunded.provider.payments["PAY-1"].refunded_money = { amount: 15000, currency: "CAD" };
  refunded.provider.invoice.status = "PARTIALLY_REFUNDED";
  let state = assertOk(refunded.action("reconcileBilling")).squareBilling;
  assert.equal(state.depositOutcome, "REFUND_REVIEW");
  assert.equal(state.balanceOutcome, "REFUND_REVIEW");
  assert.equal(state.refundedCents, 15000);
  assert.equal(state.cardPaidCents, 35000);
  assert.equal(state.outstandingCents, 15000);

  const external = billingHarness(); assertOk(external.action()); external.settle(10000, 40000);
  external.provider.payments["PAY-1"].source_type = "CASH";
  state = assertOk(external.action("reconcileBilling")).squareBilling;
  assert.equal(state.status, "PAID");
  assert.equal(state.depositOutcome, "RECONCILIATION_REQUIRED");
  assert.equal(state.balanceOutcome, "RECONCILIATION_REQUIRED");
  assert.equal(state.cardPaidCents, 0);
  assert.equal(state.outstandingCents, 50000);
});

test("cash and external remittances leave completed card funds unchanged and flag both evidence outcomes", () => {
  for (const sourceType of ["CASH", "EXTERNAL"]) {
    const h = billingHarness();
    assertOk(h.action());
    h.settle(10000);
    const prior = assertOk(h.action("reconcileBilling")).squareBilling;
    h.provider.payments["MANUAL-1"] = { ...h.provider.payments["PAY-1"], id: "MANUAL-1", source_type: sourceType, amount_money: { amount: 40000, currency: "CAD" } };
    h.provider.order.tenders.push({ payment_id: "MANUAL-1" });
    h.provider.invoice.payment_requests.find(r => r.request_type === "BALANCE").total_completed_amount_money.amount = 40000;
    h.provider.invoice.status = "PAID";
    h.provider.invoice.version++;
    const job = assertOk(h.action("reconcileBilling"));
    const evidence = job.squareBilling;
    assert.equal(evidence.invoicePaidCents, 50000);
    assert.equal(evidence.cardPaidCents, prior.cardPaidCents);
    assert.equal(evidence.outstandingCents, prior.outstandingCents);
    assert.equal(evidence.depositOutcome, "RECONCILIATION_REQUIRED");
    assert.equal(evidence.balanceOutcome, "RECONCILIATION_REQUIRED");
    assert.equal(job.depositPaid, false);
    assert.equal(job.balanceCollected, false);
  }
});

test("invoice due dates must match the frozen schedule before payment is verified", () => {
  for (const type of ["DEPOSIT", "BALANCE"]) {
    const h = billingHarness(); assertOk(h.action()); h.settle(10000, 40000);
    h.provider.invoice.payment_requests.find(r => r.request_type === type).due_date = "2026-12-31";
    assert.match(h.action("reconcileBilling").error, /identity or amounts/);
    assert.notEqual(h.context.billingJob_("REQ-1").squareBilling.balanceOutcome, "VERIFIED");
  }
});

test("duplicate tenders do not double count and impossible totals stop reconciliation", () => {
  const h = billingHarness(); assertOk(h.action()); h.settle(10000, 40000);
  h.provider.order.tenders.push({ payment_id: "PAY-1" });
  let state = assertOk(h.action("reconcileBilling")).squareBilling;
  assert.deepEqual(state.paymentIds, ["PAY-1"]);
  assert.equal(state.cardPaidCents, 50000);
  h.provider.payments["PAY-1"].amount_money.amount = 50001;
  h.provider.payments["PAY-1"].updated_at = "2026-12-07T12:01:00Z";
  state = assertOk(h.action("reconcileBilling")).squareBilling;
  assert.equal(state.balanceOutcome, "RECONCILIATION_REQUIRED");
  assert.equal(state.cardPaidCents, 50001);
  assert.equal(state.outstandingCents, 0);
});

test("malformed, missing and excessive payment evidence stop without replacing the last snapshot", () => {
  for (const mutate of [
    h => { delete h.provider.payments["PAY-1"]; },
    h => { h.provider.payments["PAY-1"].updated_at = "invalid"; },
    h => { h.provider.payments["PAY-1"].refunded_money = { amount: 50001, currency: "CAD" }; },
    h => { h.provider.order.tenders = Array.from({ length: 101 }, (_, i) => ({ id: `PAY-${i + 2}` })); },
  ]) {
    const h = billingHarness(); assertOk(h.action()); h.settle(10000, 40000);
    mutate(h);
    assert.equal(h.action("reconcileBilling").ok, false);
    const state = h.context.billingJob_("REQ-1").squareBilling;
    assert.equal(state.balanceOutcome, "UNPAID");
    assert.ok(state.lastError);
  }
});

test("legacy standalone evidence cannot bypass an invoice intent", () => {
  const h = billingHarness(); assertOk(h.action());
  const before = JSON.stringify(h.context.billingJob_("REQ-1").squareDepositEvidence);
  const calls = h.state.calls.length;
  assert.match(h.request({ action: "verifyDeposit" }).error, /requires invoice reconciliation/);
  assert.equal(h.state.calls.length, calls);
  assert.equal(JSON.stringify(h.context.billingJob_("REQ-1").squareDepositEvidence), before);
});

test("financial intent locks edits at Apps Script and rejects drift or duplicate Request IDs before provider access", () => {
  const h = billingHarness(); assertOk(h.action());
  for (const edit of [{ quoteTotal: 600 }, { depositAmount: 200 }]) {
    assert.match(h.request({ action: "updateBooking", paymentId: undefined, ...edit }).error, /amounts are locked/);
  }
  assertOk(h.action("reconcileBilling"));
  h.sheets.Jobs.cells[1][h.sheets.Jobs.cells[0].indexOf("depositAmount")] = 200;
  const calls = h.state.calls.length;
  assert.match(h.action("reconcileBilling").error, /amounts are locked/);
  assert.equal(h.state.calls.length, calls);
  const d = billingHarness(); d.sheets.Jobs.cells.push([...d.sheets.Jobs.cells[1]]);
  assert.equal(d.action().ok, false); assert.equal(d.state.calls.length, 0);
});

test("stale creation recovers the existing invoice by order without recreating provider resources", () => {
  const h = billingHarness(); h.provider.loseAt = "invoices";
  assert.equal(h.action().ok, false);
  const job = h.context.billingJob_("REQ-1"), state = job.squareBilling;
  state.intent.createdAt = "2020-01-01T00:00:00Z"; h.context.saveBilling_(job, state);
  assertOk(h.action());
  assert.equal(h.context.billingJob_("REQ-1").squareBilling.orderRecovery.existingInvoiceFound, true);
  assertOk(h.action("linkBilling", { invoiceId: "inv:INVOICE-1" }));
  assertOk(h.action());
  assert.deepEqual(h.provider.created, { customers: 1, orders: 1, invoices: 1, publish: 1 });
  assert.match(h.action("linkBilling", { invoiceId: "inv:OTHER" }).error, /cannot be replaced/);
});

test("first recovery association freezes an existing invoice schedule despite prior attestation", () => {
  const h = billingHarness(); assertOk(h.action());
  const billingColumn = h.sheets.Jobs.cells[0].indexOf("squareBilling");
  h.sheets.Jobs.cells[1][billingColumn] = ""; // Fixture: provider invoice exists but local association was never saved.
  h.sheets.Jobs.cells[1][h.sheets.Jobs.cells[0].indexOf("depositPaid")] = true;
  h.state.now = "2026-12-09T15:00:00Z";
  assert.match(h.action().error, /existing payment needs invoice recovery/);
  const job = assertOk(h.action("linkBilling", { invoiceId: "inv:INVOICE-1" }));
  assert.equal(job.squareBilling.intent.scheduleSource, "linked-invoice");
  assert.equal(job.squareBilling.intent.depositDueDate, "2026-12-07");
  assert.equal(job.squareBilling.depositOutcome, "UNPAID");
  assert.equal(job.depositPaid, true);
  h.provider.invoice.payment_requests[0].due_date = "2026-12-10";
  assert.match(h.action("reconcileBilling").error, /identity or amounts/);
  assert.equal(h.provider.created.invoices, 1);
});

test("mismatched invoices, provider money and unrelated payments cannot establish verified funds", () => {
  for (const setup of [
    h => { h.provider.order.reference_id = "OTHER"; },
    h => { h.provider.order.location_id = "OTHER"; },
    h => { h.provider.invoice.order_id = "OTHER"; },
    h => { h.provider.invoice.primary_recipient.customer_id = "OTHER"; },
    h => { h.provider.invoice.payment_requests[0].computed_amount_money.amount = 1; },
    h => { h.provider.invoice.payment_requests[0].computed_amount_money.currency = "USD"; },
    h => { h.provider.payments["PAY-1"].order_id = "OTHER"; },
    h => { h.provider.payments["PAY-1"].location_id = "OTHER"; },
    h => { h.provider.payments["PAY-1"].amount_money.amount = 1.5; },
    h => { h.provider.payments["PAY-1"].amount_money.currency = "USD"; },
    h => { h.provider.payments["PAY-1"].reference_id = "OTHER"; },
  ]) {
    const h = billingHarness(); assertOk(h.action()); h.settle(10000, 40000); setup(h);
    assert.equal(h.action("reconcileBilling").ok, false);
    assert.notEqual(h.context.billingJob_("REQ-1").squareBilling.balanceOutcome, "VERIFIED");
    assert.ok(h.context.billingJob_("REQ-1").squareBilling.lastError);
  }
});

test("independent token and allowlist protect every billing action including internal webhooks", () => {
  const h = billingHarness();
  for (const action of ["createBilling", "linkBilling", "reconcileBilling"]) {
    for (const extra of [{ token: "wrong" }, { quoteTotal: 1 }, { squareBilling: { balanceOutcome: "VERIFIED" } }, { requestId: undefined, jobId: "JOB-1" }]) {
      assert.equal(h.action(action, { ...(action === "linkBilling" ? { invoiceId: "inv:INVOICE-1" } : {}), ...extra }).ok, false);
    }
  }
  assert.equal(h.webhook("EVENT-1", "invoice", "inv:INVOICE-1", { token: h.properties.DASHBOARD_API_TOKEN }).ok, false);
  assert.equal(h.webhook("EVENT-1", "invoice", "inv:INVOICE-1", { amount: 1 }).ok, false);
  assert.equal(h.state.calls.length, 0);
});

test("webhooks fetch current provider state, deduplicate after persistence, and recover failed delivery", () => {
  const h = billingHarness(); assertOk(h.action()); h.settle(10000);
  assert.equal(h.webhook().ok, true);
  const calls = h.state.calls.length;
  assert.equal(h.webhook().duplicate, true); assert.equal(h.state.calls.length, calls);
  h.settle(10000, 40000);
  h.sheets.Jobs.dropSave = true;
  assert.equal(h.webhook("EVENT-2").ok, false);
  assert.equal(h.context.billingJob_("REQ-1").squareBilling.eventIds.includes("EVENT-2"), false);
  h.sheets.Jobs.dropSave = false;
  assert.equal(h.webhook("EVENT-2").ok, true);
  assert.equal(h.context.billingJob_("REQ-1").squareBilling.balanceOutcome, "VERIFIED");
  // An older notification still reads the latest Square state, never its old body.
  h.provider.invoice.status = "REFUNDED";
  assert.equal(h.webhook("OLDER-EVENT").ok, true);
  assert.equal(h.context.billingJob_("REQ-1").squareBilling.balanceOutcome, "REFUND_REVIEW");
  assert.equal(h.webhook("UNRELATED", "invoice", "inv:OTHER").processed, false);
});

test("payment/refund webhooks resolve invoice through verified order and work for archived DONE jobs", () => {
  const h = billingHarness(); assertOk(h.action()); h.settle(10000, 40000);
  const headers = h.sheets.Jobs.cells[0];
  h.sheets.Jobs.cells[1][headers.indexOf("status")] = "DONE";
  h.sheets.Sheet1.cells[1][h.sheets.Sheet1.cells[0].indexOf("Status")] = "DONE";
  h.sheets.Jobs.cells[1][headers.indexOf("completedAt")] = "2020-01-01T00:00:00Z";
  assert.equal(h.webhook("PAY-EVENT", "payment", "PAY-1").ok, true);
  assert.equal(h.context.billingJob_("REQ-1").squareBilling.balanceOutcome, "VERIFIED");
  h.provider.refunds["REFUND-1"] = { id: "REFUND-1", payment_id: "PAY-1", status: "COMPLETED" };
  h.provider.payments["PAY-1"].refunded_money = { amount: 1000, currency: "CAD" };
  h.provider.payments["PAY-1"].updated_at = "2026-12-07T12:01:00Z";
  assert.equal(h.webhook("REFUND-EVENT", "refund", "REFUND-1").ok, true);
  assert.equal(h.context.billingJob_("REQ-1").squareBilling.balanceOutcome, "REFUND_REVIEW");
});

test("terminal bookings reconcile existing invoices and refunds without creating new ones", () => {
  const h = billingHarness(); assertOk(h.action()); h.settle(10000);
  const headers = h.sheets.Jobs.cells[0];
  h.sheets.Jobs.cells[1][headers.indexOf("status")] = "CANCELLED";
  h.sheets.Sheet1.cells[1][h.sheets.Sheet1.cells[0].indexOf("Status")] = "CANCELLED";
  assert.equal(assertOk(h.action("reconcileBilling")).squareBilling.depositOutcome, "VERIFIED");
  assert.equal(h.action("createBilling").ok, false);
  h.provider.refunds["REFUND-TERMINAL"] = { id: "REFUND-TERMINAL", payment_id: "PAY-1", status: "COMPLETED" };
  h.provider.payments["PAY-1"].refunded_money = { amount: 1000, currency: "CAD" };
  h.provider.payments["PAY-1"].updated_at = "2026-12-07T12:01:00Z";
  assert.equal(h.webhook("TERMINAL-REFUND", "refund", "REFUND-TERMINAL").ok, true);
  assert.equal(h.context.billingJob_("REQ-1").squareBilling.balanceOutcome, "REFUND_REVIEW");
});

test("manual reconciliation keeps linked cash, card and refund evidence distinct without a webhook", () => {
  const h = billingHarness();
  const first = assertOk(h.action());
  h.settle(10000, 40000);
  h.provider.payments["PAY-1"].amount_money.amount = 10000;
  h.provider.payments["CASH-1"] = { ...h.provider.payments["PAY-1"], id: "CASH-1", source_type: "CASH",
    amount_money: { amount: 40000, currency: "CAD" } };
  h.provider.order.tenders.push({ payment_id: "CASH-1" }, { id: "CASH-1" });
  const beforeJobs = assertOk(h.action("reconcileBilling"));
  assert.equal(beforeJobs.squareBilling.depositOutcome, "RECONCILIATION_REQUIRED");
  assert.equal(beforeJobs.squareBilling.balanceOutcome, "RECONCILIATION_REQUIRED");
  assert.equal(beforeJobs.squareBilling.invoicePaidCents, 50000);
  const card = h.provider.payments["PAY-1"];
  card.refunded_money = { amount: 2000, currency: "CAD" };
  card.updated_at = "2026-12-07T12:01:00Z";
  card.refund_ids = ["REFUND-1"];
  for (let attempt = 0; attempt < 2; attempt++) {
    assertOk(h.action("reconcileBilling"));
    const job = h.context.billingJob_(first.requestId);
    const billing = job.squareBilling;
    assert.equal(job.status, first.status);
    assert.equal(job.calendarEventId, first.calendarEventId);
    assert.equal(job.leadCalendarEventId, first.leadCalendarEventId);
    assert.equal(job.depositPaid, first.depositPaid);
    assert.equal(job.balanceCollected, first.balanceCollected);
    assert.deepEqual(Array.from(billing.payments, payment => payment.sourceType), ["CARD", "CASH"]);
    assert.equal(billing.cardPaidCents, 8000);
    assert.equal(billing.refundedCents, 2000);
    assert.equal(billing.outstandingCents, 42000);
    assert.equal(billing.balanceOutcome, "REFUND_REVIEW");
  }
});

test("unlinked refund notifications are acknowledged without assigning them to a booking", () => {
  const h = billingHarness();
  const first = assertOk(h.action());
  const before = structuredClone(h.sheets.Jobs.cells);
  h.provider.refunds["UNLINKED-1"] = { id: "UNLINKED-1", unlinked: true, order_id: first.squareBilling.orderId };
  const result = h.webhook("UNLINKED-EVENT", "refund", "UNLINKED-1");
  assert.equal(result.ok, true);
  assert.equal(result.processed, false);
  assert.deepEqual(h.sheets.Jobs.cells, before);

  h.provider.refunds["UNLINKED-1"].payment_id = "CONTRADICTORY-PAYMENT";
  assert.equal(h.webhook("UNLINKED-EVENT", "refund", "UNLINKED-1").ok, false);
  assert.deepEqual(h.sheets.Jobs.cells, before);
});

test("pending refunds suspend verification even before the payment aggregate catches up", () => {
  const h = billingHarness(); assertOk(h.action()); h.settle(10000, 40000);
  h.provider.refunds["REFUND-PENDING"] = { id: "REFUND-PENDING", payment_id: "PAY-1", status: "PENDING" };
  assert.equal(h.webhook("REFUND-PENDING-EVENT", "refund", "REFUND-PENDING").ok, true);
  assert.equal(h.context.billingJob_("REQ-1").squareBilling.balanceOutcome, "REFUND_REVIEW");
  assert.equal(assertOk(h.action("reconcileBilling")).squareBilling.balanceOutcome, "REFUND_REVIEW");
});

test("zero deposit and full-deposit schedules use one BALANCE request", () => {
  for (const deposit of [0, 500]) {
    const h = billingHarness(); h.sheets.Jobs.cells[1][h.sheets.Jobs.cells[0].indexOf("depositAmount")] = deposit;
    const job = assertOk(h.action());
    assert.equal(h.provider.invoice.payment_requests.length, 1);
    assert.equal(h.provider.invoice.payment_requests[0].request_type, "BALANCE");
    assert.equal(job.squareBilling.depositOutcome, deposit === 0 ? "NOT_REQUIRED" : "UNPAID");
  }
});

test("older provider invoice versions cannot overwrite newer evidence", () => {
  const h = billingHarness(); assertOk(h.action()); h.settle(10000, 40000);
  h.provider.invoice.version = 5;
  assertOk(h.action("reconcileBilling"));
  h.provider.invoice.version = 4;
  assert.equal(h.webhook("STALE-VERSION").ok, false);
  assert.equal(h.context.billingJob_("REQ-1").squareBilling.invoiceVersion, 5);
});

test("stale and conflicting payment observations preserve newer reconciled refund evidence", () => {
  const h = billingHarness(); assertOk(h.action()); h.settle(10000, 40000);
  const olderPayment = structuredClone(h.provider.payments["PAY-1"]);
  const refundedPayment = { ...olderPayment, updated_at: "2026-12-07T12:01:00Z",
    refunded_money: { amount: 1000, currency: "CAD" } };
  h.provider.payments["PAY-1"] = refundedPayment;
  assert.equal(h.webhook("NEWER-PAYMENT", "payment", "PAY-1").ok, true);
  const saved = structuredClone(h.context.billingJob_("REQ-1").squareBilling);
  assert.equal(saved.balanceOutcome, "REFUND_REVIEW");
  assert.equal(saved.refundedCents, 1000);

  h.provider.payments["PAY-1"] = olderPayment;
  assert.match(h.action("reconcileBilling").error, /response is invalid/);
  assert.equal(h.webhook("OLDER-NOTIFICATION", "payment", "PAY-1").ok, false);
  h.provider.payments["PAY-1"] = { ...refundedPayment, status: "PENDING", updated_at: "2026-12-07T07:01:00-05:00" };
  assert.match(h.action("reconcileBilling").error, /response is invalid/);
  h.provider.payments["PAY-1"] = { ...olderPayment, updated_at: "2026-12-07T12:02:00Z" };
  assert.match(h.action("reconcileBilling").error, /response is invalid/);
  const persisted = structuredClone(h.context.billingJob_("REQ-1").squareBilling);
  assert.equal(persisted.lastError, "Square billing response is invalid.");
  assert.deepEqual({ ...persisted, lastError: saved.lastError, lastAttemptAt: saved.lastAttemptAt }, saved);

  h.provider.payments["PAY-1"] = refundedPayment;
  assert.equal(h.webhook("OLDER-NOTIFICATION", "payment", "PAY-1").ok, true);
  assert.equal(h.context.billingJob_("REQ-1").squareBilling.refundedCents, 1000);
});

test("authenticated reconciliation and signed webhook retry, duplicate and older delivery preserve current evidence", async () => {
  const { default: jobsHandler } = await import("../api/jobs.js");
  const { default: webhookHandler } = await import("../api/square-webhook.js");
  const { default: sessionHandler } = await import("./helpers/legacy-session.js");
  const { createHmac } = await import("node:crypto");
  const { Readable } = await import("node:stream");
  const h = billingHarness();
  const environment = {
    DASHBOARD_APPS_SCRIPT_URL: "https://script.google.com/macros/s/synthetic/exec", DASHBOARD_API_TOKEN: h.properties.DASHBOARD_API_TOKEN,
    DASHBOARD_SESSION_SECRET: "synthetic-session-secret-at-least-32-characters", DASHBOARD_PASSPHRASE: "synthetic-operator-passphrase",
    SQUARE_ENVIRONMENT: "sandbox", SQUARE_SANDBOX_MERCHANT_ID: "MERCHANT-1", SQUARE_WEBHOOK_TOKEN: h.properties.SQUARE_WEBHOOK_TOKEN,
    SQUARE_WEBHOOK_SIGNATURE_KEY: "synthetic-signing-key", SQUARE_WEBHOOK_NOTIFICATION_URL: "https://dashboard.example/api/square-webhook",
  };
  const previous = Object.fromEntries(Object.keys(environment).map(key => [key, process.env[key]])), originalFetch = globalThis.fetch;
  const response = () => ({ headers: {}, code: 200, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });
  try {
    Object.assign(process.env, environment);
    let scriptDenied = false;
    globalThis.fetch = async (_url, options) => scriptDenied ? { ok: false, status: 403 } : ({
      ok: true, json: async () => JSON.parse(h.context.doPost({ postData: { contents: rebase(options.body, Date.parse(h.state.now)) } }).text),
    });
    const headers = { "content-type": "application/json", origin: "https://dashboard.example", host: "dashboard.example" }, login = response();
    await sessionHandler({ method: "POST", headers, body: { passphrase: environment.DASHBOARD_PASSPHRASE } }, login);
    headers.cookie = login.headers["set-cookie"].split(";")[0];
    const created = [response(), response()];
    await Promise.all(created.map(res => jobsHandler({ method: "POST", headers, body: { action: "createBilling", requestId: "REQ-1" } }, res)));
    for (const res of created) { assert.equal(res.code, 200); assert.equal(res.body.job.squareBilling.status, "UNPAID"); }
    const signedDelivery = (eventId, createdAt, type, status) => {
      const raw = Buffer.from(JSON.stringify({ event_id: eventId, created_at: createdAt, merchant_id: "MERCHANT-1", type,
        data: { id: "inv:INVOICE-1", object: { invoice: { status } } } }));
      const signature = createHmac("sha256", environment.SQUARE_WEBHOOK_SIGNATURE_KEY).update(environment.SQUARE_WEBHOOK_NOTIFICATION_URL).update(raw).digest("base64");
      return async () => {
        const req = Readable.from([raw]); req.method = "POST"; req.headers = { "x-square-hmacsha256-signature": signature };
        const res = response();
        await webhookHandler(req, res);
        return res;
      };
    };
    const older = signedDelivery("EVENT-OLDER", "2026-12-07T11:59:00Z", "invoice.published", "UNPAID");
    const newer = signedDelivery("EVENT-INTEGRATED", "2026-12-07T12:00:00Z", "invoice.payment_made", "PAID");
    h.settle(10000, 40000);
    h.provider.invoice.version++;
    h.provider.failAt = "invoices/inv:INVOICE-1";
    const beforeFailure = JSON.stringify(h.sheets.Jobs.cells);
    scriptDenied = true;
    assert.equal((await newer()).code, 503);
    assert.equal(JSON.stringify(h.sheets.Jobs.cells), beforeFailure);
    scriptDenied = false;
    assert.equal((await newer()).code, 503);
    assert.equal(JSON.stringify(h.sheets.Jobs.cells), beforeFailure);
    h.provider.failAt = "";
    const reconcile = response();
    const [recovered, duplicate] = await Promise.all([
      newer(), newer(),
      jobsHandler({ method: "POST", headers, body: { action: "reconcileBilling", requestId: "REQ-1" } }, reconcile),
    ]);
    assert.equal(recovered.code, 200);
    assert.equal(duplicate.code, 200);
    assert.equal(reconcile.code, 200);
    assert.deepEqual(Array.from(h.context.billingJob_("REQ-1").squareBilling.eventIds), ["EVENT-INTEGRATED"]);
    assert.equal((await older()).code, 200);
    const reloaded = response(); await jobsHandler({ method: "GET", headers }, reloaded);
    assert.equal(reloaded.code, 200);
    const evidence = reloaded.body.jobs[0].squareBilling;
    assert.equal(evidence.balanceOutcome, "VERIFIED");
    assert.equal(evidence.cardPaidCents, 50000);
    assert.equal(evidence.invoiceVersion, h.provider.invoice.version);
    assert.equal(evidence.eventIds, undefined);
    assert.equal(evidence.intent.key, undefined);
    assert.deepEqual(Array.from(h.context.billingJob_("REQ-1").squareBilling.eventIds), ["EVENT-INTEGRATED", "EVENT-OLDER"]);
    assert.deepEqual(h.provider.created, { customers: 1, orders: 1, invoices: 1, publish: 1 });
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});

test("signed-in financial edits are rejected before and after invoice creation while notes still save", async (t) => {
  const h = billingHarness();
  const env = {
    DASHBOARD_PASSPHRASE: "synthetic-test-passphrase-only",
    DASHBOARD_SESSION_SECRET: "synthetic-session-secret-long-enough-for-testing",
    DASHBOARD_APPS_SCRIPT_URL: "https://script.google.com/macros/s/synthetic/exec",
    DASHBOARD_API_TOKEN: h.properties.DASHBOARD_API_TOKEN,
  };
  const oldEnv = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of Object.entries(oldEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const headers = { "content-type": "application/json", origin: "https://dashboard.example", host: "dashboard.example" };
  const login = gatewayResponse();
  await sessionHandler({ method: "POST", headers, body: { passphrase: env.DASHBOARD_PASSPHRASE } }, login);
  assert.equal(login.code, 200);
  headers.cookie = login.headers["set-cookie"].split(";")[0];
  t.mock.method(globalThis, "fetch", async (_url, options) => ({
    ok: true,
    json: async () => JSON.parse(h.context.doPost({ postData: { contents: rebase(options.body, Date.parse(h.state.now)) } }).text),
  }));
  async function post(action, patch = {}) {
    const res = gatewayResponse();
    await jobsHandler({ method: "POST", headers, body: { action, requestId: "REQ-1", ...patch } }, res);
    return res;
  }

  h.provider.failAt = "invoices";
  assert.equal((await post("createBilling")).code, 502);
  const intent = JSON.stringify(h.context.billingJob_("REQ-1").squareBilling.intent);
  assert.ok(intent);
  assert.equal(h.context.billingJob_("REQ-1").squareBilling.invoiceId, undefined);
  assert.equal(h.provider.created.invoices, 0);
  for (const stage of ["intent only", "published"]) {
    if (stage === "published") {
      h.provider.failAt = "";
      const created = await post("createBilling");
      assert.equal(created.code, 200);
      assert.equal(created.body.job.squareBilling.invoiceId, "inv:INVOICE-1");
    }
    const before = JSON.stringify([h.sheets.Jobs.cells, h.sheets.Sheet1.cells]);
    const providerCalls = h.state.calls.length;
    for (const patch of [{ quoteTotal: 600 }, { depositAmount: 200 }, { quoteTotal: null, depositAmount: null }, { depositAmount: 200, operatorNotes: "Do not save" }]) {
      const denied = await post("updateBooking", patch);
      assert.equal(denied.code, 409, stage);
      assert.match(denied.body.error, /amounts are locked/);
    }
    assert.equal((await post("sendDeposit", { quoteTotal: 600, depositAmount: 200, balanceDue: 400 })).code, 409);
    assert.equal((await post("updateBooking", { balanceDue: 1 })).code, 400);
    assert.equal(h.state.calls.length, providerCalls);
    assert.equal(JSON.stringify([h.sheets.Jobs.cells, h.sheets.Sheet1.cells]), before);
    const allowed = await post("updateBooking", { operatorNotes: `Allowed while ${stage}` });
    assert.equal(allowed.code, 200);
    const saved = h.context.billingJob_("REQ-1");
    assert.equal(saved.operatorNotes, `Allowed while ${stage}`);
    assert.deepEqual([saved.quoteTotal, saved.depositAmount, saved.balanceDue], [500, 100, 400]);
    assert.equal(JSON.stringify(saved.squareBilling.intent), intent);
  }
});

test("independently appended billing columns survive later booking saves without relabeling other rows", () => {
  const h = billingHarness(); assertOk(h.action());
  const headers = [...h.sheets.Jobs.cells[0]], values = [...h.sheets.Jobs.cells[1]];
  const second = [...values]; second[headers.indexOf("requestId")] = "REQ-2"; second[headers.indexOf("jobId")] = "JOB-2";
  // A second job must not inherit the first booking's provider identity.
  second[headers.indexOf("squareBilling")] = "";
  h.sheets.Jobs.cells.push(second);
  const job = h.context.billingJob_("REQ-1"); job.operatorNotes = "Synthetic note after billing";
  h.context.saveJobRecord_(job);
  assert.deepEqual(h.sheets.Jobs.cells[0].slice(0, headers.length), headers);
  assert.deepEqual(h.sheets.Jobs.cells[2], second);
  assert.equal(h.context.billingJob_("REQ-1").squareBilling.invoiceId, "inv:INVOICE-1");
  assert.equal(h.context.billingJob_("REQ-1").operatorNotes, "Synthetic note after billing");
});

test("provider rejection reports the creation stage, HTTP status and safe code without leaking provider details", () => {
  for (const [path, operation] of [["customers", "CREATE_CUSTOMER"], ["orders", "CREATE_ORDER"], ["invoices", "CREATE_INVOICE"], ["invoices/inv:INVOICE-1/publish", "PUBLISH_INVOICE"]]) {
    const h = billingHarness(), respond = h.state.respond;
    h.state.respond = (url, options) => decodeURIComponent(url.split("/v2/")[1]) === path
      ? { getResponseCode: () => 403, getContentText: () => JSON.stringify({ errors: [{ code: "INSUFFICIENT_SCOPES", detail: "private-token-and-customer@example.invalid", field: "private-field" }] }) }
      : respond(url, options);
    const result = h.action();
    assert.equal(result.error, `Square billing provider request failed: ${operation} / HTTP 403 / INSUFFICIENT_SCOPES.`);
    assert.equal(h.context.billingJob_("REQ-1").squareBilling.lastError, result.error);
    assert.equal(JSON.stringify(result).includes("private"), false);
    assert.equal(h.state.acquired, h.state.released);
  }
});

test("unknown provider errors, malformed bodies and script/network exceptions yield only bounded diagnostics", () => {
  for (const [respond, expected] of [
    [() => ({ getResponseCode: () => 400, getContentText: () => JSON.stringify({ errors: [{ code: "PRIVATE_SECRET", detail: "private customer" }] }) }), "HTTP 400 / PROVIDER_REJECTED"],
    [() => ({ getResponseCode: () => 500, getContentText: () => "private html response" }), "HTTP 500 / MALFORMED_RESPONSE"],
    [() => { throw Error("private authorization exception and credential"); }, "HTTP UNAVAILABLE / TRANSPORT_ERROR"],
  ]) {
    const h = billingHarness(), original = h.state.respond;
    h.state.respond = (url, options) => url.endsWith("/customers") ? respond(url, options) : original(url, options);
    const result = h.action();
    assert.equal(result.error, `Square billing provider request failed: CREATE_CUSTOMER / ${expected}.`);
    assert.equal(JSON.stringify(result).includes("private"), false);
    assert.equal(JSON.stringify(result).includes("PRIVATE_SECRET"), false);
  }
});

test("read-only connection diagnostic checks the configured Canadian location and never logs tokens or provider IDs", () => {
  for (const locationFound of [true, false]) {
    const h = billingHarness(), logs = [];
    h.context.Logger = { log: message => logs.push(message) };
    h.context.UrlFetchApp.fetch = (url, options) => {
      assert.equal(url, "https://connect.squareupsandbox.com/v2/locations");
      assert.equal(options.method, "get");
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ locations: [{ id: locationFound ? "LOCATION-1" : "OTHER", merchant_id: "PRIVATE-MERCHANT", currency: "CAD", country: "CA" }] }) };
    };
    const before = JSON.stringify(h.sheets);
    const result = h.context.diagnoseSquareSandboxConnection();
    assert.equal(result.ok, locationFound);
    assert.equal(result.squareReached, true);
    assert.equal(result.configuredLocationFound, locationFound);
    assert.equal(JSON.stringify(h.sheets), before);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].includes("PRIVATE-MERCHANT"), false);
    assert.equal(logs[0].includes("LOCATION-1"), false);
    assert.equal(logs[0].includes(h.properties.SQUARE_SANDBOX_ACCESS_TOKEN), false);
  }
  const h = billingHarness(), logs = [];
  h.context.Logger = { log: value => logs.push(value) };
  h.context.UrlFetchApp.fetch = () => { throw Error("You do not have permission to call UrlFetchApp.fetch. Required permissions: private diagnostic information"); };
  const result = h.context.diagnoseSquareSandboxConnection();
  assert.equal(result.error, "Square billing provider request failed: LIST_LOCATIONS / HTTP UNAVAILABLE / SCRIPT_AUTHORIZATION_REQUIRED.");
  assert.equal(logs[0].includes("private diagnostic"), false);
});

test("missing Google consent escapes the diagnostic catch before any Square request", () => {
  const h = billingHarness(), logs = [];
  h.context.Logger = { log: message => logs.push(message) };
  h.state.authorizationRequired = true;
  assert.throws(() => h.context.diagnoseSquareSandboxConnection(), /Synthetic Google consent prompt/);
  assert.deepEqual(h.state.requiredScopes, ["https://www.googleapis.com/auth/script.external_request"]);
  assert.equal(h.state.calls.length, 0);
  assert.equal(logs.length, 0);
});

function legacyDateHarness() {
  const h = billingHarness();
  h.state.now = "2026-12-08T01:44:00Z"; // Dec 7 evening in Toronto.
  h.provider.failAt = "invoices";
  assert.equal(h.action().ok, false);
  const job = h.context.billingJob_("REQ-1"), state = job.squareBilling;
  state.intent.depositDueDate = "2026-12-07";
  state.intent.balanceDueDate = "2026-12-12";
  delete state.intent.locationTimezone;
  h.context.saveBilling_(job, state);
  h.provider.failAt = "";
  return h;
}

test("new invoice dates cover the UTC rollover while preserving Toronto booking wall date", () => {
  const h = billingHarness(); h.state.now = "2026-12-08T01:44:00Z";
  const headers = h.sheets.Jobs.cells[0]; h.sheets.Jobs.cells[1][headers.indexOf("preferredDate")] = "2026-12-12";
  h.provider.minimumDueDate = "2026-12-08";
  const job = assertOk(h.action());
  assert.equal(job.squareBilling.intent.depositDueDate, "2026-12-08");
  assert.equal(job.squareBilling.intent.balanceDueDate, "2026-12-12");
  assert.equal(job.squareBilling.intent.locationTimezone, "America/Toronto");
  assert.equal(job.preferredDate, "2026-12-12");
  assert.equal(h.provider.dateRejections || 0, 0);
});

test("invoice date floor also respects a seller location ahead of UTC", () => {
  const h = billingHarness(); h.provider.location.timezone = "Pacific/Auckland";
  h.provider.minimumDueDate = "2026-12-08";
  const job = assertOk(h.action());
  assert.equal(job.squareBilling.intent.depositDueDate, "2026-12-08");
  assert.equal(job.squareBilling.intent.balanceDueDate, "2026-12-08");
});

test("explicit due-date rejection safely corrects a legacy invoice payload without recreating customer or order", () => {
  const h = legacyDateHarness(); h.provider.minimumDueDate = "2026-12-08";
  const before = h.context.billingJob_("REQ-1").squareBilling;
  const job = assertOk(h.action());
  const state = job.squareBilling;
  assert.equal(h.provider.dateRejections, 1);
  assert.equal(state.intent.key, before.intent.key);
  assert.equal(state.intent.invoiceDateRevision, 1);
  assert.equal(state.intent.depositDueDate, "2026-12-08");
  assert.equal(state.intent.balanceDueDate, "2026-12-12");
  assert.equal(state.invoiceDateCorrection.previousDepositDueDate, "2026-12-07");
  assert.equal(state.customerId, before.customerId); assert.equal(state.orderId, before.orderId);
  assert.deepEqual(h.provider.created, { customers: 1, orders: 1, invoices: 1, publish: 1 });
  assertOk(h.action());
  assert.deepEqual(h.provider.created, { customers: 1, orders: 1, invoices: 1, publish: 1 });
});

test("corrected invoice request is durably saved and repeats the same revised key after a lost response", () => {
  for (const scenario of ["lost-response", "dropped-save"]) {
    const h = legacyDateHarness(); h.provider.minimumDueDate = "2026-12-08";
    if (scenario === "lost-response") h.provider.loseAt = "invoices";
    else {
      const respond = h.state.respond;
      h.state.respond = (url, options) => {
        const result = respond(url, options);
        if (url.endsWith("/locations") && h.provider.dateRejections) h.sheets.Jobs.dropSave = true;
        return result;
      };
    }
    assert.equal(h.action().ok, false);
    if (scenario === "dropped-save") {
      assert.equal(h.provider.created.invoices, 0);
      assert.equal(h.context.billingJob_("REQ-1").squareBilling.intent.invoiceDateRevision, undefined);
      h.sheets.Jobs.dropSave = false;
      // Stop injecting the failure on the next read.
      const respond = h.state.respond;
      h.state.respond = (url, options) => { const result = respond(url, options); h.sheets.Jobs.dropSave = false; return result; };
    }
    assertOk(h.action());
    assert.deepEqual(h.provider.created, { customers: 1, orders: 1, invoices: 1, publish: 1 });
  }
});

test("unrelated invoice BAD_REQUEST and transport failures never rotate keys or change persisted dates", () => {
  for (const failure of ["BAD_REQUEST", "TRANSPORT_ERROR"]) {
    const h = legacyDateHarness(), original = h.state.respond;
    const before = JSON.stringify(h.context.billingJob_("REQ-1").squareBilling.intent);
    h.state.respond = (url, options) => {
      if (!url.endsWith("/invoices")) return original(url, options);
      if (failure === "TRANSPORT_ERROR") throw Error("lost reply with unknown result");
      return { getResponseCode: () => 400, getContentText: () => JSON.stringify({ errors: [{ code: "BAD_REQUEST", field: "invoice.payment_requests", detail: "Another invalid setting" }] }) };
    };
    assert.equal(h.action().ok, false);
    assert.equal(JSON.stringify(h.context.billingJob_("REQ-1").squareBilling.intent), before);
    assert.equal(h.context.billingJob_("REQ-1").squareBilling.invoiceDateCorrection, undefined);
  }
});

test("date validation recovery is bounded to one revision and stops if Square still rejects the corrected dates", () => {
  const h = legacyDateHarness(); h.provider.minimumDueDate = "2026-12-09";
  assert.equal(h.action().ok, false);
  assert.equal(h.provider.dateRejections, 2);
  assert.equal(h.context.billingJob_("REQ-1").squareBilling.intent.invoiceDateRevision, 1);
  assert.equal(h.action().ok, false);
  assert.equal(h.provider.dateRejections, 3);
  assert.equal(h.context.billingJob_("REQ-1").squareBilling.intent.invoiceDateRevision, 1);
  assert.deepEqual(h.provider.created, { customers: 1, orders: 1, invoices: 0, publish: 0 });
});

function expireIntent(h) {
  const job = h.context.billingJob_("REQ-1"), state = job.squareBilling;
  state.intent.createdAt = "2020-01-01T00:00:00Z";
  h.context.saveBilling_(job, state);
}

test("expired original invoice attempt checks Square then repairs dates on the same order", () => {
  const h = legacyDateHarness(); expireIntent(h); h.provider.minimumDueDate = "2026-12-08";
  const before = h.context.billingJob_("REQ-1").squareBilling;
  const job = assertOk(h.action());
  assert.equal(job.squareBilling.orderRecovery.existingInvoiceFound, false);
  assert.equal(job.squareBilling.orderRecovery.pagesChecked, 1);
  assert.equal(job.squareBilling.intent.createdAt, before.intent.createdAt);
  assert.equal(job.squareBilling.intent.key, before.intent.key);
  assert.equal(job.squareBilling.intent.invoiceDateRevision, 1);
  assert.equal(job.squareBilling.customerId, before.customerId);
  assert.equal(job.squareBilling.orderId, before.orderId);
  assert.deepEqual(h.provider.created, { customers: 1, orders: 1, invoices: 1, publish: 1 });
});

test("recovery scans subsequent invoice pages before associating the saved order", () => {
  const h = billingHarness(); h.provider.loseAt = "invoices";
  assert.equal(h.action().ok, false); expireIntent(h);
  h.provider.listPages = {
    "": { invoices: [{ id: "inv:UNRELATED", order_id: "ORDER-OTHER", location_id: "LOCATION-1" }], cursor: "PAGE-2" },
    "PAGE-2": { invoices: [h.provider.invoice] },
  };
  const job = assertOk(h.action());
  assert.equal(job.squareBilling.orderRecovery.pagesChecked, 2);
  assert.equal(job.squareBilling.orderRecovery.existingInvoiceFound, true);
  assert.deepEqual(h.provider.created, { customers: 1, orders: 1, invoices: 1, publish: 1 });
});

test("missing durable IDs, wrong order, failed search and incomplete pagination never permit stale creation", () => {
  const missing = billingHarness(); missing.provider.loseAt = "customers";
  assert.equal(missing.action().ok, false); expireIntent(missing);
  assert.match(missing.action().error, /manual recovery/);
  assert.deepEqual(missing.provider.created, { customers: 1, orders: 0, invoices: 0, publish: 0 });
  for (const alter of [
    h => { h.provider.order.reference_id = "OTHER"; },
    h => { h.provider.order.customer_id = "OTHER"; },
    h => { h.provider.order.state = "CANCELED"; },
    h => { h.provider.order.tenders = [{ id: "ALREADY-PAID" }]; },
    h => { h.provider.listPages = { "": { invoices: [], cursor: "LOOP" }, LOOP: { invoices: [], cursor: "LOOP" } }; },
    h => { h.provider.listPages = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [i === 0 ? "" : `PAGE-${i}`, { invoices: [], cursor: `PAGE-${i + 1}` }])); },
    h => { const original = h.state.respond; h.state.respond = (url, options) => { if (url.includes("/invoices?")) throw Error("provider search unavailable"); return original(url, options); }; },
  ]) {
    const h = legacyDateHarness(); expireIntent(h); alter(h);
    const before = structuredClone(h.provider.created);
    assert.equal(h.action().ok, false);
    assert.deepEqual(h.provider.created, before);
  }
});

test("stale recovery must pass Sheet readback before an invoice can be created", () => {
  const h = legacyDateHarness(); expireIntent(h);
  const original = h.state.respond;
  h.state.respond = (url, options) => {
    const result = original(url, options);
    if (url.includes("/invoices?")) h.sheets.Jobs.dropSave = true;
    return result;
  };
  assert.match(h.action().error, /save is uncertain/);
  assert.equal(h.provider.created.invoices, 0);
  assert.equal(h.context.billingJob_("REQ-1").squareBilling.orderRecovery, undefined);
});

test("unknown invoice response during expired recovery is recovered from Square without creating another invoice", () => {
  const h = legacyDateHarness(); expireIntent(h); h.provider.minimumDueDate = "2026-12-08";
  h.provider.loseAt = "invoices";
  assert.equal(h.action().ok, false);
  assert.equal(h.provider.created.invoices, 1);
  const job = assertOk(h.action());
  assert.equal(job.squareBilling.orderRecovery.existingInvoiceFound, true);
  assert.equal(job.squareBilling.intent.invoiceDateRevision, 1);
  assert.deepEqual(h.provider.created, { customers: 1, orders: 1, invoices: 1, publish: 1 });
});

test("a recovered invoice with wrong recipient or amounts cannot be associated or replaced", () => {
  for (const mutate of [
    h => { h.provider.invoice.primary_recipient.customer_id = "OTHER"; },
    h => { h.provider.invoice.payment_requests[0].computed_amount_money.amount = 1; },
  ]) {
    const h = billingHarness(); h.provider.loseAt = "invoices";
    assert.equal(h.action().ok, false); expireIntent(h); mutate(h);
    assert.equal(h.action().ok, false);
    assert.equal(h.context.billingJob_("REQ-1").squareBilling.invoiceId, undefined);
    assert.equal(h.provider.created.invoices, 1);
    assert.equal(h.provider.created.publish, 0);
  }
});

function terminalFixture(h, target) {
  const source = target === "LOST" ? "DEPOSIT_SENT" : "CONFIRMED";
  for (const sheet of Object.values(h.sheets)) {
    const index = sheet.cells[0].findIndex(name => name.toLowerCase() === "status");
    sheet.cells[1][index] = source;
  }
  Object.assign(h.properties, { LEAD_CALENDAR_ID: "lead", JOBS_CALENDAR_ID: "jobs" });
  const events = {
    lead: { id: "lead-event", description: "Request ID: REQ-1", status: "confirmed", deleted: 0 },
    jobs: { id: "jobs-event", description: "DWAP-Request-ID: REQ-1", status: "confirmed", deleted: 0 },
  };
  const unrelated = { id: "other-event", description: "DWAP-Request-ID: OTHER", status: "confirmed", deleted: 0 };
  let fails = true;
  let calendarCalls = 0;
  h.context.Calendar = { Events: { list(calendar, { iCalUID }) {
    calendarCalls++;
    const event = events[calendar];
    return { items: event.id === iCalUID ? [{ status: event.status }] : [] };
  } } };
  h.context.CalendarApp = { getCalendarById(calendar) {
    calendarCalls++;
    return { getEventById(id) {
      const event = id === unrelated.id ? unrelated : events[calendar];
      if (id !== event.id) return null;
      return { getId: () => event.id, getDescription: () => event.description, deleteEvent() {
        if (fails && event === events.jobs) {
          fails = false;
          throw new Error("Synthetic Calendar deletion interruption");
        }
        event.status = "cancelled";
        event.deleted++;
      } };
    } };
  } };
  const terminal = {
    action: target === "LOST" ? "markLost" : "cancelBooking",
    reasonCode: target === "LOST" ? "PRICE" : "CUSTOMER_REQUEST",
    reasonNote: "Synthetic operator decision",
  };
  assert.match(h.action(terminal.action, terminal).error, /Synthetic Calendar deletion interruption/);
  const stored = h.context.billingJob_("REQ-1");
  assert.equal(stored.status, source);
  assert.equal(stored.terminalState.pending.target, target);
  assert.match(stored.terminalState.pending.actor, /^operator:[0-9a-f-]{36}$/, "new intents name the verified operator, not the legacy shared session");
  return { ...h, terminal, events, unrelated, calendarCalls: () => calendarCalls };
}

function gatewayResponse() {
  return {
    headers: {}, code: 200,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test("interrupted LOST and CANCELLED protect both authenticated boundaries and retry identically", async (t) => {
  const headers = { "content-type": "application/json", host: "dashboard.example", origin: "https://dashboard.example" };
  for (const [target, billing] of [
    ["LOST", "none"], ["CANCELLED", "none"], ["LOST", "intent"], ["CANCELLED", "draft"],
    ["LOST", "invoice"], ["CANCELLED", "invoice"],
  ]) {
    await t.test(`${target} with ${billing}`, async (t) => {
      const h = billingHarness();
      if (billing === "intent" || billing === "draft") {
        h.provider.failAt = billing === "intent" ? "invoices" : "invoices/inv:INVOICE-1/publish";
        assert.equal(h.action().ok, false);
        h.provider.failAt = "";
        assert.ok(h.context.billingJob_("REQ-1").squareBilling.intent);
        assert.equal(Boolean(h.context.billingJob_("REQ-1").squareBilling.invoiceId), billing === "draft");
        if (billing === "draft") assert.equal(h.provider.invoice.status, "DRAFT");
      } else if (billing === "invoice") {
        assertOk(h.action());
        h.settle(10000);
        assertOk(h.action("reconcileBilling"));
      }
      const f = terminalFixture(h, target);
      const env = {
        DASHBOARD_PASSPHRASE: "synthetic-test-passphrase-only",
        DASHBOARD_SESSION_SECRET: "synthetic-session-secret-long-enough-for-testing",
        DASHBOARD_APPS_SCRIPT_URL: "https://script.google.com/macros/s/synthetic/exec",
        DASHBOARD_API_TOKEN: h.properties.DASHBOARD_API_TOKEN,
      };
      const oldEnv = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
      Object.assign(process.env, env);
      t.after(() => {
        for (const [key, value] of Object.entries(oldEnv)) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      });
      const login = gatewayResponse();
      await sessionHandler({ method: "POST", headers, body: { passphrase: env.DASHBOARD_PASSPHRASE } }, login);
      const cookie = login.headers["set-cookie"].split(";")[0];
      const upstream = t.mock.method(globalThis, "fetch", async (_url, options) => ({
        ok: true,
        json: async () => JSON.parse(h.context.doPost({ postData: { contents: rebase(options.body, Date.parse(h.state.now)) } }).text),
      }));
      const api = async (body) => {
        const res = gatewayResponse();
        await jobsHandler({ method: "POST", headers: { ...headers, cookie }, body: { requestId: "REQ-1", ...body } }, res);
        return res;
      };

      const blocked = [
        { action: "createBilling" },
        { action: "linkBilling", invoiceId: "inv:INVOICE-1" },
        { action: "updateBooking", quoteTotal: 501, operatorNotes: "Do not save" },
        { action: "sendDeposit", quoteTotal: 500, depositAmount: 100, balanceDue: 400 },
        { action: "confirmBooking" },
        { action: "completeJob", actualDurationHours: 2 },
        { action: "communication", operation: "approve", kind: "QUOTE_DEPOSIT", channel: "EMAIL", language: "en", policyConfirmed: true },
        { action: "communication", operation: "resolve", messageId: "message-1", deliveryStatus: "SENT" },
        { ...f.terminal, reasonNote: "Different reason" },
        { ...f.terminal, action: "correctTerminalReason" },
        target === "LOST"
          ? { action: "cancelBooking", reasonCode: "CUSTOMER_REQUEST", reasonNote: "Different transition" }
          : { action: "markLost", reasonCode: "PRICE", reasonNote: "Different transition" },
      ];
      if (billing === "none") blocked.push({ action: "verifyDeposit", paymentId: "PAY-1" });
      if (billing === "none" || billing === "intent") blocked.push({ action: "reconcileBilling" });
      const sheets = JSON.stringify(h.sheets);
      const calendars = structuredClone(f.events);
      const sideEffects = [h.state.calls.length, f.calendarCalls()];
      for (const body of blocked) {
        const result = h.action(body.action, body);
        assert.equal(result.ok, false, body.action);
        assert.match(result.error, /Terminal (?:transition|intent)|Cannot correct terminal reason|requires an associated invoice/, body.action);
        const response = await api(body);
        assert.equal(response.code, 409, body.action);
        assert.equal(response.body.error, result.error);
      }
      assert.equal(upstream.mock.callCount(), blocked.length);
      assert.equal(JSON.stringify(h.sheets), sheets);
      assert.deepEqual(f.events, calendars);
      assert.deepEqual([h.state.calls.length, f.calendarCalls()], sideEffects);

      if (billing === "invoice" || billing === "draft") {
        const beforeReconcile = JSON.stringify(h.sheets.Sheet1);
        const reconciliation = await api({ action: "reconcileBilling" });
        assert.equal(reconciliation.code, 200);
        assert.equal(reconciliation.body.job.squareBilling.status, billing === "draft" ? "DRAFT" : "PARTIALLY_PAID");
        assert.equal(reconciliation.body.job.terminalState.pending.target, target);
        assert.equal(JSON.stringify(h.sheets.Sheet1), beforeReconcile);
        assert.equal(f.calendarCalls(), sideEffects[1]);
        assert.ok(h.state.calls.slice(sideEffects[0]).every(call => call.options.method === "get"));
        if (billing === "invoice") {
          const priorPayments = structuredClone(reconciliation.body.job.squareBilling.payments);
          assert.equal(h.webhook("PENDING-TERMINAL-WEBHOOK").processed, true);
          assert.equal(h.context.billingJob_("REQ-1").terminalState.pending.target, target);
          assert.deepEqual(JSON.parse(JSON.stringify(h.context.billingJob_("REQ-1").squareBilling.payments)), priorPayments);
        }
      }

      const beforeRetry = JSON.parse(JSON.stringify(h.context.billingJob_("REQ-1")));
      const squareCalls = h.state.calls.length;
      if (billing === "invoice") {
        h.sheets.Jobs.dropSave = true;
        assert.match(h.action(f.terminal.action, f.terminal).error, /Terminal status save is uncertain/);
        h.sheets.Jobs.dropSave = false;
        assert.equal(h.sheets.Sheet1.cells[1][h.sheets.Sheet1.cells[0].indexOf("Status")], target);
        assert.deepEqual(JSON.parse(JSON.stringify(h.context.billingJob_("REQ-1"))), beforeRetry);
        assert.deepEqual(Object.values(f.events).map(event => event.deleted), [1, 1]);
        assert.equal((await api({ action: "createBilling" })).code, 409);
        assert.equal(h.state.calls.length, squareCalls);
      }
      const closed = assertOk(h.action(f.terminal.action, f.terminal));
      assert.equal(closed.status, target);
      assert.equal(h.sheets.Sheet1.cells[1][h.sheets.Sheet1.cells[0].indexOf("Status")], target);
      assert.equal(h.sheets.Jobs.cells[1][h.sheets.Jobs.cells[0].indexOf("status")], target);
      assert.equal(closed.requestId, beforeRetry.requestId);
      assert.equal(closed.calendarEventId, beforeRetry.calendarEventId);
      assert.equal(closed.leadCalendarEventId, beforeRetry.leadCalendarEventId);
      assert.equal(closed.terminalState.pending, undefined);
      assert.equal(closed.terminalState.history.length, 1);
      assert.deepEqual(closed.squareBilling, beforeRetry.squareBilling);
      assert.deepEqual(closed.communications, beforeRetry.communications);
      assert.equal(f.unrelated.deleted, 0);
      assert.deepEqual(Object.values(f.events).map(event => event.deleted), [1, 1]);
      const settledSheets = JSON.stringify(h.sheets);
      const settledCalendarCalls = f.calendarCalls();
      assert.deepEqual((await api(f.terminal)).body.job, decodeJob(closed));
      assert.equal(JSON.stringify(h.sheets), settledSheets);
      assert.equal(f.calendarCalls(), settledCalendarCalls);
      assert.equal(h.state.calls.length, squareCalls);
    });
  }
});

test("a pending terminal intent allows only a recheck of the already saved standalone payment", () => {
  const h = harness();
  const original = assertOk(h.request()).squareDepositEvidence;
  const f = terminalFixture({ ...h, action: (action, params) => h.request({ action, paymentId: undefined, ...params }) }, "CANCELLED");
  const before = h.state.calls.length;
  assert.match(h.request({ paymentId: "OTHER" }).error, /Terminal transition is pending/);
  assert.equal(h.state.calls.length, before);
  assert.deepEqual(assertOk(h.request()).squareDepositEvidence, original);
  const closed = assertOk(f.action(f.terminal.action, f.terminal));
  assert.deepEqual(closed.squareDepositEvidence, original);
});

test("the documented Square order rewrite after partial-payment cancellation can reconcile a refund", () => {
  const h = billingHarness();
  assertOk(h.action());
  h.settle(10000);
  assertOk(h.action("reconcileBilling"));
  const f = terminalFixture(h, "CANCELLED");
  assertOk(h.action(f.terminal.action, f.terminal));
  h.provider.invoice.status = "CANCELED";
  h.provider.invoice.version++;
  h.provider.order.state = "COMPLETED";
  h.provider.order.total_money = { amount: 10000, currency: "CAD" };
  h.provider.order.line_items = [{ item_type: "CUSTOM_AMOUNT", quantity: "1", total_money: h.provider.order.total_money }];
  const payment = h.provider.payments["PAY-1"];
  payment.updated_at = "2026-12-07T12:10:00Z";
  payment.refunded_money = { amount: 10000, currency: "CAD" };
  const order = h.provider.order;
  for (const patch of [
    { id: "OTHER" }, { reference_id: "OTHER" }, { location_id: "OTHER" }, { state: "OPEN" },
    { line_items: [] }, { total_money: { amount: 9999, currency: "CAD" }, line_items: [
      { item_type: "CUSTOM_AMOUNT", quantity: "1", total_money: { amount: 9999, currency: "CAD" } },
    ] },
  ]) {
    h.provider.order = { ...order, ...patch };
    assert.match(h.action("reconcileBilling").error, /identity or amounts do not match/);
    assert.equal(h.context.billingJob_("REQ-1").squareBilling.cardPaidCents, 10000);
  }
  h.provider.order = order;
  const reconciled = assertOk(h.action("reconcileBilling"));
  assert.equal(reconciled.status, "CANCELLED");
  assert.equal(reconciled.squareBilling.status, "CANCELED");
  assert.equal(reconciled.squareBilling.depositOutcome, "REFUND_REVIEW");
  assert.equal(reconciled.squareBilling.cardPaidCents, 0);
  assert.equal(reconciled.squareBilling.refundedCents, 10000);
  assert.equal(reconciled.squareBilling.intent.quoteCents, 50000);
});
