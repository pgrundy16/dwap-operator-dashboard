// A provider read plus one replaceable snapshot; never a charge or lifecycle write.
function verifySquareDeposit_(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(lockWaitMs_(20000));
  try {
    var props = PropertiesService.getScriptProperties();
    var token = props.getProperty("SQUARE_SANDBOX_ACCESS_TOKEN");
    var locationId = props.getProperty("SQUARE_SANDBOX_LOCATION_ID");
    if (props.getProperty("SQUARE_ENVIRONMENT") !== "sandbox" || !token || !locationId) {
      throw new Error("Square deposit is not configured for Sandbox.");
    }
    var spreadsheet = getDashboardSpreadsheet_();
    var intake = readSheetRows_(spreadsheet, CONFIG.bookingsSheetName);
    var rows = readSheetRows_(spreadsheet, CONFIG.jobsSheetName);
    var matches = intake.filter(function(row) { return row.requestId === payload.requestId; });
    if (matches.length !== 1 || rows.filter(function(row) { return row.requestId === payload.requestId; }).length !== 1) {
      throw new Error("Square deposit identity is missing or duplicated.");
    }
    var job = getExistingJobRecord_({ requestId: payload.requestId });
    if (job.squareBilling && job.squareBilling.intent) throw new Error("Square deposit requires invoice reconciliation.");
    var previous = job.squareDepositEvidence || {};
    if (previous.paymentId !== payload.paymentId) assertNoPendingTerminal_(job);
    if (Object.keys(previous).length && !previous.paymentId) {
      throw new Error("Stored Square deposit evidence is invalid. Reconcile manually.");
    }
    if (["DEPOSIT_SENT", "CONFIRMED", "DONE"].indexOf(job.status) === -1 &&
        !(["LOST", "CANCELLED"].indexOf(job.status) !== -1 && previous.paymentId === payload.paymentId)) {
      throw new Error("Square deposit requires a supported booking status.");
    }
    var expected = Math.round(job.depositAmount * 100);
    if (typeof job.depositAmount !== "number" || !isFinite(job.depositAmount) || expected <= 0 || expected > 10000000000 || Math.abs(job.depositAmount * 100 - expected) > 0.000001) {
      throw new Error("Square deposit requires a recorded positive deposit.");
    }
    if (previous.paymentId && previous.paymentId !== payload.paymentId) {
      throw new Error("Square deposit payment cannot be replaced.");
    }
    var payment;
    try {
      var response = UrlFetchApp.fetch("https://connect.squareupsandbox.com/v2/payments/" + encodeURIComponent(payload.paymentId), {
        method: "get", headers: { Authorization: "Bearer " + token, "Square-Version": "2026-11-18", Accept: "application/json" },
        muteHttpExceptions: true, followRedirects: false,
      });
      if (response.getResponseCode() !== 200) throw new Error("lookup");
      payment = JSON.parse(response.getContentText()).payment;
    } catch (error) {
      throw new Error("Square deposit lookup failed; retry verification.");
    }
    if (!payment || payment.id !== payload.paymentId || payment.reference_id !== job.requestId || payment.location_id !== locationId || payment.source_type !== "CARD" || !payment.amount_money || payment.amount_money.currency !== "CAD") {
      throw new Error("Square deposit payment does not match this request.");
    }
    var amount = payment.amount_money.amount;
    var refund = payment.refunded_money ? payment.refunded_money.amount : 0;
    var statuses = ["APPROVED", "PENDING", "COMPLETED", "CANCELED", "FAILED"];
    if (payment.refunded_money === null || !Number.isSafeInteger(amount) || amount <= 0 || amount > 10000000000 || !Number.isSafeInteger(refund) || refund < 0 || refund > amount ||
        (payment.refunded_money && payment.refunded_money.currency !== "CAD") ||
        (payment.refund_ids !== undefined && (!Array.isArray(payment.refund_ids) || payment.refund_ids.some(function(id) { return typeof id !== "string"; }))) ||
        statuses.indexOf(payment.status) === -1 || !DashboardContracts.instant(payment.updated_at) ||
        [payment.customer_id, payment.order_id].some(function(id) { return id !== undefined && (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,192}$/.test(id)); })) {
      throw new Error("Square deposit response was invalid.");
    }
    var outcome = payment.status === "APPROVED" || payment.status === "PENDING" ? "PENDING" : payment.status;
    if (refund > 0 || (payment.refund_ids || []).length) outcome = "REFUND_REVIEW";
    else if (payment.status === "COMPLETED") outcome = amount < expected ? "PARTIAL" : amount > expected ? "AMOUNT_MISMATCH" : "VERIFIED";
    var evidence = {
      schemaVersion: 1, source: "square", environment: "sandbox", requestId: job.requestId,
      paymentId: payment.id, locationId: payment.location_id, customerId: payment.customer_id || "", orderId: payment.order_id || "",
      status: payment.status, outcome: outcome, currency: "CAD", amountCents: amount, refundedCents: refund,
      expectedDepositCents: expected, squareUpdatedAt: payment.updated_at, checkedAt: nowIso_(),
    };
    if (previous.paymentId) {
      var priorTime = Date.parse(previous.squareUpdatedAt);
      var nextTime = Date.parse(evidence.squareUpdatedAt);
      if (!isFinite(priorTime) || nextTime < priorTime || previous.requestId !== job.requestId) {
        throw new Error("Square deposit observation is stale or invalid. Reconcile manually.");
      }
      if (nextTime === priorTime) {
        var identical = Object.keys(evidence).every(function(key) {
          return key === "checkedAt" || key === "squareUpdatedAt" || previous[key] === evidence[key];
        });
        if (!identical) throw new Error("Square deposit observations conflict. Reconcile manually.");
        return job;
      }
    }
    try {
      saveSquareDepositEvidence_(spreadsheet, job.requestId, evidence);
      var persisted = getExistingJobRecord_({ requestId: job.requestId });
      if (JSON.stringify(persisted.squareDepositEvidence) !== JSON.stringify(evidence)) throw new Error("readback");
      return persisted;
    } catch (error) {
      throw new Error("Square deposit save could not be verified; reload and recheck.");
    }
  } finally {
    lock.releaseLock();
  }
}
