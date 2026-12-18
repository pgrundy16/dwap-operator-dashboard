// @ts-check
/** @param {unknown} value @returns {value is import("./domain.js").RequestId} */
export function requestId(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 128 &&
    value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value);
}

/** @param {unknown} value */
export function cents(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100000000) return null;
  const rounded = Math.round(value * 100);
  return Math.abs(value * 100 - rounded) < 0.000001 ? rounded : null;
}

/** @param {unknown} value @param {number} maximum */
export function hours(value, maximum) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= maximum &&
    (maximum !== 24 || value * 3600000 >= 1);
}

/** @param {unknown} value */
export function dateOnly(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(value + "T12:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
export function object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** @param {unknown} value @param {number} [depth] @returns {boolean} */
export function safeTree(value, depth = 0) {
  if (depth > 8) return false;
  if (Array.isArray(value)) return value.length <= 200 && value.every(child => safeTree(child, depth + 1));
  if (!object(value)) return typeof value === "number" ? Number.isFinite(value) : value === null || typeof value === "boolean" || (typeof value === "string" && value.length <= 10000);
  const keys = Object.keys(value);
  return keys.length <= 128 && keys.every(key => key.length <= 128 && !["__proto__", "prototype", "constructor"].includes(key) && safeTree(value[key], depth + 1));
}

/** @param {unknown} value */
export function instant(value) {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value) &&
    value.length <= 64 && dateOnly(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
}

/** @param {unknown} value */
export function status(value) {
  return typeof value === "string" && ["NEW", "DEPOSIT_SENT", "CONFIRMED", "DONE", "LOST", "CANCELLED"].includes(value);
}

/** @param {unknown} value */
export function messageHistory(value) {
  if (!Array.isArray(value) || value.length > 100) return false;
  const seen = new Set();
  for (const entry of value) {
    if (!object(entry) || !requestId(entry.id) || seen.has(entry.id) ||
        !["PENDING_EXTERNAL", "SENT", "FAILED"].some(s => s === entry.status) ||
        !["QUOTE_DEPOSIT", "CONFIRMATION", "RESCHEDULE", "COMPLETION_BALANCE", "CANCELLATION", "LOST_CLOSURE"].some(s => s === entry.kind) ||
        !["EMAIL", "QUO"].some(s => s === entry.channel) || !["en", "fr"].some(s => s === entry.language) ||
        !instant(entry.approvedAt) || (entry.status === "PENDING_EXTERNAL" ? Boolean(entry.resolvedAt) : !instant(entry.resolvedAt))) return false;
    seen.add(entry.id);
  }
  return true;
}

/** @param {unknown} value */
export function paymentLink(value) {
  return typeof value === "string" && value.length <= 2048 &&
    (value === "" || /^https:\/\/[a-z0-9.-]+(?::\d{1,5})?(?:[/?#][^\s\\]*)?$/i.test(value));
}

/** @param {unknown} body @returns {body is import("./domain.js").Command} */
export function command(body) {
  if (!object(body) || !requestId(body.requestId) || !safeTree(body)) return false;
  const { action, jobId } = body;
  const keys = Object.keys(body);
  /** @param {string[]} fields */
  const exact = fields => keys.every(key => ["action", "requestId", ...fields].includes(key));
  if (jobId !== undefined && !requestId(jobId)) return false;
  switch (action) {
    case "confirmBooking": return exact(["jobId"]);
    case "completeJob": return exact(["jobId", "actualDurationHours"]) && hours(body.actualDurationHours, 1000);
    case "createBilling":
    case "reconcileBilling": return exact([]);
    case "linkBilling": return exact(["invoiceId"]) && typeof body.invoiceId === "string" && /^[A-Za-z0-9_:-]{1,192}$/.test(body.invoiceId);
    case "verifyDeposit": return exact(["paymentId"]) && typeof body.paymentId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(body.paymentId);
    case "communication":
      if (body.operation === "resolve") return exact(["operation", "messageId", "deliveryStatus"]) &&
        typeof body.messageId === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(body.messageId) &&
        (body.deliveryStatus === "SENT" || body.deliveryStatus === "FAILED");
      return body.operation === "approve" && exact(["operation", "kind", "channel", "language", "policyConfirmed"]) &&
        body.policyConfirmed === true && (body.channel === "EMAIL" || body.channel === "QUO") &&
        (body.language === "en" || body.language === "fr") && typeof body.kind === "string" &&
        ["QUOTE_DEPOSIT", "CONFIRMATION", "RESCHEDULE", "COMPLETION_BALANCE", "CANCELLATION", "LOST_CLOSURE"].includes(body.kind);
    case "markLost":
    case "cancelBooking":
    case "correctTerminalReason":
      return exact(["reasonCode", "reasonNote"]) && typeof body.reasonNote === "string" &&
        body.reasonNote.trim().length >= 5 && body.reasonNote.length <= 500 && !/[\u0000-\u001f\u007f]/.test(body.reasonNote) &&
        typeof body.reasonCode === "string" && (body.reasonCode === "OTHER" ||
          (action !== "cancelBooking" && ["PRICE", "NO_RESPONSE", "SCHEDULE", "SERVICE_FIT"].includes(body.reasonCode)) ||
          (action !== "markLost" && ["CUSTOMER_REQUEST", "WEATHER", "STAFFING", "DUPLICATE"].includes(body.reasonCode)));
    case "sendDeposit": {
      const quote = cents(body.quoteTotal), deposit = cents(body.depositAmount);
      return exact(["jobId", "quoteTotal", "depositAmount", "balanceDue", "depositLink"]) &&
        quote !== null && deposit !== null && deposit <= quote && cents(body.balanceDue) === quote - deposit &&
        (body.depositLink === undefined || paymentLink(body.depositLink));
    }
    case "updateBooking": {
      const changes = keys.filter(key => !["action", "requestId", "jobId"].includes(key));
      return changes.length > 0 && changes.every(key => {
        const value = body[key];
        switch (key) {
          case "preferredDate": return dateOnly(value);
          case "preferredTime": return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
          case "estimatedTimeHours": return hours(value, 24);
          case "actualDurationHours": return value === null || hours(value, 1000);
          case "quoteTotal":
          case "depositAmount": return value === null || cents(value) !== null;
          case "balanceCollected": return typeof value === "boolean";
          case "operatorNotes": return typeof value === "string" && value.length <= 5000 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value);
          default: return false;
        }
      });
    }
    default: return false;
  }
}

/** @param {unknown} input */
export function decimal(input) {
  if (typeof input === "string" && !/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(input)) return NaN;
  const amount = typeof input === "string" ? Number(input) : input;
  const minor = cents(amount);
  return minor === null ? NaN : minor / 100;
}

/** @param {unknown} quote @param {unknown} deposit */
export function draftBalance(quote, deposit) {
  if (quote === "") return "";
  const total = cents(decimal(quote));
  const paid = cents(decimal(deposit === "" || deposit == null ? 0 : deposit));
  return total === null || paid === null ? "" : Math.max(0, total - paid) / 100;
}

/** @param {unknown} value @param {boolean} [allowDemoActor] */
export function terminalLedger(value, allowDemoActor = false) {
  if (!object(value) || (value.schemaVersion !== undefined && value.schemaVersion !== 1)) return false;
  if (!Object.keys(value).length) return true;

  /** @param {Record<string, unknown>} entry */
  function validReason(entry) {
    const { target, reasonCode, reasonNote, actor } = entry;
    const reasons = target === "LOST" ? ["PRICE", "NO_RESPONSE", "SCHEDULE", "SERVICE_FIT", "OTHER"] :
      target === "CANCELLED" ? ["CUSTOMER_REQUEST", "WEATHER", "STAFFING", "DUPLICATE", "OTHER"] : [];
    return typeof reasonCode === "string" && reasons.includes(reasonCode) &&
      typeof reasonNote === "string" && reasonNote.trim().length >= 5 &&
      reasonNote.length <= 500 && !/[\u0000-\u001f\u007f]/.test(reasonNote) &&
      (actor === "authenticated_dashboard_session" || actor === "legacy_shared_session" || (typeof actor === "string" && /^operator:[0-9a-f-]{36}$/.test(actor)) || (allowDemoActor && actor === "demo_session"));
  }

  /** @param {Record<string, unknown>} entry */
  function validSource(entry) {
    return entry.target === "LOST" ? entry.source === "NEW" || entry.source === "DEPOSIT_SENT" :
      entry.source === "CONFIRMED";
  }

  if (!Array.isArray(value.history) || value.history.length > 21 ||
      !value.history.every(entry => object(entry) && validReason(entry) && instant(entry.at) &&
        (entry.correction === true ? entry.source === undefined || entry.source === entry.target :
          entry.correction === false && validSource(entry)))) return false;

  if (value.pending !== undefined && (!object(value.pending) || !validReason(value.pending) ||
      !validSource(value.pending) || !instant(value.pending.startedAt))) return false;

  const review = value.financialReview;
  return object(review) && typeof review.invoiceReviewRequired === "boolean" &&
    typeof review.refundReviewRequired === "boolean" && typeof review.balanceReviewRequired === "boolean" &&
    typeof review.cardFundsCentsAtTransition === "number" && Number.isSafeInteger(review.cardFundsCentsAtTransition) &&
    review.cardFundsCentsAtTransition >= 0 && review.cardFundsCentsAtTransition <= 1e10 &&
    (review.evidenceCheckedAt === "" || instant(review.evidenceCheckedAt));
}

/** @param {unknown} value @returns {value is number} */
export function validCadMinor(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 1e10;
}

/** @param {unknown} value */
export function squareCad(value) {
  return object(value) && value.currency === "CAD" && validCadMinor(value.amount) ? value.amount : null;
}
