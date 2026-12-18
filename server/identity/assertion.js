// @ts-check
import { createHmac, randomUUID } from "node:crypto";
import { canonicalJson, sha256Hex } from "./crypto.js";

export const ASSERTION_TTL_SECONDS = 30;
export const ASSERTION_AUDIENCE = "dwap-dashboard-script";

/** Short-lived, integrity-protected statement of who is acting and what exactly they may do, verified independently by apps-script/Auth.gs.
 * It binds actor, role, scope, action, Request ID, a digest of the exact command, last factor time, a request deadline and a one-use ID.
 * @param {{ key: string, nowSeconds: number, actorId: string, role: string, scopeId: string, mfaAt: number, command: Record<string, unknown>, operationId?: string, deadlineSeconds?: number }} input */
export function signAssertion(input) {
  const { action, requestId } = input.command;
  const payload = {
    v: 1, aud: ASSERTION_AUDIENCE, jti: randomUUID(), iat: input.nowSeconds, exp: input.nowSeconds + ASSERTION_TTL_SECONDS,
    dl: input.nowSeconds + (input.deadlineSeconds ?? 12), act: String(action), rid: typeof requestId === "string" ? requestId : null,
    scp: input.scopeId, sub: input.actorId, role: input.role, mfa: input.mfaAt, op: input.operationId ?? randomUUID(),
    dig: commandDigest(input.command),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return body + "." + createHmac("sha256", input.key).update(body).digest("base64url");
}

/** The digest excludes transport-only fields so gateway and Script compute it over the same business command. @param {Record<string, unknown>} command */
export function commandDigest(command) {
  const business = Object.fromEntries(Object.entries(command).filter(([key]) => key !== "token" && key !== "assertion"));
  return sha256Hex(canonicalJson(business));
}
