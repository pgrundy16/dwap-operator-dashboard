function updateCommunication_(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(lockWaitMs_(30000));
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
