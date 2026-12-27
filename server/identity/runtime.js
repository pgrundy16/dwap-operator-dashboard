// @ts-check
import { createStore } from "./store.js";
import { createOidc } from "./oidc.js";
import { connectPostgres, identityDatabaseUrl } from "./db.js";

/** @typedef {{ issuer: string, origins: string[], secure: boolean, scopeId: string, subjectPrefix: string, pseudonymKey: string, relayKey: string, budgets?: { read: number, write: number, billing: number, billingEnv: number }, idleSeconds: number, absoluteSeconds: number, txSeconds: number }} IdentityConfig */
/** @typedef {{ store: import("./store.js").IdentityStore, oidc: import("./oidc.js").Oidc, now: () => number, config: IdentityConfig }} Runtime */

/** @type {Runtime | null} */
let current = null;

/** Tests inject doubles. Passing null resets to environment-based configuration. @param {Runtime | null} runtime */
export function setRuntime(runtime) { current = runtime; }

/** @param {string | undefined} value @param {number} min */
function longSecret(value, min = 32) {
  if (!value || value.length < min) throw Error("Invalid server configuration.");
  return value;
}

/** The second factor is optional for now (roadmap: "Second factor"). Only an exact "true" turns it on, and a typo fails closed. @param {string | undefined} value */
function requireMfa(value) {
  if (value === undefined || value === "" || value === "false") return false;
  if (value === "true") return true;
  throw Error("OIDC_REQUIRE_MFA must be true or false.");
}

/** Fails closed: any missing or weak setting throws and the handler answers SERVICE_CONFIGURATION. @returns {Runtime} */
export function getRuntime() {
  if (current) return current;
  const env = process.env;
  const origins = longSecret(env.DASHBOARD_ORIGINS, 8).split(",").map(origin => {
    const url = new URL(origin.trim());
    if (url.origin !== origin.trim() || (url.protocol !== "https:" && !(env.NODE_ENV !== "production" && url.hostname === "localhost"))) throw Error("Invalid origin.");
    return url.origin;
  });
  const relayKey = longSecret(env.DASHBOARD_RELAY_KEY);
  if (relayKey === env.DASHBOARD_API_TOKEN || relayKey === env.SQUARE_WEBHOOK_TOKEN) throw Error("Relay key must be independent.");
  const config = {
    issuer: new URL(longSecret(env.OIDC_ISSUER, 12)).origin, origins, secure: env.NODE_ENV === "production" || origins.every(origin => origin.startsWith("https:")),
    scopeId: env.DASHBOARD_SCOPE_ID || "dwap", subjectPrefix: (env.OIDC_SUBJECT_PREFIX || "").trim(), pseudonymKey: longSecret(env.DASHBOARD_SESSION_SECRET), relayKey,
    idleSeconds: 30 * 60, absoluteSeconds: 8 * 3600, txSeconds: 10 * 60,
  };
  current = {
    store: createStore(connectPostgres(identityDatabaseUrl(longSecret(env.IDENTITY_DATABASE_URL, 12), { production: env.NODE_ENV === "production" || env.VERCEL_ENV === "production" || env.VERCEL_ENV === "preview" }))),
    oidc: createOidc({ issuer: longSecret(env.OIDC_ISSUER, 12), clientId: longSecret(env.OIDC_CLIENT_ID, 8), clientSecret: longSecret(env.OIDC_CLIENT_SECRET, 16), redirectUri: longSecret(env.OIDC_REDIRECT_URI, 12), requireMfa: requireMfa(env.OIDC_REQUIRE_MFA) }),
    now: () => Date.now(), config,
  };
  return current;
}
