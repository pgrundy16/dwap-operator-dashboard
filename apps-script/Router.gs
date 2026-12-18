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
  telemetryBegin_(request && request.payload);
  var output = routeRequest_(request);
  return output;
}

function routeRequest_(request) {
  try {
    if (!request || request.method !== "POST") {
      throw new Error("Method not allowed.");
    }
    if (request.payload && request.payload.action === "squareWebhook") {
      telemetryStage_("execute");
      telemetryLog_("forward", "started", "OK");
      return jsonResponse_(handleSquareWebhook_(request.payload));
    }
    assertAuthorized_(request.payload || {});
    currentActor_ = verifyAssertion_(request.payload || {});
    delete request.payload.assertion;
    telemetryStage_("validate");

    var action = request.payload.action;
    if (action === CONFIG.actions.listJobs) claimAssertion_();
    validateDashboardPayload_(action, request.payload || {});
    telemetryStage_("execute");
    telemetryLog_("dispatch", "started", "OK");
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
    // Waiting for the lock proves nothing was attempted, so the operator can safely try again.
    if (error && error.lockBusy_ === true) {
      telemetryFinish_(null, error);
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: "The workbook is busy. Try again in a moment." })).setMimeType(ContentService.MimeType.JSON);
    }
    return jsonResponse_({
      ok: false,
      error: error.message,
    });
  }
}

function jsonResponse_(payload) {
  telemetryFinish_(payload, null);
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}
