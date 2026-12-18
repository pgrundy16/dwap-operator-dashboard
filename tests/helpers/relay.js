import { createHmac } from "node:crypto";
import { signAssertion } from "../../server/identity/assertion.js";

export const RELAY_KEY = "synthetic-relay-key-independent-32-chars-min";
export const SCOPE = "dwap";
export const ACTOR = "11111111-1111-4111-8111-111111111111";

/** Script properties the relay needs. */
export const relayProperties = { DASHBOARD_RELAY_KEY: RELAY_KEY, DASHBOARD_SCOPE_ID: SCOPE };

const signed = bytes => Array.from(bytes, byte => (byte > 127 ? byte - 256 : byte));

/** Apps Script service stand-ins used by assertion verification. */
export function relayServices() {
  const cache = new Map();
  return {
    utilities: {
      computeHmacSha256Signature: (value, key) => signed(createHmac("sha256", key).update(value).digest()),
      base64DecodeWebSafe: value => signed(Buffer.from(value, "base64url")),
      newBlob: bytes => ({ getDataAsString: () => Buffer.from(bytes).toString("utf8") }),
      base64EncodeWebSafe: bytes => Buffer.from(bytes).toString("base64url") + "==".slice(0, (3 - (Buffer.from(bytes).length % 3)) % 3),
    },
    CacheService: { getScriptCache: () => ({ get: key => cache.get(key) ?? null, put: (key, value) => { cache.set(key, value); } }) },
  };
}

/** Adds a gateway-style assertion to a Script payload. @param {Record<string, unknown>} payload */
export function withAssertion(payload, { nowMs = Date.now(), role = "admin", mfaAgeSeconds = 0, actor = ACTOR, key = RELAY_KEY, scope = SCOPE, deadlineSeconds } = {}) {
  const command = Object.fromEntries(Object.entries(payload).filter(([key]) => key !== "token" && key !== "assertion"));
  const nowSeconds = Math.floor(nowMs / 1000);
  return { ...payload, assertion: signAssertion({ key, nowSeconds, actorId: actor, role, scopeId: scope, mfaAt: nowSeconds - mfaAgeSeconds, command, ...(deadlineSeconds === undefined ? {} : { deadlineSeconds }) }) };
}

/** Re-times an assertion the gateway produced under the real clock so a Script harness running a fixed clock accepts it. @param {string} body */
export function rebase(body, nowMs) {
  const payload = JSON.parse(body);
  if (typeof payload.assertion !== "string") return body;
  const claims = JSON.parse(Buffer.from(payload.assertion.split(".")[0], "base64url").toString());
  const shift = Math.floor(nowMs / 1000) - claims.iat;
  const next = { ...claims, iat: claims.iat + shift, exp: claims.exp + shift, dl: claims.dl + shift, mfa: claims.mfa + shift };
  const encoded = Buffer.from(JSON.stringify(next)).toString("base64url");
  payload.assertion = encoded + "." + createHmac("sha256", RELAY_KEY).update(encoded).digest("base64url");
  return JSON.stringify(payload);
}
