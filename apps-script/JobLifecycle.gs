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
  lock.waitLock(lockWaitMs_(20000));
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
  } finally {
    lock.releaseLock();
  }
}

function updateJobForDeposit_(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(lockWaitMs_(20000));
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

function confirmBooking_(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(lockWaitMs_(20000));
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

function completeJob_(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(lockWaitMs_(20000));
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

function updateTerminalState_(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(lockWaitMs_(20000));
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
        at: nowIso_(), actor: terminalActor_(), correction: true });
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
          !validTerminalActor_(state.pending.actor)) throw new Error("Terminal intent is invalid; reconcile manually.");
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
        reasonNote: payload.reasonNote.trim(), startedAt: nowIso_(), actor: terminalActor_() };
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

function matchesPayload_(job, payload) {
  return isValidDashboardId_(payload.requestId) && job.requestId === payload.requestId &&
    (payload.jobId === undefined || job.jobId === payload.jobId);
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

// Attribution: new records name the verified operator. Records written before individual sign-in keep the legacy literal and are never reassigned to a person.
function terminalActor_() {
  return currentActor_ ? "operator:" + currentActor_.id : "legacy_shared_session";
}

function validTerminalActor_(actor) {
  return actor === "authenticated_dashboard_session" || actor === "legacy_shared_session" || /^operator:[0-9a-f-]{36}$/.test(String(actor));
}
