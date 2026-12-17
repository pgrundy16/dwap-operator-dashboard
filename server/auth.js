// @ts-check
import { createHmac, scryptSync, timingSafeEqual } from "node:crypto";

const COOKIE_NAME = "dwap_dashboard_session";
const SESSION_SECONDS = 12 * 60 * 60;

/** @param {import("./http.js").Response} res */
export function noStore(res) {
  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Vary", "Cookie");
  res.setHeader("X-Content-Type-Options", "nosniff");
}

/** @param {import("./http.js").Request} req */
export function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** @param {"DASHBOARD_SESSION_SECRET" | "DASHBOARD_PASSPHRASE"} name */
function secret(name) {
  const value = process.env[name];
  const min = name === "DASHBOARD_SESSION_SECRET" ? 32 : 16;
  if (!value || value.length < min) throw Error("Invalid server configuration.");
  return value;
}

/** @param {string} value */
function sign(value) {
  return createHmac("sha256", secret("DASHBOARD_SESSION_SECRET"))
    .update(value)
    .digest("base64url");
}

/** @param {string} left @param {string} right */
function secureEqual(left, right) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** @param {unknown} input */
export function validPassphrase(input) {
  const passphrase = secret("DASHBOARD_PASSPHRASE");
  if (typeof input !== "string" || !input || input.length > 1024) return false;
  const salt = "dwap-dashboard-passphrase-v1";
  const expected = scryptSync(passphrase, salt, 32);
  const candidate = scryptSync(input, salt, 32);
  return timingSafeEqual(expected, candidate);
}

/** @param {import("./http.js").Response} res */
export function setSession(res) {
  secret("DASHBOARD_SESSION_SECRET");
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const value = String(expires);
  const token = `${value}.${sign(value)}`;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${COOKIE_NAME}=${token}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=${SESSION_SECONDS}${secure}`);
  return expires;
}

/** @param {import("./http.js").Response} res */
export function clearSession(res) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0${secure}`);
}

/** @param {import("./http.js").Request} req */
export function sessionExpiresAt(req) {
  secret("DASHBOARD_SESSION_SECRET");
  const cookies = String(req.headers.cookie || "").split(";").map((part) => part.trim());
  const matching = cookies.filter((part) => part.startsWith(`${COOKIE_NAME}=`));
  const raw = matching[0];
  if (!raw || matching.length !== 1) return null;
  const token = raw.slice(COOKIE_NAME.length + 1);
  const [expires, signature, extra] = token.split(".");
  if (extra !== undefined || !expires || !/^\d{1,10}$/.test(expires) || !signature) return null;
  if (Number(expires) <= Math.floor(Date.now() / 1000)) return null;
  return secureEqual(signature, sign(expires)) ? Number(expires) : null;
}

/** @param {import("./http.js").Request} req */
export function isAuthenticated(req) {
  return sessionExpiresAt(req) !== null;
}
