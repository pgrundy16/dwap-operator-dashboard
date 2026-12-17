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
