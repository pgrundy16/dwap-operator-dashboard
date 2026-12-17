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
