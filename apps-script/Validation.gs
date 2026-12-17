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
