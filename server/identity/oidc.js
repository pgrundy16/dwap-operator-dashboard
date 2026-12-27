// @ts-check
import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";

/**
 * Server-side OpenID Connect client: authorization code + PKCE S256 with a confidential client.
 * Provider tokens never reach the browser and are not retained after the ID token is verified.
 * Works with any compliant issuer. Auth0 is the recommended deployment.
 * @typedef {{ issuer: string, clientId: string, clientSecret: string, redirectUri: string, fetchImpl?: typeof fetch,
 *   keys?: import("jose").JWTVerifyGetKey, now?: () => number, requireMfa?: boolean }} OidcOptions
 */

/** @param {string} value */
function httpsUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.hash) throw Error("OIDC URL must be plain HTTPS.");
  return url;
}

/** `requireMfa` stays on unless it is switched off explicitly; the runtime decides from OIDC_REQUIRE_MFA. @param {OidcOptions} options */
export function createOidc(options) {
  const issuer = httpsUrl(options.issuer).href;
  const redirect = httpsUrl(options.redirectUri);
  const requireMfa = options.requireMfa ?? true;
  const call = options.fetchImpl ?? fetch;
  const now = options.now ?? (() => Date.now());
  /** @type {{ at: number, doc: any } | null} */
  let discovered = null;
  /** @type {import("jose").JWTVerifyGetKey | undefined} */
  let remoteKeys;

  /** @returns {Promise<any>} */
  async function discovery() {
    if (discovered && now() - discovered.at < 3600_000) return discovered.doc;
    const response = await call(new URL(".well-known/openid-configuration", issuer), { signal: AbortSignal.timeout(5000), redirect: "error", headers: { Accept: "application/json" } });
    if (!response.ok) throw Error("OIDC discovery failed.");
    /** @type {any} */
    const doc = await response.json();
    if (doc?.issuer !== issuer && doc?.issuer + "/" !== issuer) throw Error("OIDC issuer mismatch.");
    const host = new URL(issuer).host;
    for (const key of ["authorization_endpoint", "token_endpoint", "jwks_uri"]) {
      if (typeof doc[key] !== "string" || httpsUrl(doc[key]).host !== host) throw Error("OIDC endpoint outside the issuer.");
    }
    discovered = { at: now(), doc };
    return doc;
  }

  return {
    /** @returns {{ state: string, nonce: string, verifier: string, challenge: string }} */
    newTransaction() {
      const verifier = randomBytes(48).toString("base64url");
      return { state: randomBytes(24).toString("base64url"), nonce: randomBytes(24).toString("base64url"), verifier,
        challenge: createHash("sha256").update(verifier).digest("base64url") };
    },
    /** Always forces a fresh credential (and factor, when required), so a shared browser cannot reuse the previous person's provider session. @param {{ state: string, nonce: string, challenge: string }} t */
    async authorizationUrl(t) {
      const { authorization_endpoint } = await discovery();
      const url = httpsUrl(authorization_endpoint);
      url.search = new URLSearchParams({
        response_type: "code", client_id: options.clientId, redirect_uri: redirect.href, scope: "openid email profile",
        state: t.state, nonce: t.nonce, code_challenge: t.challenge, code_challenge_method: "S256",
        prompt: "login", max_age: "0", ...(requireMfa ? { acr_values: "http://schemas.openid.net/pape/policies/2007/06/multi-factor" } : {}),
      }).toString();
      return url.href;
    },
    /** Exchanges the code and fully verifies the ID token. Throws a generic error on any failure.
     * @param {{ code: string, verifier: string, nonce: string }} input
     * @returns {Promise<{ subject: string, email: string | null, emailVerified: boolean, name: string, mfaAt: number }>} */
    async complete(input) {
      const doc = await discovery();
      const response = await call(doc.token_endpoint, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        body: new URLSearchParams({ grant_type: "authorization_code", code: input.code, redirect_uri: redirect.href,
          client_id: options.clientId, client_secret: options.clientSecret, code_verifier: input.verifier }),
      });
      if (!response.ok) throw Error("OIDC code exchange failed.");
      /** @type {any} */
      const tokens = await response.json();
      if (typeof tokens?.id_token !== "string" || tokens.id_token.length > 8192) throw Error("OIDC response invalid.");
      remoteKeys ??= options.keys ?? createRemoteJWKSet(new URL(doc.jwks_uri), { timeoutDuration: 5000, cooldownDuration: 30000 });
      const { payload } = await jwtVerify(tokens.id_token, remoteKeys, {
        issuer: issuer.endsWith("/") ? [issuer, issuer.slice(0, -1)] : issuer, audience: options.clientId, algorithms: ["RS256"],
        currentDate: new Date(now()), clockTolerance: 30,
      });
      if (payload.nonce !== input.nonce) throw Error("OIDC nonce mismatch.");
      if (typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 255) throw Error("OIDC subject invalid.");
      const authTime = payload.auth_time;
      if (typeof authTime !== "number" || !Number.isFinite(authTime) || now() / 1000 - authTime > 300 || authTime - now() / 1000 > 30) throw Error("OIDC login is not fresh.");
      const amr = Array.isArray(payload.amr) ? payload.amr : [];
      if (requireMfa && !amr.includes("mfa")) throw Error("OIDC login lacks multi-factor proof.");
      return {
        subject: payload.sub,
        email: typeof payload.email === "string" && payload.email.length <= 254 ? payload.email.toLowerCase() : null,
        emailVerified: payload.email_verified === true,
        name: typeof payload.name === "string" ? payload.name.slice(0, 80) : "",
        mfaAt: authTime,
      };
    },
  };
}

/** @typedef {ReturnType<typeof createOidc>} Oidc */
