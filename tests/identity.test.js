import assert from "node:assert/strict";
import { test } from "node:test";
import { identityHarness, ORIGIN } from "./helpers/identity.js";
import { POLICY, authorize, authorizeAdmin, ADMIN_ACTIONS } from "../server/identity/policy.js";
import sessionHandler from "../api/session.js";
import callbackHandler from "../api/auth/callback.js";
import { StoreError } from "../server/identity/store.js";

const cookiePair = value => value.split(";")[0];

test("a verified invitation binds one provider subject, then login works with MFA", async () => {
  const h = await identityHarness();
  try {
    await h.invite("Alice@Example.test", "admin");
    const result = await h.login();
    assert.equal(result.callback.code, 303);
    assert.equal(result.callback.headers.location, "/");
    assert.ok(result.session);
    const status = await h.get(result.session);
    assert.equal(status.body.authenticated, true);
    assert.equal(status.body.operator.role, "admin");
    assert.equal(status.body.operator.scopeId, "dwap");
    // Authorization-code flow with PKCE and a confidential client; the token never leaves the server.
    assert.match(result.authorize.href, /code_challenge_method=S256/);
    assert.equal(result.authorize.searchParams.get("prompt"), "login");
    assert.ok(h.provider.lastExchange.code_verifier.length >= 43);
    assert.equal(JSON.stringify(status.body).includes("auth0|alice"), false);
    // Cookie attributes: opaque, HttpOnly, Secure, Strict, narrow path.
    const set = [].concat(result.callback.headers["set-cookie"]).find(c => c.startsWith("dwap_session="));
    assert.match(set, /HttpOnly/); assert.match(set, /Secure/); assert.match(set, /SameSite=Strict/); assert.match(set, /Path=\/api/); assert.doesNotMatch(set, /Domain=/);
    // Only a hash is stored.
    const { rows } = await h.db.query("SELECT hash FROM sessions");
    assert.equal(rows.length, 1);
    assert.notEqual(rows[0].hash, cookiePair(set).split("=")[1]);
  } finally { await h.close(); }
});

test("sign-in is refused for uninvited, unverified-email, expired-invitation, suspended and no-MFA identities, with a generic redirect", async () => {
  const h = await identityHarness();
  try {
    let r = await h.login({ claims: { sub: "auth0|stranger", email: "stranger@example.test" } });
    assert.equal(r.callback.headers.location, "/?auth=failed"); assert.equal(r.session, null);

    await h.invite("alice@example.test");
    r = await h.login({ claims: { email_verified: false } });
    assert.equal(r.session, null);

    r = await h.login({ claims: { amr: ["pwd"] } });
    assert.equal(r.session, null, "a password-only login never creates a session");

    h.clock.ms += 8 * 86400_000;
    r = await h.login();
    assert.equal(r.session, null, "expired invitation cannot be bound");
    h.clock.ms -= 8 * 86400_000;

    r = await h.login();
    assert.ok(r.session);
    const op = (await h.store.listOperators("dwap"))[0];
    await h.store.deactivate({ operatorId: op.id, scopeId: "dwap", to: "suspended", by: null, now: new Date(h.clock.ms) });
    assert.equal((await h.get(r.session)).body.authenticated, false, "suspension revokes live sessions at once");
    r = await h.login();
    assert.equal(r.session, null);
    const { rows } = await h.db.query("SELECT result, code FROM audit_events WHERE action = 'session.login' AND result = 'denied'");
    assert.ok(rows.length >= 4);
  } finally { await h.close(); }
});

test("with the second factor switched off a password-only sign-in works, and every other check still holds", async () => {
  const h = await identityHarness({ requireMfa: false });
  const claims = { amr: undefined };
  try {
    assert.equal((await h.login({ claims })).session, null, "still invitation-only");
    await h.invite("alice@example.test", "admin");
    assert.equal((await h.login({ claims: { ...claims, email_verified: false } })).session, null);
    assert.equal((await h.login({ claims: { ...claims, auth_time: Math.floor(h.clock.ms / 1000) - 600 } })).session, null, "a reused provider login is not fresh");
    const first = await h.login({ claims });
    assert.ok(first.session);
    assert.equal(h.provider.acr, null, "the provider is not asked for a factor its plan may not have");
    h.clock.ms += 10 * 60_000;
    assert.ok((await h.get(first.session)).body.stepUpUntil < h.clock.ms / 1000, "overrides still need a recent sign-in");
    const up = await h.login({ action: "stepUp", cookie: first.session, claims, network: "198.51.100.77" });
    assert.ok((await h.get(up.session)).body.stepUpUntil > h.clock.ms / 1000);
  } finally { await h.close(); }
});

test("token verification rejects wrong issuer, audience, signing key, nonce, stale auth_time and replayed callbacks", async () => {
  const h = await identityHarness();
  try {
    await h.invite("alice@example.test");
    h.provider.issuer = "https://evil.example/";
    assert.equal((await h.login()).session, null);
    h.provider.issuer = undefined;
    h.provider.audience = "other-client";
    assert.equal((await h.login()).session, null);
    h.provider.audience = undefined;
    h.provider.signWith = h.otherKey.privateKey;
    assert.equal((await h.login()).session, null);
    h.provider.signWith = undefined;
    // restore valid key by re-harnessing is unnecessary: use claims overrides for the rest
    await h.close();
  } finally { /* harness closed above */ }

  const g = await identityHarness();
  try {
    await g.invite("alice@example.test");
    assert.equal((await g.login({ claims: { nonce: "forged" } })).session, null);
    assert.equal((await g.login({ claims: { auth_time: Math.floor(g.clock.ms / 1000) - 3600 } })).session, null, "a silently reused provider session is not fresh");
    assert.equal((await g.login({ claims: { sub: "x".repeat(300) } })).session, null);
    const ok = await g.login();
    assert.ok(ok.session);
    // One-use transaction: replaying the same callback and cookie fails.
    const url = new URL(ok.authorize);
    const replay = await g.send(callbackHandler, { url: `/api/auth/callback?code=synthetic-code&state=${url.searchParams.get("state")}`, headers: g.headers({ cookie: ok.tx }) });
    assert.equal(replay.headers.location, "/?auth=failed");
    // Missing browser binding (no transaction cookie) fails even with a valid state.
    const start = await g.send(sessionHandler, { method: "POST", body: { action: "start" }, headers: g.headers() });
    const state = new URL(start.body.redirect).searchParams.get("state");
    const unbound = await g.send(callbackHandler, { url: `/api/auth/callback?code=c&state=${state}`, headers: g.headers() });
    assert.equal(unbound.headers.location, "/?auth=failed");
    // Expired transaction.
    const s2 = await g.send(sessionHandler, { method: "POST", body: { action: "start" }, headers: g.headers({ "x-vercel-forwarded-for": "198.51.100.9" }) });
    g.clock.ms += 11 * 60_000;
    const late = await g.send(callbackHandler, { url: `/api/auth/callback?code=c&state=${new URL(s2.body.redirect).searchParams.get("state")}`, headers: g.headers({ cookie: g.cookieOf(s2, "dwap_auth_tx") }) });
    assert.equal(late.headers.location, "/?auth=failed");
  } finally { await g.close(); }
});

test("sessions: idle and absolute deadlines, status polling does not extend, logout revokes a copied cookie", async () => {
  const h = await identityHarness();
  try {
    await h.invite("alice@example.test");
    const { session } = await h.login();
    h.clock.ms += 20 * 60_000;
    assert.equal((await h.get(session)).body.authenticated, true);
    h.clock.ms += 20 * 60_000; // 40 min total; status polling did not slide the idle window
    assert.equal((await h.get(session)).body.authenticated, false);

    const second = (await h.login()).session;
    const jobs = (cookie) => h.send(async (req, res) => (await import("../api/jobs.js")).default(req, res), { method: "GET", headers: h.headers({ cookie }) });
    process.env.DASHBOARD_APPS_SCRIPT_URL = "https://script.google.com/macros/s/test/exec";
    process.env.DASHBOARD_API_TOKEN = "synthetic-test-token-for-api-gateway-only";
    const original = globalThis.fetch;
    globalThis.fetch = async () => Response.json({ ok: true, jobs: [] });
    try {
      for (let i = 0; i < 5; i += 1) { h.clock.ms += 20 * 60_000; assert.equal((await jobs(second)).code, 200, "deliberate activity slides the idle deadline"); }
      h.clock.ms += 28800_000 - 5 * 20 * 60_000 + 1000;
      assert.equal((await jobs(second)).code, 401, "absolute deadline wins over activity");
    } finally { globalThis.fetch = original; }

    const third = (await h.login()).session;
    const copied = third; // attacker holds the same cookie value
    const out = await h.send(sessionHandler, { method: "DELETE", headers: h.headers({ cookie: third }) });
    assert.equal(out.code, 200);
    assert.equal((await h.get(copied)).body.authenticated, false, "logout is server-side; the copied cookie is dead");
  } finally { await h.close(); }
});

test("CSRF and origin: exact allowlist, forwarded host is ignored, cross-site fetch metadata is refused", async () => {
  const h = await identityHarness();
  try {
    for (const headers of [
      { origin: "https://evil.example" }, { origin: ORIGIN + ":8443" }, { origin: "http://dashboard.example" },
      { origin: undefined }, { origin: "https://evil.example", "x-forwarded-host": "dashboard.example", host: "evil.example" },
      { "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" },
    ]) {
      const res = await h.send(sessionHandler, { method: "POST", body: { action: "start" }, headers: { ...h.headers(), ...headers } });
      assert.equal(res.code, 403, JSON.stringify(headers));
      assert.equal(res.body.code, "ORIGIN_DENIED");
    }
    const logout = await h.send(sessionHandler, { method: "DELETE", headers: h.headers({ origin: "https://evil.example" }) });
    assert.equal(logout.code, 403);
  } finally { await h.close(); }
});

test("durable abuse controls: shared counters, platform network key only, generic 429, fail closed when the store fails", async () => {
  const h = await identityHarness();
  try {
    const codes = [];
    for (let i = 0; i < 12; i += 1) codes.push((await h.send(sessionHandler, { method: "POST", body: { action: "start" }, headers: h.headers({ "x-forwarded-for": `203.0.113.${i}` }) })).code);
    assert.deepEqual(codes.slice(0, 10), Array(10).fill(200));
    assert.deepEqual(codes.slice(10), [429, 429], "spoofed x-forwarded-for does not buy new budget");
    const limited = await h.send(sessionHandler, { method: "POST", body: { action: "start" }, headers: h.headers() });
    assert.ok(Number(limited.headers["retry-after"]) >= 1);
    // A different platform-verified address has its own per-network budget.
    assert.equal((await h.send(sessionHandler, { method: "POST", body: { action: "start" }, headers: h.headers({ "x-vercel-forwarded-for": "198.51.100.200" }) })).code, 200);
    // New window resets.
    h.clock.ms += 61_000;
    assert.equal((await h.send(sessionHandler, { method: "POST", body: { action: "start" }, headers: h.headers() })).code, 200);
    // Raw bucket keys carry no address.
    const { rows } = await h.db.query("SELECT key FROM rate_buckets");
    assert.ok(rows.every(r => !r.key.includes("198.51.100")));
    // Store outage: expensive work is denied, not admitted.
    h.rt.store.rateHit = async () => { throw Error("db down"); };
    const down = await h.send(sessionHandler, { method: "POST", body: { action: "start" }, headers: h.headers() });
    assert.equal(down.code, 503); assert.equal(down.body.code, "AUTH_UNAVAILABLE");
  } finally { await h.close(); }
});

test("step-up: fresh factor rotates the session, old cookie dies, and a different subject is refused", async () => {
  const h = await identityHarness();
  try {
    await h.invite("alice@example.test", "admin");
    const first = await h.login();
    h.clock.ms += 10 * 60_000;
    const stale = await h.get(first.session);
    assert.ok(stale.body.stepUpUntil < h.clock.ms / 1000);
    const wrong = await h.login({ action: "stepUp", cookie: first.session, claims: { sub: "auth0|someone-else" } });
    assert.equal(wrong.callback.headers.location, "/?auth=failed");
    assert.equal((await h.get(first.session)).body.authenticated, true, "failed step-up changes nothing");
    const up = await h.login({ action: "stepUp", cookie: first.session, network: "198.51.100.77" });
    assert.equal(up.callback.headers.location, "/?auth=stepup");
    assert.ok(up.session && up.session !== first.session);
    assert.equal((await h.get(first.session)).body.authenticated, false, "pre-rotation identifier is revoked");
    assert.ok((await h.get(up.session)).body.stepUpUntil > h.clock.ms / 1000);
    // Step-up requires an existing session.
    assert.equal((await h.send(sessionHandler, { method: "POST", body: { action: "stepUp" }, headers: h.headers({ "x-vercel-forwarded-for": "198.51.100.88" }) })).code, 401);
  } finally { await h.close(); }
});

test("role and membership changes revoke sessions atomically; the last admin cannot be removed, even concurrently", async () => {
  const h = await identityHarness();
  try {
    const adminId = await h.invite("alice@example.test", "admin");
    const bobId = await h.invite("bob@example.test", "admin");
    const alice = await h.login();
    const bob = await h.login({ claims: { sub: "auth0|bob", email: "bob@example.test" }, network: "198.51.100.50" });
    assert.ok(alice.session && bob.session);
    const now = new Date(h.clock.ms);
    await assert.rejects(h.store.setRole({ operatorId: adminId, scopeId: "dwap", role: "operator", by: adminId, now }), (e) => e instanceof StoreError && e.code === "SELF_CHANGE");
    // Two admins try to demote each other concurrently: exactly one succeeds.
    const results = await Promise.allSettled([
      h.store.setRole({ operatorId: bobId, scopeId: "dwap", role: "operator", by: adminId, now }),
      h.store.setRole({ operatorId: adminId, scopeId: "dwap", role: "operator", by: bobId, now }),
    ]);
    assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
    assert.equal(results.find(r => r.status === "rejected").reason.code, "LAST_ADMIN");
    const admins = (await h.store.listOperators("dwap")).filter(o => o.role === "admin");
    assert.equal(admins.length, 1);
    // The demoted account's sessions were revoked in the same transaction.
    const demoted = results[0].status === "fulfilled" ? bob.session : alice.session;
    assert.equal((await h.get(demoted)).body.authenticated, false);
    await assert.rejects(h.store.deactivate({ operatorId: admins[0].id, scopeId: "dwap", to: "removed", by: null, now }), (e) => e.code === "LAST_ADMIN");
  } finally { await h.close(); }
});

test("invitations: single outstanding per address, never rebound, and a removed identity is not recreated by the same email alone", async () => {
  const h = await identityHarness();
  try {
    await h.invite("alice@example.test");
    await assert.rejects(h.invite("ALICE@example.test"), (e) => e.code === "EMAIL_IN_USE");
    assert.ok((await h.login()).session);
    // A different provider subject with the same verified email cannot take over the bound account.
    const takeover = await h.login({ claims: { sub: "auth0|attacker" }, network: "198.51.100.60" });
    assert.equal(takeover.session, null);
    const op = (await h.store.listOperators("dwap"))[0];
    await h.store.deactivate({ operatorId: op.id, scopeId: "dwap", to: "removed", by: null, now: new Date(h.clock.ms) });
    assert.equal((await h.login({ network: "198.51.100.61" })).session, null);
    const again = await h.invite("alice@example.test");
    assert.notEqual(again, op.id, "rehire is a new, explicitly approved record");
  } finally { await h.close(); }
});

test("policy matrix classifies every dashboard command and denies unknown actions, roles and stale step-up", () => {
  const now = 1_800_000_000;
  const actions = ["listJobs", "updateBooking", "sendDeposit", "confirmBooking", "completeJob", "verifyDeposit", "createBilling", "reconcileBilling", "communication", "markLost", "cancelBooking", "linkBilling", "correctTerminalReason"];
  assert.deepEqual(Object.keys(POLICY).sort(), [...actions].sort(), "a new action must be classified");
  for (const action of actions) {
    const rule = POLICY[action];
    for (const role of ["operator", "admin", null]) {
      const decision = authorize({ role, mfaAt: now }, action, now);
      assert.equal(decision.allowed, rule.roles.includes(role), `${action}/${role}`);
    }
    const stale = authorize({ role: "admin", mfaAt: now - 301 }, action, now);
    assert.equal(stale.allowed, !rule.stepUp);
  }
  for (const name of ["__proto__", "constructor", "toString", "squareWebhook", "invite", ""]) assert.equal(authorize({ role: "admin", mfaAt: now }, name, now).allowed, false, name);
  assert.equal(authorize({ role: "operator", mfaAt: now }, "linkBilling", now).allowed, false);
  assert.equal(authorizeAdmin({ role: "operator", mfaAt: now }, "invite", now).allowed, false);
  assert.equal(authorizeAdmin({ role: "admin", mfaAt: now - 600 }, "invite", now).reason, "STEP_UP_REQUIRED");
  assert.equal(authorizeAdmin({ role: "admin", mfaAt: now - 600 }, "listOperators", now).allowed, true);
  assert.deepEqual([...ADMIN_ACTIONS].sort(), ["invite", "listOperators", "reinstate", "revokeSessions", "setRole", "suspend"]);
});

test("admin API: step-up required, scope-bound, audited, never self-targeting, and operators are refused", async () => {
  const { default: adminHandler } = await import("../api/admin.js");
  const h = await identityHarness();
  try {
    const adminId = await h.invite("alice@example.test", "admin");
    const bobId = await h.invite("bob@example.test", "operator");
    const alice = await h.login();
    const bob = await h.login({ claims: { sub: "auth0|bob", email: "bob@example.test" }, network: "198.51.100.40" });
    const call = (cookie, body, headers = {}) => h.send(adminHandler, { method: "POST", body, headers: h.headers({ cookie, ...headers }) });

    assert.equal((await call(bob.session, { action: "listOperators" })).body.code, "ACTION_DENIED");
    assert.equal((await call(bob.session, { action: "suspend", operatorId: adminId, to: "suspended" })).code, 403);
    assert.equal((await call(alice.session, { action: "listOperators" }, { origin: "https://evil.example" })).code, 403);
    assert.equal((await call(alice.session, { action: "listOperators", extra: 1 })).code, 400);
    assert.equal((await call(alice.session, { action: "deleteEverything" })).code, 400);
    assert.equal((await call(alice.session, { action: "suspend", operatorId: "not-a-uuid", to: "suspended" })).code, 400);
    const list = await call(alice.session, { action: "listOperators" });
    assert.equal(list.body.operators.length, 2);
    assert.equal(JSON.stringify(list.body).includes("auth0|"), false, "provider subjects are never exposed");

    assert.equal((await call(alice.session, { action: "setRole", operatorId: adminId, role: "operator" })).code, 403, "no self-service changes");
    assert.equal((await call(alice.session, { action: "suspend", operatorId: adminId, to: "removed" })).code, 403);
    const invited = await call(alice.session, { action: "invite", email: "carol@example.test", role: "operator" });
    assert.equal(invited.code, 200);
    assert.equal((await call(alice.session, { action: "invite", email: "carol@example.test", role: "operator" })).code, 409);
    assert.equal((await call(alice.session, { action: "suspend", operatorId: bobId, to: "suspended" })).code, 200);
    assert.equal((await h.get(bob.session)).body.authenticated, false, "suspension takes effect on the next request");
    assert.equal((await h.login({ claims: { sub: "auth0|bob", email: "bob@example.test" }, network: "198.51.100.41" })).session, null, "suspended identity cannot sign in");
    assert.equal((await call(alice.session, { action: "invite", email: "bob@example.test", role: "operator" })).code, 409, "re-inviting a suspended address is refused");
    h.clock.ms += 61_000; // fresh rate window; admin changes are limited to 10 a minute
    assert.equal((await call(alice.session, { action: "reinstate", operatorId: adminId })).code, 403, "no self-reinstatement");
    assert.equal((await call(alice.session, { action: "reinstate", operatorId: bobId })).code, 200);
    assert.equal((await call(alice.session, { action: "reinstate", operatorId: bobId })).code, 400, "only suspended accounts can be reinstated");
    assert.ok((await h.login({ claims: { sub: "auth0|bob", email: "bob@example.test" }, network: "198.51.100.42" })).session, "recovered operator signs in again with MFA");
    assert.equal((await call(alice.session, { action: "suspend", operatorId: bobId, to: "suspended" })).code, 200);

    h.clock.ms += 6 * 60_000;
    const stale = await call(alice.session, { action: "invite", email: "dave@example.test", role: "operator" });
    assert.equal(stale.body.code, "STEP_UP_REQUIRED");
    assert.equal((await call(alice.session, { action: "listOperators" })).code, 200, "reads need no fresh factor");

    const { rows } = await h.db.query("SELECT action, result, code FROM audit_events WHERE action LIKE 'admin.%' ORDER BY id");
    assert.ok(rows.some(r => r.action === "admin.suspend" && r.result === "ok"));
    assert.ok(rows.some(r => r.result === "denied" && r.code === "STEP_UP_REQUIRED"));
    assert.ok(rows.some(r => r.result === "denied" && r.code === "SELF_CHANGE"));
  } finally { await h.close(); }
});

test("a removed identity can be re-invited and bind a fresh provider subject", async () => {
  const h = await identityHarness();
  try {
    await h.invite("alice@example.test", "admin");
    await h.invite("bob@example.test");
    assert.ok((await h.login()).session);
    const first = await h.login({ claims: { sub: "auth0|bob", email: "bob@example.test" }, network: "198.51.100.70" });
    assert.ok(first.session);
    const bob = (await h.store.listOperators("dwap")).find(o => o.email === "bob@example.test");
    await h.store.deactivate({ operatorId: bob.id, scopeId: "dwap", to: "removed", by: null, now: new Date(h.clock.ms) });
    assert.equal((await h.login({ claims: { sub: "auth0|bob", email: "bob@example.test" }, network: "198.51.100.71" })).session, null, "removed subject no longer resolves");
    await h.invite("bob@example.test");
    assert.ok((await h.login({ claims: { sub: "auth0|bob-new", email: "bob@example.test" }, network: "198.51.100.72" })).session);
  } finally { await h.close(); }
});

test("OIDC_SUBJECT_PREFIX limits invitation binding to the intended provider connection", async () => {
  const h = await identityHarness();
  try {
    h.config.subjectPrefix = "auth0|";
    await h.invite("alice@example.test", "admin");
    assert.equal((await h.login({ claims: { sub: "google-oauth2|123", email: "alice@example.test" } })).session, null);
    assert.ok((await h.login({ claims: { sub: "auth0|alice", email: "alice@example.test" }, network: "198.51.100.80" })).session);
  } finally { await h.close(); }
});

test("sessions resolve only inside the configured scope", async () => {
  const h = await identityHarness();
  try {
    await h.invite("alice@example.test", "admin");
    const alice = await h.login();
    assert.equal((await h.get(alice.session)).body.authenticated, true);
    h.config.scopeId = "other";
    assert.equal((await h.get(alice.session)).body.authenticated, false);
  } finally { await h.close(); }
});
