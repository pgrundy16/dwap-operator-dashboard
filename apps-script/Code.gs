var CONFIG = {
  bookingsSheetName: "Sheet1",
  jobsSheetName: "Jobs",
  doneRetentionDays: 30,
  statusDone: "DONE",
  statusConfirmed: "CONFIRMED",
  actions: {
    listJobs: "listJobs",
    sendDeposit: "sendDeposit",
    verifyDeposit: "verifyDeposit",
    confirmBooking: "confirmBooking",
    completeJob: "completeJob",
    updateBooking: "updateBooking",
    communication: "communication",
    markLost: "markLost",
    cancelBooking: "cancelBooking",
    correctTerminalReason: "correctTerminalReason",
  },
};

// Runtime configuration for a standalone Apps Script project. Values belong in
// Project Settings > Script Properties, never in source code.
function getConfig_() {
  var properties = PropertiesService.getScriptProperties();
  var config = {
    spreadsheetId: properties.getProperty("DASHBOARD_SPREADSHEET_ID"),
    leadCalendarId: properties.getProperty("LEAD_CALENDAR_ID"),
    jobsCalendarId: properties.getProperty("JOBS_CALENDAR_ID"),
    apiToken: properties.getProperty("DASHBOARD_API_TOKEN"),
  };

  return config;
}

function getDashboardSpreadsheet_() {
  var spreadsheetId = getConfig_().spreadsheetId;
  if (!spreadsheetId) throw new Error("Dashboard spreadsheet is not configured.");
  return SpreadsheetApp.openById(spreadsheetId);
}

var CANONICAL_HEADERS = [
  "jobId",
  "requestId",
  "status",
  "serviceType",
  "customerName",
  "phone",
  "email",
  "preferredDate",
  "preferredTime",
  "estimatedTimeHours",
  "helpersNeeded",
  "pickupAddress",
  "dropoffAddress",
  "stairsInvolved",
  "elevatorAtPickup",
  "elevatorAtDropoff",
  "submittedAt",
  "additionalNotes",
  "serviceDetails",
  "quoteTotal",
  "depositAmount",
  "balanceDue",
  "depositLink",
  "depositSentAt",
  "depositPaid",
  "confirmedAt",
  "completedAt",
  "actualDurationHours",
  "operatorNotes",
  "archiveOn",
  "riskFlags",
  "calendarEventId",
  "leadCalendarEventId",
  "balanceCollected",
  "squareDepositEvidence",
  "squareBilling",
  "communications",
  "terminalState",
];

var HEADER_ALIASES = {
  jobId: ["jobId", "job_id", "Job ID"],
  requestId: ["requestId", "request_id", "Request ID", "Booking ID", "bookingId", "id"],
  status: ["status", "Status"],
  serviceType: ["serviceType", "service_type", "Service Type", "Move Type"],
  customerName: ["customerName", "customer_name", "Customer Name", "Name", "Full Name"],
  phone: ["phone", "Phone", "Phone Number"],
  email: ["email", "Email", "Email Address"],
  preferredDate: ["preferredDate", "preferred_date", "Preferred Date", "Move Date", "Date"],
  preferredTime: ["preferredTime", "preferred_time", "Preferred Time", "Move Time", "Time"],
  estimatedTimeHours: ["estimatedTimeHours", "estimated_time_hours", "Estimated Time", "Estimated Hours"],
  helpersNeeded: ["helpersNeeded", "helpers_needed", "Helpers Needed", "Helpers"],
  pickupAddress: ["pickupAddress", "pickup_address", "Pickup Address", "Origin Address"],
  dropoffAddress: ["dropoffAddress", "dropoff_address", "Dropoff Address", "Destination Address"],
  stairsInvolved: ["stairsInvolved", "stairs_involved", "Stairs Involved", "Stairs"],
  elevatorAtPickup: ["elevatorAtPickup", "elevator_at_pickup", "Elevator At Pickup", "Pickup Elevator"],
  elevatorAtDropoff: ["elevatorAtDropoff", "elevator_at_dropoff", "Elevator At Dropoff", "Dropoff Elevator"],
  submittedAt: ["submittedAt", "submitted_at", "Submitted At", "Timestamp", "Created At"],
  additionalNotes: ["additionalNotes", "additional_notes", "Additional Notes", "Notes"],
  serviceDetails: ["serviceDetails", "service_details", "Service Details", "Service-Specific Fields (JSON)"],
  quoteTotal: ["quoteTotal", "quote_total", "Quote Total", "Quote"],
  depositAmount: ["depositAmount", "deposit_amount", "Deposit Amount", "Deposit"],
  balanceDue: ["balanceDue", "balance_due", "Balance Due", "Balance"],
  depositLink: ["depositLink", "deposit_link", "Deposit Link"],
  depositSentAt: ["depositSentAt", "deposit_sent_at", "Deposit Sent At"],
  depositPaid: ["depositPaid", "deposit_paid", "Deposit Paid"],
  squareDepositEvidence: ["squareDepositEvidence"],
  squareBilling: ["squareBilling"],
  communications: ["communications"],
  terminalState: ["terminalState"],
  confirmedAt: ["confirmedAt", "confirmed_at", "Confirmed At"],
  completedAt: ["completedAt", "completed_at", "Completed At"],
  actualDurationHours: ["actualDurationHours", "actual_duration_hours", "Actual Duration Hours", "Actual Hours"],
  operatorNotes: ["operatorNotes", "operator_notes", "Operator Notes"],
  archiveOn: ["archiveOn", "archive_on", "Archive On"],
  riskFlags: ["riskFlags", "risk_flags", "Risk Flags"],
  calendarEventId: ["calendarEventId", "calendar_event_id", "Jobs Calendar Event ID"],
  leadCalendarEventId: ["leadCalendarEventId", "Lead Calendar Event ID", "Booking Calendar Event ID", "Calendar Event ID"],
  balanceCollected: ["balanceCollected", "Balance Collected"],
};

function doGet(e) {
  return jsonResponse_({ ok: false, error: "Method not allowed." });
}

function doPost(e) {
  try {
    var rawBody = e && e.postData && e.postData.contents;
    if (String(rawBody || "").length > 16384 || encodeURIComponent(rawBody || "").replace(/%[0-9A-F]{2}/g, "x").length > 16384) {
      return jsonResponse_({ ok: false, error: "Request body is too large." });
    }
    var payload = JSON.parse(rawBody || "{}");
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return jsonResponse_({ ok: false, error: "A JSON object is required." });
    }

    return handleRequest_({ method: "POST", payload: payload });
  } catch (error) {
    return jsonResponse_({ ok: false, error: "Invalid JSON request." });
  }
}

function handleRequest_(request) {
  try {
    if (!request || request.method !== "POST") {
      throw new Error("Method not allowed.");
    }
    if (request.payload && request.payload.action === "squareWebhook") {
      return jsonResponse_(handleSquareWebhook_(request.payload));
    }
    assertAuthorized_(request.payload || {});

    var action = request.payload.action;
    validateDashboardPayload_(action, request.payload || {});
    if (action !== CONFIG.actions.listJobs) {
      var command = Object.assign({}, request.payload);
      delete command.token;
      if (!DashboardContracts.command(command)) throw new Error("Unsupported request field.");
    }

    if (["createBilling", "linkBilling", "reconcileBilling"].indexOf(action) !== -1) {
      return jsonResponse_({ ok: true, job: handleBilling_(request.payload) });
    }

    if (action === CONFIG.actions.verifyDeposit) {
      return jsonResponse_({ ok: true, job: verifySquareDeposit_(request.payload) });
    }

    if (action === CONFIG.actions.communication) {
      return jsonResponse_({ ok: true, job: updateCommunication_(request.payload) });
    }

    if ([CONFIG.actions.markLost, CONFIG.actions.cancelBooking, CONFIG.actions.correctTerminalReason].indexOf(action) !== -1) {
      return jsonResponse_({ ok: true, job: updateTerminalState_(request.payload) });
    }

    if (action === CONFIG.actions.listJobs) {
      var diagnostics = { identityIssueCount: 0 };
      var jobs = listJobs_(diagnostics);
      return jsonResponse_({
        ok: true,
        jobs: jobs,
        identityIssueCount: diagnostics.identityIssueCount,
      });
    }

    if (action === CONFIG.actions.updateBooking) {
      return jsonResponse_({ ok: true, job: updateBooking_(request.payload || {}) });
    }

    if (action === CONFIG.actions.sendDeposit) {
      return jsonResponse_({
        ok: true,
        job: updateJobForDeposit_(request.payload || {}),
      });
    }

    if (action === CONFIG.actions.confirmBooking) {
      return jsonResponse_({
        ok: true,
        job: confirmBooking_(request.payload || {}),
      });
    }

    if (action === CONFIG.actions.completeJob) {
      return jsonResponse_({
        ok: true,
        job: completeJob_(request.payload || {}),
      });
    }

    throw new Error("Unsupported action: " + action);
  } catch (error) {
    return jsonResponse_({
      ok: false,
      error: error.message,
    });
  }
}

function consistentOverlay_(intake, saved) {
  if (intake.rawDisplayId && saved.rawDisplayId && intake.rawDisplayId !== saved.rawDisplayId) return false;
  if (!intake.rawStatus || intake.rawStatus === saved.status) return true;
  // A lost response can leave the intake promoted while Jobs still holds the durable intent.
  var pending = saved.terminalState && saved.terminalState.pending;
  return Boolean(pending && pending.source === saved.status && pending.target === intake.rawStatus);
}

function listJobs_(diagnostics) {
  var spreadsheet = getDashboardSpreadsheet_();
  var bookingsRows = readSheetRows_(spreadsheet, CONFIG.bookingsSheetName, diagnostics).map(function(row) {
    // The intake calendar ID is NOT a Jobs calendar event ID.
    row.leadCalendarEventId = row.leadCalendarEventId || "";
    row.calendarEventId = "";
    return row;
  });

  var jobsRows = readSheetRows_(spreadsheet, CONFIG.jobsSheetName, diagnostics);
  var jobsByKey = Object.create(null);
  jobsRows.forEach(function(row) { jobsByKey[row.requestId] = row; });

  var merged = bookingsRows.map(function(bookingRow) {
    var key = bookingRow.requestId;
    var jobsRow = jobsByKey[key];
    if (jobsRow) {
      delete jobsByKey[key];
      if (!consistentOverlay_(bookingRow, jobsRow)) {
        if (!diagnostics) throw new Error("Conflicting booking identity or status. Reconcile manually.");
        diagnostics.identityIssueCount++;
        return null;
      }
    }
    if (diagnostics && diagnostics.invalid && diagnostics.invalid[key]) return null;
    return normalizeJobRecord_(mergeObjects_(bookingRow, jobsRow || {}));
  });

  var orphanCount = Object.keys(jobsByKey).length;
  if (orphanCount && !diagnostics) throw new Error("Jobs Request ID has no intake row. Reconcile manually.");
  if (diagnostics) diagnostics.identityIssueCount += orphanCount;

  return merged.filter(Boolean).filter(shouldIncludeJob_).sort(compareJobs_);
}

function assertStatus_(job, statuses, action) {
  if (statuses.indexOf(normalizeStatus_(job.status)) === -1) {
    throw new Error("Cannot " + action + " from status " + job.status + ".");
  }
}

function assertNoPendingTerminal_(job) {
  if (job.terminalState && job.terminalState.pending) throw new Error("Terminal transition is pending; retry it before other changes.");
}

function updateBooking_(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var job = getExistingJobRecord_(payload);
    assertNoPendingTerminal_(job);
    assertStatus_(job, ["NEW", "DEPOSIT_SENT", "CONFIRMED", "DONE"], "edit booking");
    var patch = {};
    ["preferredDate", "preferredTime", "estimatedTimeHours", "quoteTotal", "depositAmount", "operatorNotes", "actualDurationHours", "balanceCollected"].forEach(function(field) {
      if (Object.prototype.hasOwnProperty.call(payload, field)) patch[field] = payload[field];
    });
    if (patch.balanceCollected === true && !job.balanceCollected && job.status !== "DONE") {
      throw new Error("Balance may only be marked collected when the job is complete.");
    }
    if (patch.quoteTotal !== undefined || patch.depositAmount !== undefined) {
      var quote = patch.quoteTotal !== undefined ? patch.quoteTotal : job.quoteTotal;
      var deposit = patch.depositAmount !== undefined ? patch.depositAmount : job.depositAmount;
      if (job.squareBilling && job.squareBilling.intent && (quote !== job.quoteTotal || deposit !== job.depositAmount)) {
        throw new Error("Square billing amounts are locked; reconcile the existing invoice.");
      }
      if (quote === null && deposit !== null) throw new Error("A quote is required before recording a deposit.");
      if (quote !== null && deposit !== null && deposit > quote) throw new Error("Deposit cannot exceed quote.");
      patch.balanceDue = quote === null ? null : (DashboardContracts.cents(quote) - DashboardContracts.cents(deposit || 0)) / 100;
    }
    var updated = mergeObjects_(job, patch);
    var scheduleChanged = updated.preferredDate !== job.preferredDate ||
      updated.preferredTime !== job.preferredTime;
    var durationChanged = updated.estimatedTimeHours !== job.estimatedTimeHours;
    if (job.status === "DONE" && (scheduleChanged || durationChanged)) throw new Error("Cannot reschedule a completed job.");

    if (job.status === "CONFIRMED") {
      var calendar = getJobsCalendar_();
      var event = findJobsEvent_(calendar, job);
      if (!event) throw new Error("Calendar event could not be found. Booking was not updated.");
      var period = scheduleChanged || durationChanged ? calendarPeriod_(updated) : { start: event.getStartTime(), end: event.getEndTime() };
      if (scheduleChanged || durationChanged) assertCalendarAvailable_(calendar, period.start, period.end, event.getId());
      var snapshot = snapshotCalendarEvent_(event);
      var confirmedIntakeSnapshot = null;
      var confirmedStatusSnapshot = null;
      updated.calendarEventId = event.getId();
      try {
        applyCalendarEvent_(event, updated, period);
        if (scheduleChanged || durationChanged) confirmedIntakeSnapshot = writeBookingSchedule_(updated, durationChanged);
        confirmedStatusSnapshot = writeBookingStatus_(updated);
        saveJobRecord_(updated);
        var persisted = getExistingJobRecord_(payload);
        if (!bookingPatchMatches_(persisted, updated, patch) || persisted.calendarEventId !== event.getId()) {
          throw new Error("Saved booking values could not be verified.");
        }
        return persisted;
      } catch (error) {
        var confirmedRollbackFailed = false;
        if (confirmedIntakeSnapshot) {
          try { restoreBookingSchedule_(confirmedIntakeSnapshot); } catch (intakeRollbackError) { confirmedRollbackFailed = true; }
        }
        if (confirmedStatusSnapshot) {
          try { restoreBookingStatus_(confirmedStatusSnapshot); } catch (statusRollbackError) { confirmedRollbackFailed = true; }
        }
        try {
          saveJobRecord_(job);
          if (!bookingPatchMatches_(getExistingJobRecord_(payload), job, patch)) confirmedRollbackFailed = true;
        } catch (jobRollbackError) { confirmedRollbackFailed = true; }
        try { restoreCalendarEvent_(event, snapshot); } catch (calendarRollbackError) { confirmedRollbackFailed = true; }
        if (confirmedRollbackFailed) {
          throw new Error("Calendar or Sheet update failed and calendar rollback failed; manual reconciliation required.");
        }
        throw error;
      }
    } else {
      var leadEvent = null;
      var leadSnapshot = null;
      var leadWriteAttempted = false;
      var intakeSnapshot = null;
      var intakeStatusSnapshot = null;
      var jobWriteAttempted = false;
      var start = scheduleChanged || (durationChanged && job.leadCalendarEventId)
        ? parseTorontoLocalDateTime_(updated.preferredDate, updated.preferredTime) : null;
      if ((scheduleChanged || durationChanged) && job.leadCalendarEventId) {
        var leadCalendar = getLeadCalendar_();
        leadEvent = leadCalendar.getEventById(job.leadCalendarEventId);
        if (!leadEvent) throw new Error("Lead calendar event is missing; booking schedule was not updated.");
        if (leadEventStatus_(job.leadCalendarEventId) !== "active" || !leadEventHasRequestId_(leadEvent, job.requestId)) {
          throw new Error("Lead calendar event does not match this Request ID. Reconcile manually.");
        }
        leadSnapshot = snapshotCalendarEvent_(leadEvent);
      }

      try {
        if (leadEvent) {
          var durationMs = durationChanged ? updated.estimatedTimeHours * 3600000 : leadSnapshot.end.getTime() - leadSnapshot.start.getTime();
          if (durationMs <= 0 || durationMs > 24 * 3600000) {
            throw new Error("Lead calendar event has an invalid duration; booking schedule was not updated.");
          }
          leadWriteAttempted = true;
          leadEvent.setTime(start, new Date(start.getTime() + durationMs));
        }
        if (scheduleChanged || durationChanged) intakeSnapshot = writeBookingSchedule_(updated, durationChanged);
        intakeStatusSnapshot = writeBookingStatus_(updated);
        jobWriteAttempted = true;
        saveJobRecord_(updated);
        var persistedRecord = getExistingJobRecord_(payload);
        if (!bookingPatchMatches_(persistedRecord, updated, patch)) {
          throw new Error("Saved booking values could not be verified after reloading the Sheet.");
        }
        return persistedRecord;
      } catch (error) {
        var rollbackFailed = false;
        if (jobWriteAttempted) {
          try {
            saveJobRecord_(job);
            var restoredRecord = getExistingJobRecord_(payload);
            if (!bookingPatchMatches_(restoredRecord, job, patch)) rollbackFailed = true;
          } catch (jobRollbackError) { rollbackFailed = true; }
        }
        if (intakeSnapshot) {
          try { restoreBookingSchedule_(intakeSnapshot); } catch (sheetRollbackError) { rollbackFailed = true; }
        }
        if (intakeStatusSnapshot) {
          try { restoreBookingStatus_(intakeStatusSnapshot); } catch (statusRollbackError) { rollbackFailed = true; }
        }
        if (leadWriteAttempted) {
          try { restoreCalendarEvent_(leadEvent, leadSnapshot); } catch (calendarRollbackError) { rollbackFailed = true; }
        }
        if (rollbackFailed) {
          throw new Error("Booking edit failed and data rollback failed; manually reconcile the booking rows and calendar.");
        }
        throw error;
      }
    }
    var persistedRecord = getExistingJobRecord_(payload);
    if (!bookingPatchMatches_(persistedRecord, updated, patch)) {
      throw new Error("Saved booking values could not be verified after reloading the Sheet.");
    }
    return persistedRecord;
  } finally {
    lock.releaseLock();
  }
}

function updateJobForDeposit_(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
  var job = getExistingJobRecord_(payload);
  assertNoPendingTerminal_(job);
  assertStatus_(job, ["NEW"], "record deposit");
  var quoteTotal = parseNumber_(payload.quoteTotal);
  var depositAmount = parseNumber_(payload.depositAmount);
  if (!isValidMoneyAmount_(quoteTotal) || !isValidMoneyAmount_(depositAmount)) throw new Error("Quote and deposit amounts are required.");
  if (depositAmount > quoteTotal) throw new Error("Deposit cannot exceed quote.");
  var balanceDue = (DashboardContracts.cents(quoteTotal) - DashboardContracts.cents(depositAmount)) / 100;
  var requestedBalanceDue = parseNumber_(payload.balanceDue);
  if (requestedBalanceDue === null || Math.round(requestedBalanceDue * 100) !== Math.round(balanceDue * 100)) {
    throw new Error("Balance due must equal quote total minus deposit amount.");
  }
  var updated = mergeObjects_(job, {
    status: "DEPOSIT_SENT",
    quoteTotal: quoteTotal,
    depositAmount: depositAmount,
    balanceDue: balanceDue,
    depositLink: payload.depositLink || "",
    depositSentAt: nowIso_(),
  });

  return saveLifecycleRecord_(job, updated, payload, ["status", "quoteTotal", "depositAmount", "balanceDue", "depositLink"]);
  } finally {
    lock.releaseLock();
  }
}

// A provider read plus one replaceable snapshot; never a charge or lifecycle write.
function verifySquareDeposit_(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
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

function saveSquareDepositEvidence_(spreadsheet, requestId, evidence) {
  var sheet = spreadsheet.getSheetByName(CONFIG.jobsSheetName);
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var requestColumn = findHeaderIndex_(getHeaderMap_(headers), HEADER_ALIASES.requestId);
  var matchingRows = [];
  values.slice(1).forEach(function(row, index) {
    if (row[requestColumn] === requestId) matchingRows.push(index + 2);
  });
  if (requestColumn < 0 || matchingRows.length !== 1) throw new Error("identity");
  var evidenceColumn = headers.indexOf("squareDepositEvidence");
  if (evidenceColumn < 0) {
    evidenceColumn = headers.length;
    sheet.getRange(1, evidenceColumn + 1, 1, 1).setValues([["squareDepositEvidence"]]);
  }
  writableCell_(sheet.getRange(matchingRows[0], evidenceColumn + 1, 1, 1)).setValues([[JSON.stringify(evidence)]]);
}

function confirmBooking_(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var job = getExistingJobRecord_(payload);
    assertNoPendingTerminal_(job);
    assertStatus_(job, ["DEPOSIT_SENT", "CONFIRMED"], "confirm booking");
    if (!job.leadCalendarEventId) throw new Error("Calendar transfer requires the intake lead event ID.");
    var calendar = getJobsCalendar_();
    var leadCalendar = getLeadCalendar_();
    var leadStatus = leadEventStatus_(job.leadCalendarEventId);
    var leadEvent = leadStatus === "active" ? leadCalendar.getEventById(job.leadCalendarEventId) : null;
    if (leadStatus === "active" && !leadEvent) {
      throw new Error("Lead calendar event could not be loaded. Retry confirmation or reconcile manually.");
    }
    if (leadStatus !== "active" && !job.calendarEventId) {
      throw new Error("Lead calendar event is missing before the Jobs event was saved. Reconcile manually.");
    }
    if (leadEvent && !leadEventHasRequestId_(leadEvent, job.requestId)) {
      throw new Error("Lead calendar event does not match this Request ID. Reconcile manually.");
    }
    var period = calendarPeriod_(job);
    var event = findJobsEvent_(calendar, job);
    if (event) {
      // A retry reuses the Jobs event before attempting lead-event cleanup again.
      if (event.getStartTime().getTime() !== period.start.getTime() ||
          event.getEndTime().getTime() !== period.end.getTime()) {
        if (normalizeStatus_(job.status) === "CONFIRMED") {
          throw new Error("Calendar event time differs from the booking. Reconcile before confirming.");
        }
        assertCalendarAvailable_(calendar, period.start, period.end, event.getId());
        applyCalendarEvent_(event, job, period);
      }
    } else {
      assertCalendarAvailable_(calendar, period.start, period.end, "");
      event = createCalendarEvent_(job, calendar, period);
    }

    // Save the Jobs event ID before removing the lead event. If either the
    // deletion or the final Sheet write fails, a retry can find this exact job
    // event and safely finish the transfer without creating a duplicate.
    if (job.calendarEventId !== event.getId()) {
      var staged = mergeObjects_(job, { calendarEventId: event.getId() });
      saveJobRecord_(staged);
      job = getExistingJobRecord_(payload);
      if (job.calendarEventId !== event.getId()) {
        throw new Error("Jobs calendar event exists but its ID did not persist. Reconcile before continuing.");
      }
    }

    if (leadEvent) {
      if (job.leadCalendarEventId === event.getId()) {
        throw new Error("Lead and Jobs calendar event IDs unexpectedly match. Reconcile manually.");
      }
      try {
        leadEvent.deleteEvent();
      } catch (error) {
        throw new Error("Jobs event is saved, but the lead calendar event could not be removed. Retry confirmation to finish the transfer.");
      }
      if (leadEventStatus_(job.leadCalendarEventId) === "active") {
        throw new Error("Jobs event is saved, but the lead calendar event could not be removed. Retry confirmation to finish the transfer.");
      }
    }

    var updated = mergeObjects_(job, {
      status: CONFIG.statusConfirmed,
      // Confirmation follows the operator's explicit manual payment check;
      // this is an attestation, not a Square API verification.
      depositPaid: true,
      confirmedAt: job.confirmedAt || nowIso_(),
      calendarEventId: event.getId(),
    });
    return saveLifecycleRecord_(job, updated, payload, ["status", "calendarEventId", "depositPaid"]);
  } finally {
    lock.releaseLock();
  }
}

// CalendarApp uses iCalendar IDs. The Calendar API can distinguish a
// cancelled tombstone from an active event even when a direct lookup finds it.
function leadEventStatus_(icalId) {
  var result;
  try {
    result = Calendar.Events.list(getConfig_().leadCalendarId, {
      iCalUID: icalId, showDeleted: true, maxResults: 2,
    });
  } catch (error) {
    throw new Error("Lead calendar status could not be verified. Check the test Calendar service and permissions, then retry.");
  }
  if (!result || (result.items !== undefined && !Array.isArray(result.items)) ||
      (result.items === undefined && result.kind !== "calendar#events") || result.nextPageToken) {
    throw new Error("Lead calendar status is ambiguous. Reconcile manually before confirming.");
  }
  var items = result.items || [];
  if (items.length > 1) throw new Error("Lead calendar status is ambiguous. Reconcile manually before confirming.");
  if (!items.length) return "missing";
  var item = items[0];
  if (!item || item.recurringEventId || (item.recurrence && item.recurrence.length)) {
    throw new Error("Lead calendar status is ambiguous. Reconcile manually before confirming.");
  }
  if (item.status === "cancelled") return "cancelled";
  if (item.status === "confirmed" || item.status === "tentative") return "active";
  throw new Error("Lead calendar status is ambiguous. Reconcile manually before confirming.");
}

function jobsEventStatus_(icalId) {
  var config = getConfig_();
  if (!config.jobsCalendarId) throw new Error("Calendar synchronization is not configured.");
  var result;
  try { result = Calendar.Events.list(config.jobsCalendarId, { iCalUID: icalId, showDeleted: true, maxResults: 2 }); }
  catch (error) { throw new Error("Jobs calendar status could not be verified. Retry cancellation."); }
  if (!result || (result.items !== undefined && !Array.isArray(result.items)) || result.nextPageToken ||
      (result.items === undefined && result.kind !== "calendar#events")) throw new Error("Jobs calendar status is ambiguous. Reconcile manually.");
  var items = result.items || [];
  if (items.length > 1) throw new Error("Jobs calendar status is ambiguous. Reconcile manually.");
  if (!items.length) return "missing";
  if (!items[0] || items[0].recurringEventId || (items[0].recurrence && items[0].recurrence.length)) throw new Error("Jobs calendar status is ambiguous. Reconcile manually.");
  if (items[0].status === "cancelled") return "cancelled";
  if (items[0].status === "confirmed" || items[0].status === "tentative") return "active";
  throw new Error("Jobs calendar status is ambiguous. Reconcile manually.");
}

function completeJob_(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
  var job = getExistingJobRecord_(payload);
  assertNoPendingTerminal_(job);
  assertStatus_(job, ["CONFIRMED"], "complete job");
  var completedAt = payload.completedAt || nowIso_();
  var archiveOn = payload.archiveOn || addDaysIso_(completedAt, CONFIG.doneRetentionDays);
  var actualDurationHours = parseNumber_(payload.actualDurationHours);
  if (actualDurationHours === null || actualDurationHours <= 0) throw new Error("Explicit actual duration required.");
  var updated = mergeObjects_(job, {
    status: CONFIG.statusDone,
    completedAt: completedAt,
    archiveOn: archiveOn,
    actualDurationHours: actualDurationHours,
  });

  var calendar = getJobsCalendar_();
  var event = findJobsEvent_(calendar, job);
  if (!event) throw new Error("Calendar event could not be found. Completion was not saved.");
  var snapshot = snapshotCalendarEvent_(event);
  try {
    event.setTitle("DONE " + calendarEventDetails_(updated).title);
    event.setColor(CalendarApp.EventColor.GREEN);
    if (event.getTitle().indexOf("DONE ") !== 0 || event.getColor() !== String(CalendarApp.EventColor.GREEN)) throw new Error("Calendar completion appearance could not be verified.");
    return saveLifecycleRecord_(job, updated, payload, ["status", "actualDurationHours"]);
  } catch (error) {
    try {
      restoreCalendarEvent_(event, snapshot);
      restoreJobsEventColor_(event, snapshot.color);
    } catch (rollbackError) { throw new Error("Calendar or Sheet update failed and calendar rollback failed; manual reconciliation required."); }
    throw error;
  }
  } finally {
    lock.releaseLock();
  }
}

function terminalFinancialReview_(job, target) {
  var billing = job.squareBilling || {};
  var standalone = job.squareDepositEvidence || {};
  var cardFunds = typeof billing.cardPaidCents === "number" ? billing.cardPaidCents :
    standalone.status === "COMPLETED" ? Math.max(Math.round((standalone.amountCents || 0) - (standalone.refundedCents || 0)), 0) : 0;
  return { invoiceReviewRequired: Boolean(billing.invoiceId || billing.intent),
    refundReviewRequired: cardFunds > 0 || (billing.refundedCents || 0) > 0 || (standalone.refundedCents || 0) > 0,
    balanceReviewRequired: target === "CANCELLED" && Boolean(job.balanceDue > 0 || job.balanceCollected),
    cardFundsCentsAtTransition: cardFunds, evidenceCheckedAt: billing.checkedAt || standalone.checkedAt || "" };
}

function removeTerminalEvent_(job, type) {
  var id = type === "lead" ? job.leadCalendarEventId : job.calendarEventId;
  if (!id) {
    if (type === "jobs") throw new Error("Cancellation requires the saved Jobs calendar event ID.");
    throw new Error("Lost lead requires the saved lead calendar event ID.");
  }
  var status = type === "lead" ? leadEventStatus_(id) : jobsEventStatus_(id);
  if (status !== "active") return;
  var calendar = type === "lead" ? getLeadCalendar_() : getJobsCalendar_();
  var event = calendar.getEventById(id);
  if (!event || !(type === "lead" ? leadEventHasRequestId_(event, job.requestId) : eventHasRequestIdMarker_(event, job.requestId))) {
    throw new Error("Terminal calendar event does not match this Request ID. Reconcile manually.");
  }
  event.deleteEvent();
  if ((type === "lead" ? leadEventStatus_(id) : jobsEventStatus_(id)) === "active") {
    throw new Error("Terminal calendar event is still active. Retry the transition.");
  }
}

function updateTerminalState_(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var job = getExistingJobRecord_(payload);
    if (!payload.requestId || payload.requestId !== job.requestId) throw new Error("Terminal change requires an exact Request ID.");
    var state = job.terminalState && typeof job.terminalState === "object" ? job.terminalState : {};
    var history = Array.isArray(state.history) ? state.history : [];
    if (history.length > 20) throw new Error("Terminal history needs manual review.");
    if (payload.action === CONFIG.actions.correctTerminalReason) {
      assertStatus_(job, ["LOST", "CANCELLED"], "correct terminal reason");
      var correctionReasons = job.status === "LOST" ? ["PRICE", "NO_RESPONSE", "SCHEDULE", "SERVICE_FIT", "OTHER"] :
        ["CUSTOMER_REQUEST", "WEATHER", "STAFFING", "DUPLICATE", "OTHER"];
      if (correctionReasons.indexOf(payload.reasonCode) === -1) throw new Error("Invalid terminal reason for this status.");
      if (state.pending) throw new Error("Terminal transition is pending; retry it before correction.");
      var last = history[history.length - 1];
      if (!last || last.target !== job.status) throw new Error("Terminal history is missing; reconcile manually.");
      if (last.reasonCode === payload.reasonCode && last.reasonNote === payload.reasonNote.trim()) return job;
      history.push({ target: job.status, reasonCode: payload.reasonCode, reasonNote: payload.reasonNote.trim(),
        at: nowIso_(), actor: "authenticated_dashboard_session", correction: true });
      job.terminalState = { history: history, financialReview: state.financialReview || terminalFinancialReview_(job, job.status) };
      saveJobRecord_(job);
      var corrected = getExistingJobRecord_(payload);
      if (JSON.stringify(corrected.terminalState) !== JSON.stringify(job.terminalState)) throw new Error("Terminal reason save is uncertain; reload before retrying.");
      return corrected;
    }
    var target = payload.action === CONFIG.actions.markLost ? "LOST" : "CANCELLED";
    if (!state.pending && job.status === target) {
      var completed = history[history.length - 1];
      if (completed && completed.target === target && !completed.correction && completed.reasonCode === payload.reasonCode && completed.reasonNote === payload.reasonNote.trim()) return job;
      throw new Error("Terminal status already recorded; use reason correction.");
    }
    if (state.pending) {
      if (state.pending.source !== job.status ||
          (target === "LOST" ? ["NEW", "DEPOSIT_SENT"].indexOf(state.pending.source) === -1 : state.pending.source !== "CONFIRMED") ||
          !state.pending.startedAt || isNaN(Date.parse(state.pending.startedAt)) ||
          state.pending.actor !== "authenticated_dashboard_session") throw new Error("Terminal intent is invalid; reconcile manually.");
      if (state.pending.target !== target || state.pending.reasonCode !== payload.reasonCode || state.pending.reasonNote !== payload.reasonNote.trim()) {
        throw new Error("Terminal transition is pending with another reason; retry the saved transition.");
      }
    } else {
      assertStatus_(job, target === "LOST" ? ["NEW", "DEPOSIT_SENT"] : ["CONFIRMED"], target === "LOST" ? "mark lost" : "cancel booking");
      if (!job.leadCalendarEventId || (target === "CANCELLED" && !job.calendarEventId)) throw new Error("Terminal calendar identity is missing; reconcile manually.");
      if (target === "LOST") {
        var stagedJobsEvent = findJobsEvent_(getJobsCalendar_(), job);
        if (stagedJobsEvent) job.calendarEventId = stagedJobsEvent.getId();
      }
      state.pending = { target: target, source: job.status, reasonCode: payload.reasonCode,
        reasonNote: payload.reasonNote.trim(), startedAt: nowIso_(), actor: "authenticated_dashboard_session" };
      state.history = history;
      state.financialReview = terminalFinancialReview_(job, target);
      job.terminalState = state;
      var expectedIntent = JSON.stringify(state);
      var expectedJobsId = job.calendarEventId;
      var expectedLeadId = job.leadCalendarEventId;
      saveJobRecord_(job);
      job = getExistingJobRecord_(payload);
      if (JSON.stringify(job.terminalState) !== expectedIntent || job.status !== state.pending.source ||
          job.calendarEventId !== expectedJobsId || job.leadCalendarEventId !== expectedLeadId) {
        throw new Error("Terminal intent save is uncertain; reload before retrying.");
      }
    }
    // Event deletion is monotonic. A partial failure leaves the saved intent
    // for a repeat call; never restore an occupied event after a terminal decision.
    if (target === "CANCELLED" || job.calendarEventId) removeTerminalEvent_(job, "jobs");
    if (job.leadCalendarEventId) removeTerminalEvent_(job, "lead");
    var terminal = job.terminalState;
    var finished = { target: target, source: terminal.pending.source, reasonCode: terminal.pending.reasonCode,
      reasonNote: terminal.pending.reasonNote, at: nowIso_(), actor: terminal.pending.actor, correction: false };
    var updated = mergeObjects_(job, { status: target, terminalState: {
      history: (terminal.history || []).concat([finished]), financialReview: terminal.financialReview
    } });
    writeBookingStatus_(updated);
    saveJobRecord_(updated);
    var persisted = getExistingJobRecord_(payload);
    if (persisted.status !== target || JSON.stringify(persisted.terminalState) !== JSON.stringify(updated.terminalState) ||
        persisted.calendarEventId !== job.calendarEventId || persisted.leadCalendarEventId !== job.leadCalendarEventId) {
      throw new Error("Terminal status save is uncertain; reload and retry.");
    }
    return persisted;
  } finally { lock.releaseLock(); }
}

function getExistingJobRecord_(payload) {
  var mergedJobs = listJobs_();
  var target = mergedJobs.filter(function(job) {
    return matchesPayload_(job, payload);
  })[0];

  if (!target) {
    throw new Error("Job not found for request.");
  }

  return target;
}

function updateCommunication_(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var job = getExistingJobRecord_(payload);
    assertNoPendingTerminal_(job);
    if (!job.requestId || !payload.requestId || job.requestId !== payload.requestId) throw new Error("Communication requires an exact Request ID.");
    var state = job.communications && typeof job.communications === "object" ? job.communications : {};
    var history = Array.isArray(state.history) ? state.history : [];
    if (history.length > 100 || (history.length === 100 && payload.operation === "approve")) throw new Error("Communication history needs review.");
    if (payload.operation === "approve") {
      if (payload.policyConfirmed !== true) throw new Error("Communication policy check is required.");
      var permitted = {
        QUOTE_DEPOSIT: ["DEPOSIT_SENT", "CONFIRMED"], CONFIRMATION: ["CONFIRMED"],
        RESCHEDULE: ["CONFIRMED"], COMPLETION_BALANCE: ["DONE"], CANCELLATION: ["CANCELLED"], LOST_CLOSURE: ["LOST"]
      };
      if (permitted[payload.kind].indexOf(job.status) === -1) throw new Error("Communication is unavailable for this booking status.");
      var contact = payload.channel === "EMAIL" ? job.email : job.phone;
      if (payload.channel === "EMAIL" ? !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(contact || "")) : !/^\+?[0-9() .-]{7,25}$/.test(String(contact || ""))) {
        throw new Error("Communication requires valid saved contact information.");
      }
      var snapshot = [payload.kind, payload.channel, payload.language, String(contact).trim().toLowerCase(),
        job.status, job.preferredDate, job.preferredTime, job.quoteTotal, job.depositAmount, job.balanceDue,
        job.squareBilling && job.squareBilling.publicUrl || job.depositLink || ""].join("|");
      var fingerprint = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, snapshot));
      var duplicate = history.some(function(item) { return item.fingerprint === fingerprint && item.status !== "FAILED"; });
      if (duplicate) throw new Error("Communication already approved or recorded; inspect history before retrying.");
      history.push({ id: Utilities.getUuid(), kind: payload.kind, channel: payload.channel,
        language: payload.language, fingerprint: fingerprint, status: "PENDING_EXTERNAL",
        approvedAt: new Date().toISOString(), resolvedAt: "" });
    } else {
      var entry = history.filter(function(item) { return item.id === payload.messageId; })[0];
      if (!entry || entry.status !== "PENDING_EXTERNAL") throw new Error("Communication outcome already recorded or missing.");
      entry.status = payload.deliveryStatus;
      entry.resolvedAt = new Date().toISOString();
    }
    job.communications = { history: history };
    saveJobRecord_(job);
    var saved = getExistingJobRecord_(payload);
    var expectedEntry = payload.operation === "approve" ? history[history.length - 1] : history.filter(function(item) { return item.id === payload.messageId; })[0];
    var savedEntry = saved.communications && saved.communications.history && saved.communications.history.filter(function(item) { return item.id === expectedEntry.id; })[0];
    if (!saved.communications || !Array.isArray(saved.communications.history) || saved.communications.history.length !== history.length ||
        !savedEntry || savedEntry.status !== expectedEntry.status) {
      throw new Error("Communication save is uncertain; reload before retrying.");
    }
    return saved;
  } finally { lock.releaseLock(); }
}

function matchesPayload_(job, payload) {
  return isValidDashboardId_(payload.requestId) && job.requestId === payload.requestId &&
    (payload.jobId === undefined || job.jobId === payload.jobId);
}

function saveJobRecord_(job) {
  var spreadsheet = getDashboardSpreadsheet_();
  if (!isValidDashboardId_(job.requestId)) throw new Error("Missing Request ID.");
  var sheet = spreadsheet.getSheetByName(CONFIG.jobsSheetName);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(CONFIG.jobsSheetName);
  }

  ensureHeaders_(sheet, CANONICAL_HEADERS);

  var headerRow = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var headerMap = getHeaderMap_(headerRow);
  var dataRowCount = Math.max(sheet.getLastRow() - 1, 0);
  var rows = dataRowCount > 0
    ? sheet.getRange(2, 1, dataRowCount, sheet.getLastColumn()).getValues()
    : [];
  var targetIndex = findRowIndex_(rows, headerMap, job);
  if (targetIndex === -1 && !readSheetRows_(spreadsheet, CONFIG.bookingsSheetName).some(function(row) {
    return row.requestId === job.requestId;
  })) throw new Error("Cannot create a Jobs row without a matching intake Request ID.");
  var serialized = serializeForSheet_(job, headerRow);

  var rowNumber = targetIndex === -1 ? sheet.getLastRow() + 1 : targetIndex + 2;
  var formulas = targetIndex === -1 ? [] : sheet.getRange(rowNumber, 1, 1, headerRow.length).getFormulas()[0];
  // Only write contiguous owned spans. Reading a formula's value and writing it
  // back would silently replace the formula with a constant.
  var start = -1;
  for (var i = 0; i <= headerRow.length; i++) {
    var field = findCanonicalField_(headerRow[i]);
    var owned = field && CANONICAL_HEADERS.indexOf(field) !== -1 &&
      findHeaderIndex_(headerMap, HEADER_ALIASES[field]) === i;
    // Payment snapshots belong exclusively to the verified provider writers.
    if (field === "squareBilling" || field === "squareDepositEvidence") owned = false;
    if (owned && !formulas[i]) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      sheet.getRange(rowNumber, start + 1, 1, i - start).setValues([serialized.slice(start, i)]);
      start = -1;
    }
  }
}

function writableCell_(range) {
  if (range.getFormula()) throw new Error("Cannot replace a workbook formula. Reconcile manually.");
  return range;
}

function sheetLiteral_(value) {
  return typeof value === "string" && /^[\s\uFEFF]*[=+@'-]/.test(value) ? "'" + value : value;
}

function normalizeSpreadsheetDateCell_(field, value, timeZone) {
  if (Object.prototype.toString.call(value) !== "[object Date]" || isNaN(value.getTime())) return value;
  if (field === "preferredDate") return Utilities.formatDate(value, timeZone, "yyyy-MM-dd");
  if (field === "preferredTime") return Utilities.formatDate(value, timeZone, "HH:mm");
  return value;
}

// The intake workbook has two Status headers; the booking script owns the
// first one (column X in the supplied test schema). Do not update the later
// automation status column.
function writeBookingStatus_(job) {
  var sheet = getDashboardSpreadsheet_().getSheetByName(CONFIG.bookingsSheetName);
  if (!sheet || sheet.getLastRow() < 2 || !job.requestId) throw new Error("Booking intake row was not found; status was not updated.");
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var requestColumn = findHeaderIndex_(getHeaderMap_(headers), HEADER_ALIASES.requestId) + 1;
  var statusColumn = headers.indexOf("Status") + 1;
  if (!requestColumn || !statusColumn) throw new Error("Booking intake Sheet is missing Request ID or Status headers.");
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
  var matches = [];
  rows.forEach(function(row, index) { if (String(row[requestColumn - 1] || "").trim() === job.requestId) matches.push(index + 2); });
  if (matches.length !== 1) throw new Error("Booking intake Request ID is missing or duplicated; status was not updated.");
  var range = sheet.getRange(matches[0], statusColumn);
  var oldValue = writableCell_(range).getValue();
  var snapshot = { range: range, value: oldValue, eventCells: [] };
  if ((job.status === "CONFIRMED" || job.status === "DONE") && job.calendarEventId) {
    var currentColumn = headers.indexOf("Booking Calendar Event ID") + 1;
    var leadColumn = headers.indexOf("Lead Calendar Event ID") + 1;
    if (!currentColumn || !job.leadCalendarEventId) throw new Error("Booking intake Sheet is missing the calendar identity mapping.");
    if (!leadColumn) {
      leadColumn = headers.length + 1;
      sheet.getRange(1, leadColumn).setValue("Lead Calendar Event ID");
    }
    [leadColumn, currentColumn].forEach(function(column) {
      var cell = sheet.getRange(matches[0], column);
      snapshot.eventCells.push({ range: cell, value: writableCell_(cell).getValue() });
    });
  }
  try {
    if (snapshot.eventCells.length) {
      snapshot.eventCells[0].range.setValue(sheetLiteral_(job.leadCalendarEventId));
      snapshot.eventCells[1].range.setValue(sheetLiteral_(job.calendarEventId));
      if (snapshot.eventCells[0].range.getValue() !== job.leadCalendarEventId || snapshot.eventCells[1].range.getValue() !== job.calendarEventId) throw new Error("Booking intake calendar identity could not be verified.");
    }
    range.setValue(sheetLiteral_(job.status));
    if (String(range.getValue()) !== job.status) throw new Error("Booking intake status could not be verified.");
  } catch (error) {
    try { restoreBookingStatus_(snapshot); } catch (rollbackError) { throw new Error("Booking intake status rollback failed; manual reconciliation required."); }
    throw error;
  }
  return snapshot;
}

function restoreBookingStatus_(snapshot) {
  (snapshot.eventCells || []).forEach(function(cell) {
    cell.range.setValue(sheetLiteral_(cell.value));
    if (cell.range.getValue() !== cell.value) throw new Error("Booking intake event identity rollback failed.");
  });
  snapshot.range.setValue(sheetLiteral_(snapshot.value));
  if (snapshot.range.getValue() !== snapshot.value) throw new Error("Booking intake status rollback failed.");
}

function saveLifecycleRecord_(previous, updated, payload, fields) {
  var intakeSnapshot = writeBookingStatus_(updated);
  try {
    saveJobRecord_(updated);
    var persisted = getExistingJobRecord_(payload);
    if (!fields.every(function(field) { return persisted[field] === updated[field]; })) {
      throw new Error("Saved booking values could not be verified after reloading the Sheet.");
    }
    return persisted;
  } catch (error) {
    var rollbackFailed = false;
    try {
      saveJobRecord_(previous);
      var restored = getExistingJobRecord_(payload);
      if (!fields.every(function(field) { return restored[field] === previous[field]; })) rollbackFailed = true;
    } catch (jobRollbackError) { rollbackFailed = true; }
    try { restoreBookingStatus_(intakeSnapshot); } catch (intakeRollbackError) { rollbackFailed = true; }
    if (rollbackFailed) throw new Error("Booking lifecycle update failed and rollback failed; manual reconciliation required.");
    throw error;
  }
}

function writeBookingSchedule_(job, includeDuration) {
  if (!job.requestId) throw new Error("Booking schedule cannot be updated without a Request ID.");
  var spreadsheet = getDashboardSpreadsheet_();
  var sheet = spreadsheet.getSheetByName(CONFIG.bookingsSheetName);
  if (!sheet || sheet.getLastRow() < 2) throw new Error("Booking intake row was not found; schedule was not updated.");
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var headerMap = getHeaderMap_(headers);
  var requestIdColumn = findHeaderIndex_(headerMap, HEADER_ALIASES.requestId) + 1;
  var dateColumn = findHeaderIndex_(headerMap, HEADER_ALIASES.preferredDate) + 1;
  var timeColumn = findHeaderIndex_(headerMap, HEADER_ALIASES.preferredTime) + 1;
  var durationColumn = findHeaderIndex_(headerMap, HEADER_ALIASES.estimatedTimeHours) + 1;
  if (!requestIdColumn || !dateColumn || !timeColumn) {
    throw new Error("Booking intake Sheet is missing Request ID, date, or time headers.");
  }
  if (includeDuration && !durationColumn) throw new Error("Booking intake Sheet is missing the estimated duration header.");

  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
  var matches = [];
  rows.forEach(function(row, index) {
    if (String(row[requestIdColumn - 1] || "").trim() === job.requestId) matches.push(index + 2);
  });
  if (matches.length !== 1) {
    throw new Error(matches.length ? "Duplicate Request ID in booking intake Sheet; schedule was not updated." : "Booking intake row was not found; schedule was not updated.");
  }

  var rowNumber = matches[0];
  var dateRange = sheet.getRange(rowNumber, dateColumn);
  var timeRange = sheet.getRange(rowNumber, timeColumn);
  var snapshot = {
    dateRange: dateRange,
    timeRange: timeRange,
    dateValue: writableCell_(dateRange).getValue(),
    timeValue: writableCell_(timeRange).getValue(),
    dateFormat: dateRange.getNumberFormat(),
    timeFormat: timeRange.getNumberFormat(),
    timeZone: spreadsheet.getSpreadsheetTimeZone ? spreadsheet.getSpreadsheetTimeZone() : getTimezone_(),
  };
  if (includeDuration) {
    snapshot.durationRange = sheet.getRange(rowNumber, durationColumn);
    snapshot.durationValue = writableCell_(snapshot.durationRange).getValue();
    snapshot.durationFormat = snapshot.durationRange.getNumberFormat();
  }

  try {
    dateRange.setNumberFormat("@");
    timeRange.setNumberFormat("@");
    dateRange.setValue(sheetLiteral_(job.preferredDate));
    timeRange.setValue(sheetLiteral_(job.preferredTime));
    if (snapshot.durationRange) {
      snapshot.durationRange.setNumberFormat("@");
      snapshot.durationRange.setValue(String(job.estimatedTimeHours) + "h");
      if (parseDurationHours_(snapshot.durationRange.getValue()) !== job.estimatedTimeHours) throw new Error("The booking Sheet did not preserve the estimated duration.");
      snapshot.durationRange.setNumberFormat(snapshot.durationFormat);
    }
    var savedDate = normalizeSpreadsheetDateCell_("preferredDate", dateRange.getValue(), snapshot.timeZone);
    var savedTime = normalizeSpreadsheetDateCell_("preferredTime", timeRange.getValue(), snapshot.timeZone);
    if (normalizeDateField_(savedDate) !== job.preferredDate || normalizeTimeField_(savedTime) !== job.preferredTime) {
      throw new Error("The booking Sheet did not preserve the proposed date and time.");
    }
    dateRange.setNumberFormat(snapshot.dateFormat);
    timeRange.setNumberFormat(snapshot.timeFormat);
  } catch (error) {
    try { restoreBookingSchedule_(snapshot); } catch (restoreError) {
      throw new Error("Booking Sheet schedule save failed and could not be rolled back; manually reconcile the intake row.");
    }
    throw error;
  }

  return snapshot;
}

function restoreBookingSchedule_(snapshot) {
  snapshot.dateRange.setNumberFormat("@");
  snapshot.timeRange.setNumberFormat("@");
  snapshot.dateRange.setValue(sheetLiteral_(snapshot.dateValue));
  snapshot.timeRange.setValue(sheetLiteral_(snapshot.timeValue));
  snapshot.dateRange.setNumberFormat(snapshot.dateFormat);
  snapshot.timeRange.setNumberFormat(snapshot.timeFormat);
  if (snapshot.durationRange) {
    snapshot.durationRange.setNumberFormat("@");
    snapshot.durationRange.setValue(sheetLiteral_(snapshot.durationValue));
    snapshot.durationRange.setNumberFormat(snapshot.durationFormat);
  }
}

function validateStoredRecord_(record, isIntake) {
  var error = new Error("Stored booking data needs review.");
  if (record.jobId && !isValidDashboardId_(record.jobId)) throw error;
  if (!DashboardContracts.status(normalizeStatus_(record.status)) && !(isIntake && !record.status)) throw error;
  if (record.preferredDate && !DashboardContracts.dateOnly(record.preferredDate)) throw error;
  if (record.preferredTime && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(record.preferredTime)) throw error;
  ["quoteTotal", "depositAmount", "balanceDue", "estimatedTimeHours", "actualDurationHours"].forEach(function(field) {
    var raw = record[field];
    if (raw === undefined || raw === null || raw === "") return;
    if (field === "estimatedTimeHours") {
      if (!DashboardContracts.hours(parseDurationHours_(raw), 24)) throw error;
    } else if (field === "actualDurationHours" ? !DashboardContracts.hours(raw, 1000) : DashboardContracts.cents(raw) === null) throw error;
  });
  ["depositPaid", "balanceCollected", "stairsInvolved", "elevatorAtPickup", "elevatorAtDropoff"].forEach(function(field) {
    var raw = record[field];
    if (raw != null && raw !== "" && !/^(true|yes|y|1|false|no|n|0)$/i.test(String(raw))) throw error;
  });
  ["squareBilling", "squareDepositEvidence", "communications", "terminalState", "serviceDetails", "riskFlags"].forEach(function(field) {
    var raw = record[field];
    if (raw == null || raw === "") return;
    if (typeof raw !== "string" || raw.length > 50000) throw error;
    var data;
    try { data = JSON.parse(raw); } catch (ignored) { throw error; }
    if (!DashboardContracts.safeTree(data) || (field === "riskFlags" ? !Array.isArray(data) : !DashboardContracts.object(data))) throw error;
    if (field === "riskFlags" || field === "serviceDetails") return;
    if (data.schemaVersion !== undefined && data.schemaVersion !== 1) throw error;
    if (field === "communications" && (!DashboardContracts.messageHistory(data.history) ||
        data.history.some(function(item) { return typeof item.fingerprint !== "string" || !item.fingerprint; }))) throw error;
    if (field === "terminalState" && ((!data.pending && !Array.isArray(data.history)) ||
        (data.pending && ["LOST", "CANCELLED"].indexOf(data.pending.target) === -1) ||
        (data.history !== undefined && (!Array.isArray(data.history) || data.history.some(function(item) {
          return !item || ["LOST", "CANCELLED"].indexOf(item.target) === -1 || !item.reasonCode;
        }))))) throw error;
    if (field === "squareBilling" || field === "squareDepositEvidence") {
      if (data.schemaVersion !== 1 || data.requestId !== record.requestId || data.environment !== "sandbox" || data.source !== "square") throw error;
      if (field === "squareBilling" && (!DashboardContracts.object(data.intent) || !Number.isSafeInteger(data.intent.quoteCents) ||
          !Number.isSafeInteger(data.intent.depositCents) || !Array.isArray(data.paymentIds) || !Array.isArray(data.eventIds))) throw error;
      if (field === "squareDepositEvidence" && (!data.paymentId || !DashboardContracts.instant(data.squareUpdatedAt) || data.currency !== "CAD" ||
          !Number.isSafeInteger(data.amountCents) || !Number.isSafeInteger(data.refundedCents) || data.refundedCents < 0 ||
          data.refundedCents > data.amountCents)) throw error;
    }
    record[field] = data;
  });
}

function readSheetRows_(spreadsheet, sheetName, diagnostics) {
  var sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 1) throw new Error("Missing Sheet or headers.");

  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var headerMap = getHeaderMap_(headers);
  var sheetTimeZone = spreadsheet.getSpreadsheetTimeZone
    ? spreadsheet.getSpreadsheetTimeZone()
    : getTimezone_();

  var seen = Object.create(null);
  if (headers.filter(function(header) { return HEADER_ALIASES.requestId.indexOf(header) !== -1; }).length !== 1) {
    throw new Error("Missing or ambiguous Request ID column.");
  }
  var intake = sheetName === CONFIG.bookingsSheetName;
  var mapped = headers.map(findCanonicalField_);
  mapped.forEach(function(field, index) {
    if (!field || mapped.indexOf(field) === index) return;
    if (intake && field === "status" && headers[index] === "Status" && headers[mapped.indexOf(field)] === "Status" && mapped.filter(function(key) { return key === field; }).length === 2) return;
    if (intake && field === "leadCalendarEventId" && headers.indexOf("Booking Calendar Event ID") !== -1 && headers.indexOf("Lead Calendar Event ID") !== -1 && mapped.filter(function(key) { return key === field; }).length === 2) return;
    throw new Error("Ambiguous workbook column.");
  });
  return values.slice(1).map(function(row) {
    var record = {};

    Object.keys(HEADER_ALIASES).forEach(function(field) {
      var index = findHeaderIndex_(headerMap, HEADER_ALIASES[field]);
      if (index !== -1) {
        record[field] = normalizeSpreadsheetDateCell_(field, row[index], sheetTimeZone);
        if (field === "leadCalendarEventId" && !record[field]) {
          var legacyIndex = headers.indexOf("Booking Calendar Event ID");
          record[field] = legacyIndex < 0 ? "" : row[legacyIndex];
        }
      }
    });

    return record;
  }).filter(function(record) {
    if (!hasMeaningfulRowData_(record)) return false;
    // Only list requests may skip a row with an unusable identity. All write
    // callers keep the strict read so they cannot act on incomplete history.
    if (diagnostics && !isValidDashboardId_(record.requestId)) {
      diagnostics.identityIssueCount++;
      return false;
    }
    if (diagnostics && seen[record.requestId]) {
      diagnostics.invalid = diagnostics.invalid || Object.create(null);
      diagnostics.invalid[record.requestId] = true;
      diagnostics.identityIssueCount++;
      return false;
    }
    if (!isValidDashboardId_(record.requestId) || seen[record.requestId]) {
      throw new Error("Missing or duplicate Request ID. Reconcile manually.");
    }
    seen[record.requestId] = true;
    return true;
  }).map(function(record) {
    try {
      validateStoredRecord_(record, intake);
      var canonical = normalizeJobRecord_(record);
      Object.defineProperties(canonical, {
        rawStatus: { value: normalizeStatus_(record.status) },
        rawDisplayId: { value: record.jobId },
      });
      return canonical;
    } catch (error) {
      if (!diagnostics) throw error;
      diagnostics.invalid = diagnostics.invalid || Object.create(null);
      diagnostics.invalid[record.requestId] = true;
      diagnostics.identityIssueCount++;
      return null;
    }
  }).filter(Boolean);
}

function normalizeJobRecord_(record) {
  var normalized = {};

  CANONICAL_HEADERS.forEach(function(field) {
    normalized[field] = normalizeField_(field, record ? record[field] : "");
  });

  if (!normalized.jobId) {
    normalized.jobId = buildJobId_(normalized);
  }

  if (!normalized.status) {
    normalized.status = "NEW";
  }

  if (
    normalized.balanceDue === null &&
    normalized.quoteTotal !== null &&
    normalized.depositAmount !== null
  ) {
    normalized.balanceDue = (DashboardContracts.cents(normalized.quoteTotal) - DashboardContracts.cents(normalized.depositAmount)) / 100;
  }

  return normalized;
}

function normalizeField_(field, value) {
  if (value === null || value === undefined) {
    value = "";
  }

  if (field === "preferredDate") {
    return normalizeDateField_(value);
  }

  if (field === "preferredTime") {
    return normalizeTimeField_(value);
  }

  if (
    field === "submittedAt" ||
    field === "depositSentAt" ||
    field === "confirmedAt" ||
    field === "completedAt" ||
    field === "archiveOn"
  ) {
    return normalizeDateTimeField_(value);
  }

  if (field === "serviceDetails" || field === "squareDepositEvidence" || field === "squareBilling" || field === "communications" || field === "terminalState") {
    return normalizeObjectField_(value);
  }

  if (field === "riskFlags") {
    return normalizeArrayField_(value);
  }

  if (
    field === "stairsInvolved" ||
    field === "elevatorAtPickup" ||
    field === "elevatorAtDropoff" ||
    field === "depositPaid" ||
    field === "balanceCollected"
  ) {
    return normalizeBoolean_(value);
  }

  if (
    field === "estimatedTimeHours" ||
    field === "helpersNeeded" ||
    field === "quoteTotal" ||
    field === "depositAmount" ||
    field === "balanceDue" ||
    field === "actualDurationHours"
  ) {
    return field === "estimatedTimeHours" ? parseDurationHours_(value) : parseNumber_(value);
  }

  if (field === "status") {
    return normalizeStatus_(value);
  }

  return value === "" ? "" : String(value);
}

function normalizeObjectField_(value) {
  if (!value) {
    return {};
  }

  if (Object.prototype.toString.call(value) === "[object Object]") {
    return value;
  }

  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch (error) {
      return { summary: value };
    }
  }

  return {};
}

function normalizeArrayField_(value) {
  if (!value) {
    return [];
  }

  if (Object.prototype.toString.call(value) === "[object Array]") {
    return value;
  }

  if (typeof value === "string") {
    try {
      var parsed = JSON.parse(value);
      return Object.prototype.toString.call(parsed) === "[object Array]" ? parsed : [value];
    } catch (error) {
      return value.split(/\s*,\s*/).filter(Boolean);
    }
  }

  return [];
}

function normalizeBoolean_(value) {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number") {
    return value !== 0;
  }

  if (!value) {
    return false;
  }

  return /^(true|yes|y|1)$/i.test(String(value));
}

function normalizeDateField_(value) {
  if (!value) {
    return "";
  }

  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value.getTime())) {
    return formatDate_(value, "yyyy-MM-dd");
  }

  var dateOnly = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) {
    var exactDate = new Date(dateOnly + "T12:00:00Z");
    return !isNaN(exactDate.getTime()) && exactDate.toISOString().slice(0, 10) === dateOnly ? dateOnly : "";
  }

  var parsed = parseDate_(value);
  if (!parsed) {
    return String(value);
  }

  return formatDate_(parsed, "yyyy-MM-dd");
}

function normalizeTimeField_(value) {
  if (!value) {
    return "";
  }

  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value.getTime())) {
    return formatDate_(value, "HH:mm");
  }

  var trimmed = String(value).trim();
  var clockMatch = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (clockMatch) {
    var hour = Number(clockMatch[1]);
    var minute = Number(clockMatch[2]);
    if (hour > 23 || minute > 59) return "";
    return (hour < 10 ? "0" : "") + hour + ":" + clockMatch[2];
  }

  var parsed = parseDate_(value);
  if (!parsed) {
    return trimmed;
  }

  return formatDate_(parsed, "HH:mm");
}

function normalizeDateTimeField_(value) {
  if (!value) {
    return "";
  }

  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value.getTime())) {
    return value.toISOString();
  }

  var parsed = parseDate_(value);
  return parsed ? parsed.toISOString() : String(value);
}

function parseNumber_(value) {
  if (value === "" || value === null || value === undefined) {
    return null;
  }

  var number = Number(value);
  return isNaN(number) ? null : number;
}

function isValidMoneyAmount_(value) {
  return DashboardContracts.cents(value) !== null;
}

function parseDurationHours_(value) {
  if (value === "" || value === null || value === undefined) return null;
  if (typeof value === "number") return isFinite(value) ? value : null;
  var match = String(value).trim().match(/^([0-9]+(?:\.[0-9]+)?)\s*(?:h|hr|hrs|hour|hours)?$/i);
  return match ? Number(match[1]) : null;
}

function normalizeStatus_(value) {
  return value ? String(value).trim().toUpperCase() : "";
}

function shouldIncludeJob_(job) {
  if (job.status !== CONFIG.statusDone) {
    return true;
  }

  var cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - CONFIG.doneRetentionDays);
  var doneAt = parseDate_(job.completedAt || job.archiveOn || job.preferredDate);

  return !doneAt || doneAt >= cutoff;
}

function compareJobs_(a, b) {
  var aDate = buildCombinedDateTime_(a.preferredDate, a.preferredTime);
  var bDate = buildCombinedDateTime_(b.preferredDate, b.preferredTime);

  return (bDate ? bDate.getTime() : 0) - (aDate ? aDate.getTime() : 0);
}

function getJobsCalendar_() {
  var calendarId = getConfig_().jobsCalendarId;
  if (!calendarId) throw new Error("Calendar synchronization is not configured.");
  var calendar = CalendarApp.getCalendarById(calendarId);
  if (!calendar) throw new Error("Calendar for Jobs was not found or access was denied.");
  return calendar;
}

function getLeadCalendar_() {
  var calendarId = getConfig_().leadCalendarId;
  if (!calendarId) throw new Error("Lead calendar synchronization is not configured.");
  var calendar = CalendarApp.getCalendarById(calendarId);
  if (!calendar) throw new Error("Lead calendar was not found or access was denied.");
  return calendar;
}

function calendarPeriod_(job) {
  var start = parseTorontoLocalDateTime_(job.preferredDate, job.preferredTime);
  var hours = parseNumber_(job.estimatedTimeHours);
  if (!DashboardContracts.hours(hours, 24)) {
    throw new Error("Calendar requires a valid estimated duration (0–24 hours).");
  }
  return { start: start, end: new Date(start.getTime() + hours * 3600000) };
}

function findJobsEvent_(calendar, job) {
  if (job.calendarEventId) {
    var direct = calendar.getEventById(job.calendarEventId);
    if (!direct) throw new Error("Calendar event ID is stored but the event is missing. Reconcile manually.");
    if (jobsEventStatus_(job.calendarEventId) !== "active" || !eventHasRequestIdMarker_(direct, job.requestId)) {
      throw new Error("Stored Calendar event does not match this Request ID. Reconcile manually.");
    }
    return direct;
  }
  // Recover an event created before a failed Sheet write, but only if it has
  // our exact stable Request ID marker. Never reuse an intake-calendar event.
  if (!job.requestId) throw new Error("Calendar requires a stable Request ID.");
  var period = calendarPeriod_(job);
  var start = new Date(period.start.getTime() - 14 * 86400000);
  var end = new Date(period.end.getTime() + 14 * 86400000);
  var matches = calendar.getEvents(start, end).filter(function(event) {
    return eventHasRequestIdMarker_(event, job.requestId);
  });
  if (matches.length > 1) throw new Error("Calendar has duplicate events for this Request ID. Manual reconciliation required.");
  return matches[0] || null;
}

function calendarAlternatives_(calendar, start, durationMs, excludedEventId) {
  var result = [];
  for (var n = 1; n <= 24 && result.length < 3; n++) {
    var candidate = new Date(start.getTime() + n * 30 * 60000);
    var end = new Date(candidate.getTime() + durationMs);
    var candidateText = Utilities.formatDate(candidate, "America/Toronto", "yyyy-MM-dd HH:mm");
    var localDate = candidateText.slice(0, 10);
    var localTime = candidateText.slice(11, 16);
    var uniqueLocalCandidate = false;
    try {
      uniqueLocalCandidate = parseTorontoLocalDateTime_(localDate, localTime).getTime() === candidate.getTime();
    } catch (error) {
      uniqueLocalCandidate = false;
    }
    if (uniqueLocalCandidate && !calendar.getEvents(candidate, end).some(function(e) {
      return e.getId() !== excludedEventId;
    })) {
      result.push(candidateText);
    }
  }
  return result;
}

function assertCalendarAvailable_(calendar, start, end, excludedEventId) {
  var busy = calendar.getEvents(start, end).some(function(event) {
    return event.getId() !== excludedEventId;
  });
  if (busy) {
    var alternatives = calendarAlternatives_(calendar, start, end.getTime() - start.getTime(), excludedEventId);
    throw new Error("Calendar conflict: time is unavailable." +
      (alternatives.length ? " Suggested alternatives (Toronto): " + alternatives.join(", ") : " No nearby alternatives found."));
  }
}

function createCalendarEvent_(job, calendar, period) {
  calendar = calendar || getJobsCalendar_();
  period = period || calendarPeriod_(job);
  var details = calendarEventDetails_(job);
  return calendar.createEvent(details.title, period.start, period.end, {
    description: details.description,
    location: details.location,
  });
}

function calendarEventDetails_(job) {
  var description = [
    "DWAP-Request-ID: " + job.requestId,
    "Job ID: " + (job.jobId || ""),
    "Request ID: " + (job.requestId || ""),
    "Customer: " + (job.customerName || ""),
    "Phone: " + (job.phone || ""),
    "Email: " + (job.email || ""),
    "Pickup: " + (job.pickupAddress || ""),
    "Dropoff: " + (job.dropoffAddress || ""),
    "Helpers: " + (job.helpersNeeded || ""),
    "Estimated duration (hours): " + (job.estimatedTimeHours || ""),
    "Quote: " + (job.quoteTotal === null || job.quoteTotal === undefined ? "" : job.quoteTotal),
    "Balance Due: " + (job.balanceDue === null || job.balanceDue === undefined ? "" : job.balanceDue),
    "Notes: " + (job.additionalNotes || ""),
    "Operator Notes: " + (job.operatorNotes || ""),
  ].map(function(line) { return line.replace(/\r\n?|\n/g, "\n  "); }).join("\n");
  return {
    title: [job.serviceType || "Job", "-", job.customerName || job.jobId].join(" "),
    description: description,
    location: job.pickupAddress || job.dropoffAddress || "",
  };
}

// Only the generated header is authoritative. Legacy events use the same
// first line. Never search customer-controlled body lines for a match.
function calendarIdentity_(event, requestId, prefix) {
  if (!isValidDashboardId_(requestId)) return false;
  var lines = String(event.getDescription() || "").split(/\r\n?|\n/);
  if (lines[0] !== prefix + requestId) return false;
  var ambiguous = lines.slice(1).some(function(line, index) {
    if (prefix === "DWAP-Request-ID: " && index === 1 && line === "Request ID: " + requestId) return false;
    return /^(DWAP-Request-ID|Request ID):/.test(line);
  });
  if (ambiguous) throw new Error("Calendar identity is ambiguous. Reconcile manually.");
  return true;
}

function eventHasRequestIdMarker_(event, requestId) {
  return calendarIdentity_(event, requestId, "DWAP-Request-ID: ");
}

function leadEventHasRequestId_(event, requestId) {
  return calendarIdentity_(event, requestId, "Request ID: ");
}

function snapshotCalendarEvent_(event) {
  return {
    start: event.getStartTime(),
    end: event.getEndTime(),
    title: event.getTitle(),
    description: event.getDescription(),
    location: event.getLocation(),
    color: event.getColor(),
  };
}

function applyCalendarEvent_(event, job, period) {
  var details = calendarEventDetails_(job);
  event.setTime(period.start, period.end);
  event.setTitle(details.title);
  event.setDescription(details.description);
  event.setLocation(details.location);
}

function restoreCalendarEvent_(event, snapshot) {
  event.setTime(snapshot.start, snapshot.end);
  event.setTitle(snapshot.title);
  event.setDescription(snapshot.description);
  event.setLocation(snapshot.location);
}

function restoreJobsEventColor_(event, color) {
  // CalendarApp uses color code 0 to clear the event's color override.
  var expected = color || "0";
  if ((event.getColor() || "0") === expected) return;
  event.setColor(expected);
  if ((event.getColor() || "0") !== expected) throw new Error("Calendar color rollback could not be verified.");
}

function bookingPatchMatches_(persisted, expected, patch) {
  var fields = Object.keys(patch);
  if (patch.quoteTotal !== undefined || patch.depositAmount !== undefined) fields.push("balanceDue");
  return fields.every(function(field) {
    var left = persisted[field] === undefined ? null : persisted[field];
    var right = expected[field] === undefined ? null : expected[field];
    return left === right;
  });
}

function parseTorontoLocalDateTime_(dateString, timeString) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(timeString)) {
    throw new Error("Calendar requires a valid proposed date and time.");
  }
  var dateParts = dateString.split("-").map(Number);
  var timeParts = timeString.split(":").map(Number);
  var year = dateParts[0];
  var month = dateParts[1];
  var day = dateParts[2];
  var hour = timeParts[0];
  var minute = timeParts[1];
  var target = Date.UTC(year, month - 1, day, hour, minute);
  var normalized = new Date(target);
  if (normalized.getUTCFullYear() !== year || normalized.getUTCMonth() !== month - 1 ||
      normalized.getUTCDate() !== day || normalized.getUTCHours() !== hour || normalized.getUTCMinutes() !== minute) {
    throw new Error("Calendar requires a real calendar date and time.");
  }

  var possibleOffsets = {};
  [-12, 12].forEach(function(hoursFromTarget) {
    var sample = new Date(target + hoursFromTarget * 3600000);
    var offset = Utilities.formatDate(sample, "America/Toronto", "Z");
    var match = String(offset).match(/^([+-])(\d{2}):?(\d{2})$/);
    if (match) {
      var minutes = Number(match[2]) * 60 + Number(match[3]);
      possibleOffsets[(match[1] === "-" ? -1 : 1) * minutes] = true;
    }
  });

  var expectedLocal = dateString + " " + timeString;
  var candidates = [];
  Object.keys(possibleOffsets).forEach(function(offsetText) {
    var candidate = new Date(target - Number(offsetText) * 60000);
    if (Utilities.formatDate(candidate, "America/Toronto", "yyyy-MM-dd HH:mm") === expectedLocal &&
        !candidates.some(function(existing) { return existing.getTime() === candidate.getTime(); })) {
      candidates.push(candidate);
    }
  });

  if (candidates.length === 0) throw new Error("Calendar time does not exist in Toronto time (DST gap or invalid date).");
  if (candidates.length > 1) throw new Error("Calendar time is ambiguous in Toronto time (DST repeated hour).");
  return candidates[0];
}

function buildJobId_(job) {
  var dateSeed = (job.preferredDate || formatDate_(new Date(), "yyyy-MM-dd"))
    .replace(/-/g, "")
    .slice(2);
  var requestSeed = (job.requestId || Utilities.getUuid())
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 6)
    .toUpperCase();

  return "JOB-" + dateSeed + "-" + requestSeed;
}

function nowIso_() {
  return new Date().toISOString();
}

function addDaysIso_(isoString, days) {
  var date = parseDate_(isoString) || new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString();
}

function parseDate_(value) {
  if (!value) {
    return null;
  }

  if (Object.prototype.toString.call(value) === "[object Date]") {
    return isNaN(value.getTime()) ? null : new Date(value.getTime());
  }

  var date = new Date(value);
  return isNaN(date.getTime()) ? null : date;
}

function buildCombinedDateTime_(dateValue, timeValue) {
  var datePart = normalizeDateField_(dateValue);
  if (!datePart) {
    return null;
  }

  var timePart = normalizeTimeField_(timeValue) || "00:00";
  return parseDate_(datePart + "T" + timePart + ":00");
}

function hasMeaningfulRowData_(record) {
  var fieldsToCheck = [
    "jobId",
    "requestId",
    "customerName",
    "phone",
    "email",
    "pickupAddress",
    "dropoffAddress",
    "preferredDate",
    "submittedAt",
  ];

  return fieldsToCheck.some(function(field) {
    var value = record[field];

    if (value === null || value === undefined || value === "") {
      return false;
    }

    if (Object.prototype.toString.call(value) === "[object Date]") {
      return !isNaN(value.getTime());
    }

    return String(value).trim() !== "";
  });
}

function ensureHeaders_(sheet, headers) {
  var currentHeaders = sheet.getLastColumn() > 0
    ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    : [];
  // Billing cells can be appended independently. Relabeling existing columns
  // would reinterpret every other row's payment evidence on the next save.
  var present = currentHeaders.map(findCanonicalField_);
  var missing = headers.filter(function(header) { return present.indexOf(header) === -1; });
  if (missing.length) sheet.getRange(1, currentHeaders.length + 1, 1, missing.length).setValues([missing]);
}

function serializeForSheet_(job, headers) {
  return headers.map(function(header) {
    var field = findCanonicalField_(header);
    var value = field ? job[field] : "";

    if (field === "serviceDetails" || field === "riskFlags" || field === "squareDepositEvidence" || field === "squareBilling" || field === "communications" || field === "terminalState") {
      return value && (Object.keys(value).length || value.length) ? JSON.stringify(value) : "";
    }

    // Force numeric-looking phone numbers, names and notes to remain text.
    if (typeof value === "string" && value && ["customerName", "phone", "email", "serviceType",
        "pickupAddress", "dropoffAddress", "additionalNotes", "operatorNotes", "requestId", "jobId"].indexOf(field) !== -1) {
      return "'" + value;
    }
    return value === null || value === undefined ? "" : sheetLiteral_(value);
  });
}

function findRowIndex_(rows, headerMap, job) {
  var jobIdIndex = findHeaderIndex_(headerMap, HEADER_ALIASES.jobId);
  var requestIdIndex = findHeaderIndex_(headerMap, HEADER_ALIASES.requestId);

  if (requestIdIndex < 0 || !isValidDashboardId_(job.requestId)) throw new Error("Missing Request ID.");
  var match = -1;
  rows.forEach(function(row, index) {
    if (row[requestIdIndex] !== job.requestId) return;
    if (match !== -1 || (row[jobIdIndex] && row[jobIdIndex] !== job.jobId)) {
      throw new Error("Duplicate or mismatched booking identity.");
    }
    match = index;
  });
  return match;
}

function getHeaderMap_(headers) {
  var map = {};

  headers.forEach(function(header, index) {
    if (header !== "" && !Object.prototype.hasOwnProperty.call(map, String(header))) {
      map[String(header)] = index;
    }
  });

  return map;
}

function findHeaderIndex_(headerMap, aliases) {
  for (var index = 0; index < aliases.length; index += 1) {
    if (Object.prototype.hasOwnProperty.call(headerMap, aliases[index])) {
      return headerMap[aliases[index]];
    }
  }

  return -1;
}

function findCanonicalField_(header) {
  var fields = Object.keys(HEADER_ALIASES);

  for (var index = 0; index < fields.length; index += 1) {
    var field = fields[index];
    if (HEADER_ALIASES[field].indexOf(header) !== -1) {
      return field;
    }
  }

  return null;
}

function mergeObjects_(base, override) {
  var merged = {};
  var source = base || {};
  var patch = override || {};

  CANONICAL_HEADERS.forEach(function(field) {
    if (Object.prototype.hasOwnProperty.call(patch, field) && patch[field] !== undefined && patch[field] !== null && patch[field] !== "") {
      merged[field] = patch[field];
      return;
    }

    if (Object.prototype.hasOwnProperty.call(patch, field) && (field === "depositLink" || field === "operatorNotes" || field === "balanceCollected" || field === "quoteTotal" || field === "depositAmount" || field === "balanceDue" || field === "actualDurationHours")) {
      merged[field] = patch[field];
      return;
    }

    merged[field] = source[field];
  });

  return merged;
}

function assertAuthorized_(request) {
  var configuredToken = getConfig_().apiToken;
  if (!configuredToken || configuredToken.length < 32) {
    throw new Error("Dashboard API token is not configured.");
  }

  var candidate = request && request.token;

  if (typeof candidate !== "string" || !constantTimeEquals_(candidate, String(configuredToken))) {
    throw new Error("Unauthorized.");
  }
}

function constantTimeEquals_(left, right) {
  left = String(left || "");
  right = String(right || "");
  var difference = left.length ^ right.length;
  var maxLength = Math.max(left.length, right.length);
  for (var i = 0; i < maxLength; i += 1) {
    difference |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  }
  return difference === 0;
}

function validateDashboardPayload_(action, payload) {
  var allowedActions = [
    "createBilling", "linkBilling", "reconcileBilling",
    CONFIG.actions.listJobs,
    CONFIG.actions.sendDeposit,
    CONFIG.actions.verifyDeposit,
    CONFIG.actions.confirmBooking,
    CONFIG.actions.completeJob,
    CONFIG.actions.updateBooking,
    CONFIG.actions.communication,
    CONFIG.actions.markLost,
    CONFIG.actions.cancelBooking,
    CONFIG.actions.correctTerminalReason,
  ];
  if (allowedActions.indexOf(action) === -1) {
    throw new Error("Unsupported action.");
  }

  var allowedFields = ["action", "token"];
  if (["createBilling", "linkBilling", "reconcileBilling"].indexOf(action) !== -1) {
    allowedFields.push("requestId");
    if (!isValidDashboardId_(payload.requestId)) throw new Error("A valid Request ID is required.");
    if (action === "linkBilling") {
      allowedFields.push("invoiceId");
      if (typeof payload.invoiceId !== "string" || !/^[A-Za-z0-9_:-]{1,192}$/.test(payload.invoiceId)) throw new Error("Invalid invoice ID.");
    }
  } else if ([CONFIG.actions.markLost, CONFIG.actions.cancelBooking, CONFIG.actions.correctTerminalReason].indexOf(action) !== -1) {
    allowedFields.push("requestId", "reasonCode", "reasonNote");
    if (!isValidDashboardId_(payload.requestId) || payload.jobId !== undefined) throw new Error("A valid Request ID is required.");
    var reasons = action === CONFIG.actions.markLost ? ["PRICE", "NO_RESPONSE", "SCHEDULE", "SERVICE_FIT", "OTHER"] :
      action === CONFIG.actions.cancelBooking ? ["CUSTOMER_REQUEST", "WEATHER", "STAFFING", "DUPLICATE", "OTHER"] :
      ["PRICE", "NO_RESPONSE", "SCHEDULE", "SERVICE_FIT", "CUSTOMER_REQUEST", "WEATHER", "STAFFING", "DUPLICATE", "OTHER"];
    if (reasons.indexOf(payload.reasonCode) === -1 || typeof payload.reasonNote !== "string" ||
        payload.reasonNote.trim().length < 5 || payload.reasonNote.length > 500 || /[\u0000-\u001f\u007f]/.test(payload.reasonNote)) throw new Error("Invalid terminal reason.");
  } else if (action === CONFIG.actions.verifyDeposit) {
    allowedFields.push("requestId", "paymentId");
    if (!isValidDashboardId_(payload.requestId) || typeof payload.paymentId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(payload.paymentId)) {
      throw new Error("A Request ID and valid Square payment ID are required.");
    }
  } else if (action !== CONFIG.actions.listJobs) {
    allowedFields.push("jobId", "requestId");
    if (action === CONFIG.actions.updateBooking) {
      allowedFields.push("preferredDate", "preferredTime", "estimatedTimeHours", "quoteTotal", "depositAmount", "operatorNotes", "actualDurationHours", "balanceCollected");
    }
    if (action === CONFIG.actions.sendDeposit) {
      allowedFields.push("quoteTotal", "depositAmount", "balanceDue", "depositLink");
    }
    if (action === CONFIG.actions.completeJob) {
      allowedFields.push("actualDurationHours");
    }
    if (action === CONFIG.actions.communication) {
      allowedFields.push("operation", "kind", "channel", "language", "messageId", "deliveryStatus", "policyConfirmed");
      if (["approve", "resolve"].indexOf(payload.operation) === -1) throw new Error("Invalid communication operation.");
      if (payload.operation === "approve") {
        if (["QUOTE_DEPOSIT", "CONFIRMATION", "RESCHEDULE", "COMPLETION_BALANCE", "CANCELLATION", "LOST_CLOSURE"].indexOf(payload.kind) === -1 ||
            ["EMAIL", "QUO"].indexOf(payload.channel) === -1 || ["en", "fr"].indexOf(payload.language) === -1 ||
            payload.messageId !== undefined || payload.deliveryStatus !== undefined || payload.policyConfirmed !== true) throw new Error("Invalid communication approval.");
      } else if (typeof payload.messageId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(payload.messageId) ||
                 ["SENT", "FAILED"].indexOf(payload.deliveryStatus) === -1 ||
                 payload.kind !== undefined || payload.channel !== undefined || payload.language !== undefined || payload.policyConfirmed !== undefined) throw new Error("Invalid communication outcome.");
    }
    if (!isValidDashboardId_(payload.requestId)) {
      throw new Error("A valid Request ID is required.");
    }
    if (payload.jobId !== undefined && !isValidDashboardId_(payload.jobId)) {
      throw new Error("Invalid job ID.");
    }
  }

  Object.keys(payload).forEach(function(key) {
    if (allowedFields.indexOf(key) === -1) {
      throw new Error("Unsupported request field.");
    }
  });

  if (action === CONFIG.actions.updateBooking) {
    if (!Object.keys(payload).some(function(key) { return ["action", "requestId", "jobId", "token"].indexOf(key) < 0; })) throw new Error("No changes supplied.");
    var date = payload.preferredDate;
    if (date !== undefined && (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(new Date(date + "T12:00:00Z").getTime()) || new Date(date + "T12:00:00Z").toISOString().slice(0,10) !== date)) throw new Error("Invalid proposed date.");
    if (payload.preferredTime !== undefined && (typeof payload.preferredTime !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(payload.preferredTime))) throw new Error("Invalid proposed time.");
    if (payload.estimatedTimeHours !== undefined && !DashboardContracts.hours(payload.estimatedTimeHours, 24)) throw new Error("Invalid estimated duration.");
    if (payload.operatorNotes !== undefined && (typeof payload.operatorNotes !== "string" || payload.operatorNotes.length > 5000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(payload.operatorNotes))) throw new Error("Invalid notes.");
    if (payload.actualDurationHours !== undefined && payload.actualDurationHours !== null && payload.actualDurationHours <= 0) throw new Error("Explicit actual duration required.");
    if (payload.balanceCollected !== undefined && typeof payload.balanceCollected !== "boolean") throw new Error("Invalid balance state.");
    ["quoteTotal", "depositAmount", "actualDurationHours"].forEach(function(field) {
      var value = payload[field];
      if (value !== undefined && value !== null && (typeof value !== "number" || !isFinite(value) || value < 0 || value > (field === "actualDurationHours" ? 1000 : 100000000))) throw new Error("Invalid " + field);
    });
    ["quoteTotal", "depositAmount"].forEach(function(field) {
      if (payload[field] !== undefined && payload[field] !== null && !isValidMoneyAmount_(payload[field])) {
        throw new Error("Invalid " + field + ". Use a CAD amount with at most two decimal places.");
      }
    });
  }
  if (action === CONFIG.actions.sendDeposit) {
    ["quoteTotal", "depositAmount", "balanceDue"].forEach(function(field) {
      var value = payload[field];
      if (!isValidMoneyAmount_(value)) {
        throw new Error("Invalid quote or deposit amount.");
      }
    });
    if (payload.depositAmount > payload.quoteTotal) throw new Error("Deposit cannot exceed quote.");
    var expectedBalanceDue = Math.max(Math.round((payload.quoteTotal - payload.depositAmount) * 100) / 100, 0);
    if (Math.round(payload.balanceDue * 100) !== Math.round(expectedBalanceDue * 100)) {
      throw new Error("Balance due must equal quote total minus deposit amount.");
    }
    if (payload.depositLink !== undefined) {
      if (typeof payload.depositLink !== "string" || payload.depositLink.length > 2048) {
        throw new Error("Invalid payment link.");
      }
      if (payload.depositLink && !/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#][^\s]*)?$/i.test(payload.depositLink)) {
        throw new Error("Payment link must use HTTPS.");
      }
    }
  }

  if (action === CONFIG.actions.completeJob && !DashboardContracts.hours(payload.actualDurationHours, 1000)) {
    throw new Error("Explicit actual duration required.");
  }
}

function isValidDashboardId_(value) {
  return DashboardContracts.requestId(value);
}

function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

function formatDate_(date, pattern) {
  return Utilities.formatDate(date, getTimezone_(), pattern);
}

function getTimezone_() {
  return "America/Toronto";
}
