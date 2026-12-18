// @ts-check
import { randomUUID } from "node:crypto";

/** Closed catalogue of operator-facing failures (docs/m6.5/RELIABILITY.md). Messages are curated; no exception text, provider detail or record data ever enters a response.
 * `effect` is the default claim about what the request changed: none (proven no change), unknown (dispatch possible) or partial (a durable stage is proven).
 * @typedef {"validation" | "authentication" | "authorization" | "missing" | "conflict" | "capacity" | "network" | "dependency" | "partial" | "internal"} Category
 * @typedef {{ status: number, category: Category, next: string, message: string }} Entry */

/** @type {Readonly<Record<string, Entry>>} */
export const ERRORS = Object.freeze({
  INVALID_INPUT: { status: 400, category: "validation", next: "edit", message: "Invalid booking action or fields." },
  BODY_TOO_LARGE: { status: 413, category: "validation", next: "edit", message: "Request body is too large." },
  UNSUPPORTED_MEDIA: { status: 415, category: "validation", next: "refresh", message: "Invalid JSON request or size." },
  METHOD_UNSUPPORTED: { status: 405, category: "validation", next: "refresh", message: "Method not allowed." },
  SESSION_EXPIRED: { status: 401, category: "authentication", next: "sign_in", message: "Please sign in again." },
  LOGIN_REJECTED: { status: 401, category: "authentication", next: "sign_in", message: "Sign-in could not be completed. Try again or ask an administrator." },
  STEP_UP_REQUIRED: { status: 403, category: "authentication", next: "step_up", message: "Confirm your identity again to continue." },
  ORIGIN_DENIED: { status: 403, category: "authorization", next: "refresh", message: "Request origin was rejected." },
  ACTION_DENIED: { status: 403, category: "authorization", next: "manual_review", message: "Your role cannot perform this action." },
  RECORD_MISSING: { status: 404, category: "missing", next: "refresh", message: "Job not found for request." },
  LOCK_BUSY: { status: 503, category: "capacity", next: "wait", message: "The workbook is busy. Try again in a moment." },
  CONFLICT: { status: 409, category: "conflict", next: "refresh", message: "The job changed or cannot move to that state. Refresh and review before retrying." },
  RECONCILIATION_REQUIRED: { status: 409, category: "partial", next: "reconcile", message: "A previous step needs review before this can continue." },
  RATE_LIMITED: { status: 429, category: "capacity", next: "wait", message: "Too many requests. Wait a moment and try again." },
  SERVICE_CONFIGURATION: { status: 503, category: "dependency", next: "manual_review", message: "Dashboard data is not configured." },
  AUTH_UNAVAILABLE: { status: 503, category: "dependency", next: "wait", message: "Sign-in is temporarily unavailable." },
  UPSTREAM_UNAVAILABLE: { status: 502, category: "network", next: "inspect", message: "The job service is unavailable." },
  UPSTREAM_INVALID: { status: 502, category: "dependency", next: "inspect", message: "The job service returned an invalid response." },
  UPSTREAM_REJECTED: { status: 502, category: "dependency", next: "inspect", message: "The job service rejected the request." },
  DEADLINE_EXCEEDED: { status: 504, category: "network", next: "inspect", message: "The job service did not answer in time. Check the job before repeating the action." },
  INTERNAL_ERROR: { status: 500, category: "internal", next: "inspect", message: "Something went wrong. Check the job before repeating the action." },
});

/** @param {unknown} value @returns {value is string} */
export function correlationId(value) { return typeof value === "string" && /^[0-9a-f-]{36}$/.test(value); }

/**
 * @param {import("./http.js").Response} res
 * @param {keyof typeof ERRORS} code
 * @param {{ correlationId?: string, effect?: "none" | "unknown" | "partial", retryAfterSeconds?: number, message?: string }} [extra]
 */
export function sendError(res, code, extra = {}) {
  const entry = /** @type {Entry} */ (ERRORS[code]);
  if (extra.retryAfterSeconds) res.setHeader("Retry-After", String(Math.min(3600, Math.max(1, Math.ceil(extra.retryAfterSeconds)))));
  return res.status(entry.status).json({
    ok: false, error: extra.message ?? entry.message, code, category: entry.category, next: entry.next,
    effect: extra.effect ?? "none", correlationId: extra.correlationId ?? randomUUID(),
  });
}
