import { PGlite } from "@electric-sql/pglite";
import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet } from "jose";
import { createOidc } from "../../server/identity/oidc.js";
import { createStore } from "../../server/identity/store.js";
import { setRuntime } from "../../server/identity/runtime.js";
import sessionHandler from "../../api/session.js";
import callbackHandler from "../../api/auth/callback.js";

export const ISSUER = "https://dwap-test.example.auth";
export const CLIENT_ID = "synthetic-client-id";
export const ORIGIN = "https://dashboard.example";
export const RELAY_KEY = "synthetic-relay-key-independent-32-chars-min";

export function response() {
  return {
    headers: {}, code: 200, body: undefined,
    setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
    end() { return this; },
  };
}

/** Real SQL on in-memory Postgres (PGlite), real OIDC verification with locally generated signing keys, controllable clock. */
export async function identityHarness({ requireMfa = true, live = false } = {}) {
  const pg = new PGlite();
  const db = {
    query: async (sql, params) => { const r = await pg.query(sql, params); return { rows: r.rows, rowCount: r.affectedRows }; },
    tx: fn => pg.transaction(t => fn({ query: async (sql, params) => { const r = await t.query(sql, params); return { rows: r.rows, rowCount: r.affectedRows }; } })),
  };
  const store = createStore(db);
  await store.migrate();
  await store.ensureScope("dwap", "Test workbook");
  const clock = live ? { get ms() { return Date.now(); }, set ms(_value) { throw Error("live clock"); } } : { ms: Date.parse("2026-12-17T15:00:00Z") };
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  const otherKey = await generateKeyPair("RS256");
  const provider = { claims: {}, tokenStatus: 200, signWith: privateKey, calls: [] };

  const fetchImpl = async (input, init) => {
    const url = String(input);
    provider.calls.push(url);
    if (url.endsWith("/.well-known/openid-configuration")) {
      return Response.json({ issuer: ISSUER + "/", authorization_endpoint: ISSUER + "/authorize", token_endpoint: ISSUER + "/oauth/token", jwks_uri: ISSUER + "/jwks.json" });
    }
    if (url === ISSUER + "/oauth/token") {
      if (provider.tokenStatus !== 200) return Response.json({ error: "invalid_grant" }, { status: provider.tokenStatus });
      const form = new URLSearchParams(init.body);
      provider.lastExchange = Object.fromEntries(form);
      const now = Math.floor(clock.ms / 1000);
      const claims = { sub: "auth0|alice", email: "alice@example.test", email_verified: true, name: "Alice", auth_time: now, amr: ["pwd", "mfa"], nonce: provider.nonce, ...provider.claims };
      const jwt = await new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(provider.issuer ?? ISSUER + "/")
        .setAudience(provider.audience ?? CLIENT_ID).setIssuedAt(now).setExpirationTime(now + 600).sign(provider.signWith);
      return Response.json({ id_token: jwt, access_token: "never-used", token_type: "Bearer" });
    }
    return new Response("not found", { status: 404 });
  };
  const oidc = createOidc({ issuer: ISSUER + "/", clientId: CLIENT_ID, clientSecret: "synthetic-client-secret-value", redirectUri: ORIGIN + "/api/auth/callback",
    fetchImpl, keys: createLocalJWKSet({ keys: [jwk] }), now: () => clock.ms, requireMfa });
  const config = { issuer: ISSUER, origins: [ORIGIN], secure: true, scopeId: "dwap", subjectPrefix: "", pseudonymKey: "synthetic-pseudonym-key-at-least-32-chars", relayKey: RELAY_KEY, idleSeconds: 1800, absoluteSeconds: 28800, txSeconds: 600 };
  const rt = { store, oidc, now: () => clock.ms, config };
  setRuntime(rt);

  const headers = (extra = {}) => ({ "content-type": "application/json", origin: ORIGIN, host: "dashboard.example", "x-vercel-forwarded-for": "198.51.100.7", ...extra });
  const send = async (handler, req) => { const res = response(); await handler({ method: "GET", headers: headers(), ...req, async *[Symbol.asyncIterator]() { if (req.body !== undefined) yield Buffer.from(JSON.stringify(req.body)); } }, res); return res; };
  const cookieOf = (res, name) => [].concat(res.headers["set-cookie"] ?? []).map(c => c.split(";")[0]).find(c => c.startsWith(name + "=") && c.length > name.length + 1) ?? null;

  /** Runs the complete browser flow: start -> provider -> callback. Returns the callback response and, on success, the session cookie. */
  async function login({ action = "start", cookie, claims = {}, network } = {}) {
    const start = await send(sessionHandler, { method: "POST", body: { action }, headers: headers({ ...(cookie ? { cookie } : {}), ...(network ? { "x-vercel-forwarded-for": network } : {}) }) });
    if (start.code !== 200) return { start, callback: null, session: null };
    const url = new URL(start.body.redirect);
    provider.nonce = url.searchParams.get("nonce");
    provider.acr = url.searchParams.get("acr_values");
    provider.claims = claims;
    const tx = cookieOf(start, "dwap_auth_tx");
    const callback = await send(callbackHandler, { url: `/api/auth/callback?code=synthetic-code&state=${url.searchParams.get("state")}`, headers: headers({ cookie: tx }) });
    return { start, callback, tx, authorize: url, session: cookieOf(callback, "dwap_session") };
  }
  const get = (cookie) => send(sessionHandler, { method: "GET", headers: headers({ ...(cookie ? { cookie } : {}) }) });
  return { pg, db, store, clock, provider, rt, config, headers, send, cookieOf, login, get, otherKey, async invite(email, role = "operator") {
    return store.invite({ email, role, scopeId: "dwap", invitedBy: null, expiresAt: new Date(clock.ms + 7 * 86400_000), now: new Date(clock.ms) });
  }, async close() { setRuntime(null); await pg.close(); } };
}
