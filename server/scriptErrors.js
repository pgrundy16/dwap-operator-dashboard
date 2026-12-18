// @ts-check
/** Maps a Script failure message to a curated, allowlisted message and HTTP status. Anything unrecognized is reported generically.
 * @param {string} message @returns {{ message: string | null, status: number, code: keyof typeof import("./errors.js").ERRORS, effect: "none" | "unknown" | "partial" | null }} */
export function classifyScriptError(message) {
  const calendarError = /^(?:Calendar (?:conflict:|requires |time is |event |has |synchronization )|Calendar for Jobs |Lead calendar |Lead event |Jobs event is saved|Jobs calendar event |Scheduled event |No calendar event |Cannot reschedule |Calendar updated but |Calendar or Sheet update failed|Booking edit failed and data rollback failed|Booking lifecycle update failed and rollback failed|Booking intake status rollback failed|Booking intake Request ID is missing or duplicated|Booking intake row was not found|Booking intake Sheet is missing|Duplicate Request ID in booking intake Sheet|The booking Sheet did not preserve|Booking Sheet schedule save failed)/.test(message)
    && message.length <= 450 ? message : null;
  const lifecycleError = /^Cannot (?:record deposit|confirm booking|complete job|edit booking|mark lost|cancel booking|correct terminal reason) from status [A-Z_]+\.$/.test(message) ? message : null;
  const notFoundError = message === "Job not found for request." ? message : null;
  const paymentError = /^Square deposit (?:is not configured for Sandbox|requires a recorded positive deposit|requires invoice reconciliation|requires a supported booking status|identity is missing or duplicated|payment cannot be replaced|lookup failed; retry verification|response was invalid|payment does not match this request|save could not be verified; reload and recheck)\.$/.test(message) ? message : null;
  const validationError = /^(Deposit cannot exceed quote\.|A quote is required before recording a deposit\.|Quote and deposit amounts are required\.|Balance due must equal quote total minus deposit amount\.|Explicit actual duration required\.|Record actual job duration before completion\.|Cannot reschedule a completed job\.|Balance may only be marked collected when the job is complete\.|Calendar time does not exist in Toronto time \(DST gap or invalid date\)\.|Saved booking values could not be verified(?: after reloading the Sheet)?\.)$/.test(message) ? message : null;
  const billingError = /^Square billing (?:is not configured for Sandbox|requires one intake and Jobs identity|requires a recorded quote and supported status|requires a saved customer name and email|amounts are locked; reconcile the existing invoice|identity or amounts do not match|provider request failed; reload and retry|response is invalid|save is uncertain; reload and reconcile|creation needs manual recovery|invoice cannot be replaced|requires an associated invoice|has too many payments for automatic reconciliation|(?:standalone deposit|existing payment) needs invoice recovery)\.$/.test(message) ? message : null;
  const billingDiagnostic = /^Square billing provider request failed: (?:CREATE_CUSTOMER|CREATE_ORDER|CREATE_INVOICE|PUBLISH_INVOICE|GET_INVOICE|GET_ORDER|GET_PAYMENT|GET_REFUND|LIST_LOCATIONS|LIST_INVOICES|PROVIDER_REQUEST) \/ HTTP (?:[1-5]\d{2}|UNAVAILABLE) \/ (?:UNAUTHORIZED|ACCESS_TOKEN_EXPIRED|ACCESS_TOKEN_REVOKED|INSUFFICIENT_SCOPES|FORBIDDEN|NOT_FOUND|BAD_REQUEST|INVALID_VALUE|MISSING_REQUIRED_PARAMETER|INVALID_EMAIL_ADDRESS|INVALID_LOCATION|INVALID_LOCATION_ID|IDEMPOTENCY_KEY_REUSED|VERSION_MISMATCH|RATE_LIMITED|INTERNAL_SERVER_ERROR|SERVICE_UNAVAILABLE|PROVIDER_REJECTED|MALFORMED_RESPONSE|TRANSPORT_ERROR|SCRIPT_AUTHORIZATION_REQUIRED)\.$/.test(message) ? message : null;
  const communicationError = /^(?:Communication (?:requires an exact Request ID|policy check is required|is unavailable for this booking status|requires valid saved contact information|already approved or recorded; inspect history before retrying|outcome already recorded or missing|history needs review|save is uncertain; reload before retrying)\.|Invalid communication (?:operation|approval|outcome)\.)$/.test(message) ? message : null;
  const terminalError = /^(?:Terminal (?:change requires an exact Request ID|history needs manual review|transition is pending; retry it before correction|transition is pending; retry it before other changes|history is missing; reconcile manually|reason save is uncertain; reload before retrying|calendar identity is missing; reconcile manually|intent save is uncertain; reload before retrying|intent is invalid; reconcile manually|transition is pending with another reason; retry the saved transition|status save is uncertain; reload and retry|status already recorded; use reason correction|calendar event does not match this Request ID; reconcile manually|calendar event is still active; retry the transition)\.|(?:Cancellation requires the saved Jobs calendar event ID|Lost lead requires the saved lead calendar event ID|Jobs calendar status could not be verified; retry cancellation|Jobs calendar status is ambiguous; reconcile manually)\.|Invalid terminal reason(?: for this status)?\.)$/.test(message) ? message : null;
  const reconciliationError = [
    "Square deposit observation is stale or invalid. Reconcile manually.",
    "Square deposit observations conflict. Reconcile manually.",
    "Stored Square deposit evidence is invalid. Reconcile manually.",
    "Calendar identity is ambiguous. Reconcile manually.",
    "Missing or duplicate Request ID. Reconcile manually.",
    "Jobs Request ID has no intake row. Reconcile manually.",
    "Missing or ambiguous Request ID column.",
    "Cannot replace a workbook formula. Reconcile manually.",
  ].includes(message) ? message : null;
  const safeError = reconciliationError || calendarError || lifecycleError || notFoundError || validationError || paymentError || billingError || billingDiagnostic || communicationError || terminalError;
  const status0 = billingDiagnostic ? 502 : reconciliationError || calendarError || lifecycleError || paymentError || billingError || terminalError || communicationError ? 409 : notFoundError ? 404 : validationError ? 400 : 502;
  if (message === "The workbook is busy. Try again in a moment.") return { message, status: 503, code: "LOCK_BUSY", effect: "none" };
  // A message that says a save, status or provider outcome was not confirmed means the write may have happened: never "none".
  const unverified = !!safeError && (/could not be verified|save is uncertain|save could not be verified|status save is uncertain|reload and retry\.$/i.test(message) && !/^Calendar (?:conflict|requires)/.test(message));
  const savedButIncomplete = /^Jobs event is saved, but/.test(message);
  const manual = /manual|rollback failed|uncertain|needs invoice recovery|pending/i.test(message) || (unverified && !billingError) || savedButIncomplete;
  /** @type {keyof typeof import("./errors.js").ERRORS} */
  const code = !safeError ? "UPSTREAM_REJECTED" : billingDiagnostic ? "UPSTREAM_REJECTED" : notFoundError ? "RECORD_MISSING" : manual ? "RECONCILIATION_REQUIRED" : validationError ? "INVALID_INPUT"
    : "CONFLICT";
  /** @type {"none" | "unknown" | "partial" | null} */
  const effect = !safeError ? null : savedButIncomplete ? "partial" : unverified ? "unknown" : code === "RECONCILIATION_REQUIRED" ? "partial" : code === "UPSTREAM_REJECTED" ? null : "none";
  const status = code === "RECONCILIATION_REQUIRED" && status0 === 400 ? 409 : status0;
  return { message: safeError || null, status, code, effect };
}
