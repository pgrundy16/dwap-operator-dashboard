// @ts-check
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** Opaque CSPRNG token, 32 bytes. Only its hash is ever stored. */
export function newToken() {
  return randomBytes(32).toString("base64url");
}

/** @param {string} value */
export function sha256Hex(value) {
  return createHash("sha256").update(value).digest("hex");
}

/** Stable pseudonym for rate-limit keys and audit references; never reversible without the server key. @param {string} key @param {string} value */
export function pseudonym(key, value) {
  return createHmac("sha256", key).update(value).digest("hex").slice(0, 32);
}

/** @param {string} a @param {string} b */
export function safeEqual(a, b) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Deterministic JSON with sorted keys; the Apps Script verifier implements the identical algorithm. @param {unknown} value @returns {string} */
export function canonicalJson(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value !== null && typeof value === "object") {
    const record = /** @type {Record<string, unknown>} */ (value);
    return "{" + Object.keys(record).sort().filter(key => record[key] !== undefined)
      .map(key => JSON.stringify(key) + ":" + canonicalJson(record[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}
