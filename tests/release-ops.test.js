import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { ENV_MATRIX, PLATFORM_NAMES, buildManifest, changelogProblems, changelogSection, checkEnvironment, compareScript, parseEnv, sharedValues, verifyManifest } from "../scripts/lib/release.mjs";

const secret = (label, n = 40) => (label + "-synthetic-").padEnd(n, "x");
const goodEnv = () => ({
  DASHBOARD_APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycbSynthetic/exec", DASHBOARD_API_TOKEN: secret("api"), DASHBOARD_RELAY_KEY: secret("relay"), DASHBOARD_SESSION_SECRET: secret("session"),
  DASHBOARD_ORIGINS: "https://dashboard.example", DASHBOARD_SCOPE_ID: "dwap", IDENTITY_DATABASE_URL: "postgres://u:p@db.example/x?sslmode=require", OIDC_ISSUER: "https://tenant.example.auth0.com/",
  OIDC_CLIENT_ID: "client-id-synthetic", OIDC_CLIENT_SECRET: secret("oidc"), OIDC_REDIRECT_URI: "https://dashboard.example/api/auth/callback", OIDC_SUBJECT_PREFIX: "auth0|",
  SQUARE_ENVIRONMENT: "sandbox", SQUARE_SANDBOX_MERCHANT_ID: "MERCHANT", SQUARE_WEBHOOK_SIGNATURE_KEY: secret("sig"), SQUARE_WEBHOOK_NOTIFICATION_URL: "https://dashboard.example/api/square-webhook",
  SQUARE_WEBHOOK_TOKEN: secret("hook"), HEALTH_PROBE_TOKEN: secret("health"),
});

test("environment validation passes a complete synthetic configuration and fails closed, naming problems without values", () => {
  assert.deepEqual(checkEnvironment(goodEnv(), "production"), []);
  const broken = goodEnv();
  delete broken.OIDC_CLIENT_ID;
  broken.DASHBOARD_RELAY_KEY = broken.DASHBOARD_API_TOKEN;
  broken.SQUARE_WEBHOOK_TOKEN = "short-SENTINEL-VALUE";
  broken.DASHBOARD_ORIGINS = "http://localhost:3000,https://ok.example";
  broken.SQUARE_ENVIRONMENT = "production";
  broken.VITE_PUBLIC_THING = "x";
  const problems = checkEnvironment(broken, "production").join("\n");
  for (const expected of ["OIDC_CLIENT_ID: missing", "DASHBOARD_RELAY_KEY: reuses", "SQUARE_WEBHOOK_TOKEN: shorter", "DASHBOARD_ORIGINS", "SQUARE_ENVIRONMENT", "VITE_PUBLIC_THING"]) assert.match(problems, new RegExp(expected));
  assert.equal(problems.includes("SENTINEL"), false, "values are never echoed");
  assert.equal(problems.includes(broken.DASHBOARD_API_TOKEN), false);
  assert.match(checkEnvironment({ ...goodEnv(), OIDC_SUBJECT_PREFIX: "" }, "production").join(), /OIDC_SUBJECT_PREFIX/);
  assert.deepEqual(checkEnvironment({ ...goodEnv(), OIDC_SUBJECT_PREFIX: "" }, "preview"), []);
});

test("preview and production configurations are compared by hash and may not share an isolated value", () => {
  const prod = goodEnv();
  const preview = { ...goodEnv(), DASHBOARD_API_TOKEN: secret("other-api"), IDENTITY_DATABASE_URL: prod.IDENTITY_DATABASE_URL };
  assert.deepEqual(sharedValues(preview, prod).filter(n => n === "IDENTITY_DATABASE_URL" || n === "DASHBOARD_API_TOKEN"), ["IDENTITY_DATABASE_URL"]);
  assert.deepEqual(sharedValues({ ...preview, IDENTITY_DATABASE_URL: "postgres://other" }, prod).includes("IDENTITY_DATABASE_URL"), false);
  assert.deepEqual(parseEnv('# c\nexport A_B=1\nDASHBOARD_SCOPE_ID="dwap"\nbad line\n'), { A_B: "1", DASHBOARD_SCOPE_ID: "dwap" });
});

test("the configuration matrix covers every variable and Script property the code actually reads", () => {
  const known = new Set([...ENV_MATRIX.map(e => e.name), ...PLATFORM_NAMES]);
  const files = dir => readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile() && /\.(js|gs|mjs)$/.test(f.name)).map(f => join(f.parentPath, f.name));
  const unknown = new Set();
  for (const file of [...files("api"), ...files("server"), ...files("apps-script"), "scripts/identity-admin.mjs"]) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/(?:process\.env|\benv)\.([A-Z][A-Z0-9_]{3,})/g)) if (!known.has(m[1])) unknown.add(file + ":" + m[1]);
    for (const m of text.matchAll(/getProperty\("([A-Z][A-Z0-9_]+)"\)/g)) if (!known.has(m[1])) unknown.add(file + ":" + m[1]);
  }
  assert.deepEqual([...unknown], []);
  for (const name of Object.keys(parseEnv(readFileSync(".env.example", "utf8")))) assert.ok(known.has(name), ".env.example documents " + name);
});

test("manifest verification rejects missing, extra and changed Script files, drifted locks, another commit and a dirty tree", () => {
  const base = { version: "0.2.0-rc.1", sha: "a".repeat(40), dirty: false, node: "v24", npm: "11", gas: { "A.gs": "1", "B.gs": "2" }, locks: { "package-lock.json": "x" } };
  const recorded = buildManifest(base);
  assert.deepEqual(verifyManifest(recorded, buildManifest(base)), []);
  const problems = verifyManifest(recorded, buildManifest({ ...base, sha: "b".repeat(40), dirty: true, gas: { "A.gs": "changed", "C.gs": "3" }, locks: { "package-lock.json": "y" } })).join("\n");
  for (const expected of ["commit differs", "clean tree", "Script file missing: B.gs", "not in manifest: C.gs", "Script file changed: A.gs", "lockfile changed"]) assert.match(problems, new RegExp(expected));
  assert.equal(JSON.stringify(recorded).includes("synthetic"), false);
  assert.deepEqual(compareScript({ "A.gs": "1", "B.gs": "2", "C.gs": "3" }, { "A.gs": "1", "B.gs": "x", "Old.gs": "9" }), { missing: ["C.gs"], extra: ["Old.gs"], changed: ["B.gs"] });
});

test("the current release candidate has a complete changelog entry and bad versions are refused", () => {
  const changelog = readFileSync("CHANGELOG.md", "utf8");
  assert.deepEqual(changelogProblems(changelogSection(changelog, "0.2.0-rc.1")), []);
  assert.deepEqual(changelogProblems(changelogSection(changelog, "9.9.9")), ["no changelog section for this version"]);
  assert.match(changelogProblems("- Compatibility: x").join(), /Configuration/);
  const run = (...args) => spawnSync(process.execPath, ["scripts/release.mjs", ...args], { encoding: "utf8" });
  const bad = run("dry-run", "v1.0");
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /FAIL {2}version is semantic/);
  assert.equal(run("verify").status, 1);
});

test("the env command reads a file, fails on a bad one and never prints a value", () => {
  const dir = mkdtempSync(join(tmpdir(), "release-ops-"));
  const file = join(dir, "bad.env");
  writeFileSync(file, "DASHBOARD_API_TOKEN=SENTINEL-TOKEN-VALUE-7731\nSQUARE_ENVIRONMENT=production\n");
  const result = spawnSync(process.execPath, ["scripts/release.mjs", "env", "production", "--file", file], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.equal((result.stdout + result.stderr).includes("SENTINEL"), false);
  assert.match(result.stderr, /SQUARE_ENVIRONMENT/);
  const good = join(dir, "good.env");
  writeFileSync(good, Object.entries(goodEnv()).map(([k, v]) => `${k}=${v}`).join("\n"));
  const ok = spawnSync(process.execPath, ["scripts/release.mjs", "env", "production", "--file", good], { encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stderr);
});

test("CI policy: actions are pinned, PR workflows hold no secrets, the release workflow cannot deploy and requires an approval environment", () => {
  const foundation = readFileSync(".github/workflows/foundation.yml", "utf8");
  const release = readFileSync(".github/workflows/release.yml", "utf8");
  for (const text of [foundation, release]) {
    for (const m of text.matchAll(/^\s*-?\s*uses:\s*(\S+)/gm)) assert.match(m[1], /^(\.\/\.github\/workflows\/[\w.-]+|[\w.-]+\/[\w.-]+@[0-9a-f]{40})$/, "unpinned action " + m[1]);
    assert.doesNotMatch(text, /pull_request_target/);
    assert.match(text, /^permissions:\n  contents: read/m, "default token is read-only");
  }
  assert.doesNotMatch(foundation, /secrets\./, "pull request jobs have no secret access");
  assert.doesNotMatch(release, /secrets\.(?!GITHUB_TOKEN)/);
  assert.doesNotMatch(release.replace(/^\s*#.*$/gm, ""), /vercel|clasp|script\.google\.com|squareup/i, "the release workflow has no deployment target");
  // Free-text inputs must reach shell steps only through environment variables.
  for (const block of release.matchAll(/run: \|?[^\n]*(?:\n {10}[^\n]*)*/g)) assert.doesNotMatch(block[0], /\$\{\{\s*inputs/);
  const tag = release.slice(release.indexOf("\n  tag:"));
  assert.match(tag, /environment: production-release/);
  assert.match(tag, /if: \$\{\{ !inputs\.dry_run \}\}/);
  assert.match(tag, /needs: candidate/);
  assert.match(release.slice(0, release.indexOf("\n  tag:")), /needs: verify/);
  assert.equal((release.match(/contents: write/g) ?? []).length, 1, "write access is confined to the tag job");
  assert.match(foundation, /workflow_call:/);
});
