// @ts-check
import { pseudonym, safeEqual, sha256Hex } from "./crypto.js";
import { randomUUID } from "node:crypto";
import { sendError } from "../errors.js";
import { getRuntime } from "./runtime.js";

export const SESSION_COOKIE = "dwap_session";
export const TX_COOKIE = "dwap_auth_tx";

/** Exact allowlist of HTTPS origins. Forwarded host headers are never consulted, and Sec-Fetch-Site must agree when present.
 * @param {import("../http.js").Request} req @param {string[]} origins */
export function sameOrigin(req, origins) {
  const origin = req.headers.origin;
  if (typeof origin !== "string" || !origins.includes(origin)) return false;
  const site = req.headers["sec-fetch-site"];
  return site === undefined || site === "same-origin";
}

/** Only the platform-set header is trusted: x-vercel-forwarded-for cannot be supplied by a client on Vercel. @param {import("../http.js").Request} req */
export function networkAddress(req) {
  const header = req.headers["x-vercel-forwarded-for"];
  const value = Array.isArray(header) ? header[0] : header;
  return typeof value === "string" && value.length <= 64 ? (value.split(",")[0] ?? "").trim() : "unknown";
}

/** @param {import("../http.js").Request} req @param {string} name */
export function cookie(req, name) {
  const matches = String(req.headers.cookie || "").split(";").map(part => part.trim()).filter(part => part.startsWith(name + "="));
  const only = matches.length === 1 ? (matches[0] ?? "").slice(name.length + 1) : "";
  return /^[A-Za-z0-9_-]{20,100}$/.test(only) ? only : null;
}

/** @param {import("../http.js").Response} res @param {string[]} cookies */
function setCookies(res, cookies) { res.setHeader("Set-Cookie", cookies); }

/** Host-only, HttpOnly, narrow path. Session is Strict; the transaction cookie must survive the provider's top-level redirect, so Lax. */
/** @param {import("./runtime.js").IdentityConfig} config @param {string} name @param {string} value @param {number} maxAge @param {"Strict" | "Lax"} sameSite @param {string} path */
function build(config, name, value, maxAge, sameSite, path) {
  return `${name}=${value}; HttpOnly; SameSite=${sameSite}; Path=${path}; Max-Age=${maxAge}${config.secure ? "; Secure" : ""}`;
}
/** @param {import("../http.js").Response} res @param {import("./runtime.js").IdentityConfig} c @param {string} value */
export function setSessionCookie(res, c, value, extra = /** @type {string[]} */ ([])) { setCookies(res, [build(c, SESSION_COOKIE, value, c.absoluteSeconds, "Strict", "/api"), ...extra]); }
/** @param {import("../http.js").Response} res @param {import("./runtime.js").IdentityConfig} c */
export function clearSessionCookie(res, c) { setCookies(res, [build(c, SESSION_COOKIE, "", 0, "Strict", "/api"), build(c, TX_COOKIE, "", 0, "Lax", "/api/auth")]); }
/** @param {import("../http.js").Response} res @param {import("./runtime.js").IdentityConfig} c @param {string} value */
export function setTxCookie(res, c, value) { setCookies(res, [build(c, TX_COOKIE, value, c.txSeconds, "Lax", "/api/auth")]); }
/** @param {import("../http.js").Response} res @param {import("./runtime.js").IdentityConfig} c */
export function clearTxCookie(res, c) { setCookies(res, [build(c, TX_COOKIE, "", 0, "Lax", "/api/auth")]); }

/** Atomic shared counter. When the store is unavailable the request is denied rather than admitted.
 * @param {import("./runtime.js").Runtime} rt @param {import("../http.js").Request} req @param {import("../http.js").Response} res
 * @param {string} bucket @param {string} subject @param {number} limit @param {number} windowSeconds @param {string} correlation */
export async function limited(rt, req, res, bucket, subject, limit, windowSeconds, correlation) {
  try {
    const key = `${bucket}:${pseudonym(rt.config.pseudonymKey, subject)}`;
    const hit = await rt.store.rateHit(key, windowSeconds, limit, rt.now());
    if (hit.allowed) return false;
    sendError(res, "RATE_LIMITED", { correlationId: correlation, retryAfterSeconds: hit.retryAfterSeconds });
    return true;
  } catch {
    sendError(res, "AUTH_UNAVAILABLE", { correlationId: correlation });
    return true;
  }
}

/** Resolves the live principal for this cookie, or answers 401. Deliberate activity slides the idle deadline.
 * @param {import("./runtime.js").Runtime} rt @param {import("../http.js").Request} req @param {{ touch: boolean }} options */
export async function principalFor(rt, req, options) {
  const token = cookie(req, SESSION_COOKIE);
  if (!token) return null;
  // Anything presenting a cookie reaches the identity store, so bound that per network before the lookup (flood protection).
  const hit = await rt.store.rateHit(`lookup:${pseudonym(rt.config.pseudonymKey, networkAddress(req))}`, 60, 240, rt.now());
  if (!hit.allowed) return null;
  const hash = sha256Hex(token);
  const now = new Date(rt.now());
  const principal = await rt.store.getPrincipal(hash, now, rt.config.scopeId);
  if (principal && options.touch) await rt.store.touchSession(hash, now, rt.config.idleSeconds);
  return principal;
}

export { randomUUID, safeEqual };
export function runtimeOrNull() { try { return getRuntime(); } catch { return null; } }
