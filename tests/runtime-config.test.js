import assert from "node:assert/strict";
import test from "node:test";
import { identityDatabaseUrl } from "../server/identity/db.js";
import { getRuntime, setRuntime } from "../server/identity/runtime.js";

// Finding F2: the identity database must never be reached over plaintext or unverified TLS from a deployment.
test("identity database URL requires verified TLS for remote hosts and normalises require to verify-full", () => {
  const remote = "postgres://app:synthetic@db.example.test:5432/identity";
  for (const mode of ["", "?sslmode=disable", "?sslmode=allow", "?sslmode=prefer", "?sslmode=no-verify"]) {
    assert.throws(() => identityDatabaseUrl(remote + mode, { production: true }), /verified TLS/, mode || "missing sslmode");
    assert.throws(() => identityDatabaseUrl(remote + mode, { production: false }), /verified TLS/, "remote host outside production too: " + mode);
  }
  assert.equal(new URL(identityDatabaseUrl(remote + "?sslmode=require", { production: true })).searchParams.get("sslmode"), "verify-full");
  assert.equal(new URL(identityDatabaseUrl(remote + "?sslmode=verify-full", { production: true })).searchParams.get("sslmode"), "verify-full");
  assert.throws(() => identityDatabaseUrl(remote + "?sslmode=require&sslrootcert=system", { production: true }), /Unsupported/);
  assert.throws(() => identityDatabaseUrl("mysql://db.example.test/identity?sslmode=verify-full", { production: true }), /Invalid/);
  assert.equal(identityDatabaseUrl("postgres://postgres:synthetic@localhost:5432/postgres", { production: false }), "postgres://postgres:synthetic@localhost:5432/postgres");
  assert.throws(() => identityDatabaseUrl("postgres://postgres:synthetic@localhost:5432/postgres", { production: true }), /verified TLS/);
});

test("a deployment configured with a plaintext identity database fails closed at configuration time", () => {
  const names = ["DASHBOARD_ORIGINS", "DASHBOARD_RELAY_KEY", "DASHBOARD_SESSION_SECRET", "OIDC_ISSUER", "OIDC_CLIENT_ID", "OIDC_CLIENT_SECRET", "OIDC_REDIRECT_URI", "IDENTITY_DATABASE_URL", "VERCEL_ENV"];
  const saved = Object.fromEntries(names.map(name => [name, process.env[name]]));
  try {
    Object.assign(process.env, {
      DASHBOARD_ORIGINS: "https://dashboard.example.test", DASHBOARD_RELAY_KEY: "synthetic-relay-key-at-least-32-characters-long",
      DASHBOARD_SESSION_SECRET: "synthetic-session-secret-at-least-32-characters", OIDC_ISSUER: "https://issuer.example.test/", OIDC_CLIENT_ID: "synthetic-client",
      OIDC_CLIENT_SECRET: "synthetic-client-secret", OIDC_REDIRECT_URI: "https://dashboard.example.test/api/auth/callback",
      IDENTITY_DATABASE_URL: "postgres://app:synthetic@db.example.test:5432/identity", VERCEL_ENV: "preview",
    });
    setRuntime(null);
    assert.throws(() => getRuntime(), /verified TLS/);
  } finally {
    setRuntime(null);
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});

test("the second factor is off unless OIDC_REQUIRE_MFA is exactly true, and a typo fails closed", async () => {
  const settings = {
    DASHBOARD_ORIGINS: "https://dashboard.example.test", DASHBOARD_RELAY_KEY: "synthetic-relay-key-at-least-32-characters-long",
    DASHBOARD_SESSION_SECRET: "synthetic-session-secret-at-least-32-characters", OIDC_ISSUER: "https://issuer.example.test/", OIDC_CLIENT_ID: "synthetic-client",
    OIDC_CLIENT_SECRET: "synthetic-client-secret", OIDC_REDIRECT_URI: "https://dashboard.example.test/api/auth/callback",
    IDENTITY_DATABASE_URL: "postgres://app:synthetic@db.example.test:5432/identity?sslmode=verify-full", OIDC_REQUIRE_MFA: "",
  };
  const saved = Object.fromEntries(Object.keys(settings).map(name => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  const issuer = "https://issuer.example.test";
  globalThis.fetch = async () => Response.json({ issuer: issuer + "/", authorization_endpoint: issuer + "/authorize", token_endpoint: issuer + "/token", jwks_uri: issuer + "/jwks" });
  const asksForFactor = async (/** @type {string | undefined} */ value) => {
    if (value === undefined) delete process.env.OIDC_REQUIRE_MFA; else process.env.OIDC_REQUIRE_MFA = value;
    setRuntime(null);
    const { oidc } = getRuntime();
    return new URL(await oidc.authorizationUrl(oidc.newTransaction())).searchParams.has("acr_values");
  };
  try {
    Object.assign(process.env, settings);
    for (const off of [undefined, "", "false"]) assert.equal(await asksForFactor(off), false, String(off));
    assert.equal(await asksForFactor("true"), true);
    for (const typo of ["TRUE", "yes", "1", "ture"]) await assert.rejects(asksForFactor(typo), /OIDC_REQUIRE_MFA/, typo);
  } finally {
    setRuntime(null);
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});
