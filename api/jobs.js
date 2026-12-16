import { validAppsScriptUrl } from "../server/appsScript.js";
import { isAuthenticated, noStore, sameOrigin } from "../server/auth.js";

const ACTIONS = new Set(["sendDeposit", "confirmBooking", "completeJob", "updateBooking", "verifyDeposit", "createBilling", "linkBilling", "reconcileBilling", "communication", "markLost", "cancelBooking", "correctTerminalReason"]);
const MAX_BODY_BYTES = 16 * 1024;
const MAX_IDENTIFIER_LENGTH = 128;
const MAX_PAYMENT_LINK_LENGTH = 2048;
const MAX_MONEY_AMOUNT = 100_000_000;

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isIdentifier(value) {
  return typeof value === "string" &&
    value === value.trim() && value.length > 0 &&
    value.length <= MAX_IDENTIFIER_LENGTH &&
    !/[\u0000-\u001f\u007f]/.test(value);
}

function isMoneyAmount(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= MAX_MONEY_AMOUNT &&
    Math.abs(value * 100 - Math.round(value * 100)) < 0.000001;
}


function requestBodySize(req) {
  const declaredSize = Number(req.headers["content-length"] || 0);
  if (Number.isFinite(declaredSize) && declaredSize > 0) return declaredSize;
  try {
    return Buffer.byteLength(JSON.stringify(req.body ?? null), "utf8");
  } catch {
    return MAX_BODY_BYTES + 1;
  }
}

function validateActionPayload(body) {
  if (!isPlainObject(body)) return { error: "A JSON object is required." };
  const { action } = body;
  if (!ACTIONS.has(action)) return { error: "Unsupported action." };

  const billingAction = ["createBilling", "linkBilling", "reconcileBilling"].includes(action);
  const allowed = action === "communication"
    ? new Set(["action", "requestId", "operation", "kind", "channel", "language", "messageId", "deliveryStatus", "policyConfirmed"])
    : ["markLost", "cancelBooking", "correctTerminalReason"].includes(action)
    ? new Set(["action", "requestId", "reasonCode", "reasonNote"])
    : billingAction
    ? new Set(action === "linkBilling" ? ["action", "requestId", "invoiceId"] : ["action", "requestId"])
    : action === "verifyDeposit"
    ? new Set(["action", "requestId", "paymentId"])
    : action === "updateBooking"
    ? new Set(["action", "jobId", "requestId", "preferredDate", "preferredTime", "estimatedTimeHours", "quoteTotal", "depositAmount", "operatorNotes", "actualDurationHours", "balanceCollected"])
    : action === "sendDeposit"
    ? new Set(["action", "jobId", "requestId", "quoteTotal", "depositAmount", "balanceDue", "depositLink"])
    : action === "completeJob"
      ? new Set(["action", "jobId", "requestId", "actualDurationHours"])
      : new Set(["action", "jobId", "requestId"]);
  if (Object.keys(body).some((key) => !allowed.has(key))) {
    return { error: "The request contains unsupported fields." };
  }

  if (!isIdentifier(body.requestId) ||
      (body.jobId !== undefined && !isIdentifier(body.jobId))) {
    return { error: "A valid Request ID is required." };
  }

  const normalized = { action };
  if (body.jobId !== undefined) normalized.jobId = body.jobId.trim();
  if (body.requestId !== undefined) normalized.requestId = body.requestId.trim();

  if (billingAction) {
    if (!isIdentifier(body.requestId)) return { error: "A valid Request ID is required." };
    if (action === "linkBilling") {
      if (typeof body.invoiceId !== "string" || !/^[A-Za-z0-9_:-]{1,192}$/.test(body.invoiceId)) return { error: "Invalid invoice ID." };
      normalized.invoiceId = body.invoiceId;
    }
  }

  if (action === "communication") {
    if (!isIdentifier(body.requestId)) return { error: "A valid Request ID is required." };
    if (body.operation === "approve") {
      if (!["QUOTE_DEPOSIT", "CONFIRMATION", "RESCHEDULE", "COMPLETION_BALANCE", "CANCELLATION", "LOST_CLOSURE"].includes(body.kind) ||
          !["EMAIL", "QUO"].includes(body.channel) || !["en", "fr"].includes(body.language) ||
          body.messageId !== undefined || body.deliveryStatus !== undefined || body.policyConfirmed !== true) return { error: "Invalid communication approval." };
      Object.assign(normalized, { operation: body.operation, kind: body.kind, channel: body.channel, language: body.language, policyConfirmed: true });
    } else if (body.operation === "resolve" && typeof body.messageId === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(body.messageId) &&
               ["SENT", "FAILED"].includes(body.deliveryStatus) && body.kind === undefined && body.channel === undefined && body.language === undefined && body.policyConfirmed === undefined) {
      Object.assign(normalized, { operation: body.operation, messageId: body.messageId, deliveryStatus: body.deliveryStatus });
    } else return { error: "Invalid communication outcome." };
  }

  if (["markLost", "cancelBooking", "correctTerminalReason"].includes(action)) {
    const reasons = action === "markLost" ? ["PRICE", "NO_RESPONSE", "SCHEDULE", "SERVICE_FIT", "OTHER"] :
      action === "cancelBooking" ? ["CUSTOMER_REQUEST", "WEATHER", "STAFFING", "DUPLICATE", "OTHER"] :
      ["PRICE", "NO_RESPONSE", "SCHEDULE", "SERVICE_FIT", "CUSTOMER_REQUEST", "WEATHER", "STAFFING", "DUPLICATE", "OTHER"];
    if (!isIdentifier(body.requestId) || body.jobId !== undefined || !reasons.includes(body.reasonCode) ||
        typeof body.reasonNote !== "string" || body.reasonNote.trim().length < 5 || body.reasonNote.length > 500 ||
        /[\u0000-\u001f\u007f]/.test(body.reasonNote)) return { error: "Invalid terminal reason or Request ID." };
    normalized.reasonCode = body.reasonCode;
    normalized.reasonNote = body.reasonNote.trim();
  }

  if (action === "verifyDeposit") {
    if (!isIdentifier(body.requestId) || typeof body.paymentId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(body.paymentId)) {
      return { error: "A Request ID and valid Square payment ID are required." };
    }
    normalized.paymentId = body.paymentId;
  }

  if (action === "updateBooking") {
    const fields = ["preferredDate", "preferredTime", "estimatedTimeHours", "quoteTotal", "depositAmount", "operatorNotes", "actualDurationHours", "balanceCollected"];
    if (!fields.some((field) => Object.hasOwn(body, field))) return { error: "No changes supplied." };
    for (const field of fields) {
      if (!Object.hasOwn(body, field)) continue;
      const value = body[field];
      if (field === "preferredDate") {
        if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || (Number.isNaN(new Date(value + "T12:00:00Z").getTime()) || new Date(value + "T12:00:00Z").toISOString().slice(0, 10) !== value)) return { error: "Invalid proposed date." };
      } else if (field === "preferredTime") {
        if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return { error: "Invalid proposed time." };
      } else if (field === "operatorNotes") {
        if (typeof value !== "string" || value.length > 5000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) return { error: "Invalid operator notes." };
      } else if (field === "balanceCollected") {
        if (typeof value !== "boolean") return { error: "Balance-collected must be true or false." };
      } else if (field === "actualDurationHours" && value !== null && value <= 0) {
        return { error: "Actual duration must be greater than zero." };
      } else if (field === "estimatedTimeHours") {
        if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 24) return { error: "Estimated duration must be greater than zero and no more than 24 hours." };
      } else if (value !== null && (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > (field === "actualDurationHours" ? 1000 : MAX_MONEY_AMOUNT))) {
        return { error: "Invalid " + field + "." };
      }
      if (["quoteTotal", "depositAmount"].includes(field) && value !== null && !isMoneyAmount(value)) {
        return { error: "Invalid " + field + ". Use a CAD amount with at most two decimal places." };
      }
      normalized[field] = value;
    }
  }

  if (action === "sendDeposit") {
    for (const field of ["quoteTotal", "depositAmount", "balanceDue"]) {
      if (!isMoneyAmount(body[field])) {
        return { error: `${field} must be between 0 and ${MAX_MONEY_AMOUNT}.` };
      }
      normalized[field] = body[field];
    }
    if (body.depositAmount > body.quoteTotal) return { error: "Deposit cannot exceed quote." };
    const expectedBalance = Math.max(Math.round((body.quoteTotal - body.depositAmount) * 100) / 100, 0);
    if (Math.round(body.balanceDue * 100) !== Math.round(expectedBalance * 100)) {
      return { error: "Balance due must equal quote total minus deposit amount." };
    }

    if (body.depositLink !== undefined) {
      if (typeof body.depositLink !== "string" || body.depositLink.length > MAX_PAYMENT_LINK_LENGTH) {
        return { error: "The payment link is invalid." };
      }
      const link = body.depositLink.trim();
      if (link) {
        try {
          const parsedLink = new URL(link);
          if (parsedLink.protocol !== "https:" || parsedLink.username || parsedLink.password) {
            return { error: "The payment link must be a credential-free HTTPS URL." };
          }
        } catch {
          return { error: "The payment link must be a valid HTTPS URL." };
        }
      }
      normalized.depositLink = link;
    } else {
      normalized.depositLink = "";
    }
  }

  if (action === "completeJob" && body.actualDurationHours !== undefined) {
    if (typeof body.actualDurationHours !== "number" ||
        !Number.isFinite(body.actualDurationHours) ||
        body.actualDurationHours < 0 ||
        body.actualDurationHours > 1000) {
      return { error: "Actual duration must be between 0 and 1000 hours." };
    }
    normalized.actualDurationHours = body.actualDurationHours;
  }

  return { payload: normalized };
}

export default async function handler(req, res) {
  noStore(res);

  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ ok: false, error: "Method not allowed." });
  }

  try {
    if (!isAuthenticated(req)) {
      return res.status(401).json({ ok: false, error: "Please sign in again." });
    }
  } catch {
    return res.status(503).json({ ok: false, error: "Dashboard authentication is not configured." });
  }

  if (req.method === "POST" && !sameOrigin(req)) {
    return res.status(403).json({ ok: false, error: "Request origin was rejected." });
  }

  if (req.method === "POST" && requestBodySize(req) > MAX_BODY_BYTES) {
    return res.status(413).json({ ok: false, error: "Request body is too large." });
  }

  const config = {
    url: validAppsScriptUrl(process.env.DASHBOARD_APPS_SCRIPT_URL || ""),
    token: process.env.DASHBOARD_API_TOKEN,
  };
  if (!config.url || !config.token || config.token.length < 32) {
    return res.status(503).json({ ok: false, error: "Dashboard data is not configured." });
  }

  let action = "listJobs";
  let actionPayload = {};
  if (req.method === "POST") {
    const validation = validateActionPayload(req.body);
    if (validation.error) {
      return res.status(400).json({ ok: false, error: validation.error });
    }
    action = validation.payload.action;
    actionPayload = validation.payload;
  }

  try {
    const upstream = await fetch(config.url, {
      method: "POST",
      headers: {
        "Accept": "application/json",
        "Content-Type": "text/plain;charset=utf-8",
      },
      body: JSON.stringify({ ...actionPayload, action, token: config.token }),
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
    });
    if (!upstream.ok) {
      return res.status(502).json({ ok: false, error: "Could not reach the job service." });
    }

    const data = await upstream.json();
    if (!isPlainObject(data) || data.ok !== true) {
      const message = typeof data?.error === "string" ? data.error : "";
      // Only return explicitly classified calendar errors; never echo arbitrary
      // upstream exceptions that might reveal spreadsheet or customer details.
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
      const status = billingDiagnostic ? 502 : reconciliationError || calendarError || lifecycleError || paymentError || billingError || terminalError || communicationError ? 409 : notFoundError ? 404 : validationError ? 400 : 502;
      return res.status(status).json({
        ok: false,
        error: safeError || "The job service rejected the request.",
      });
    }
    if (req.method === "GET") {
      if (!Array.isArray(data.jobs) || (data.identityIssueCount !== undefined &&
          (!Number.isSafeInteger(data.identityIssueCount) || data.identityIssueCount < 0))) {
        return res.status(502).json({ ok: false, error: "The job service returned an invalid jobs list." });
      }
      return res.status(200).json({
        ok: true, jobs: data.jobs,
        ...(data.identityIssueCount ? { identityIssueCount: data.identityIssueCount } : {}),
      });
    }
    if (!isPlainObject(data.job)) {
      return res.status(502).json({ ok: false, error: "The job service returned an invalid response." });
    }
    return res.status(200).json({ ok: true, job: data.job });
  } catch {
    return res.status(502).json({ ok: false, error: "The job service is unavailable." });
  }
}
