// Release engineering helpers (M6.5.10, docs/m6.5/DEPLOYMENT.md). Pure functions, no network, no external account access.
// Everything here is value-free: configuration is described by NAME, owner and class, and compared by one-way hash. A value is never printed.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export const sha256 = (/** @type {string | Buffer} */ value) => createHash("sha256").update(value).digest("hex");
export const SEMVER = /^\d+\.\d+\.\d+(?:-(?:rc|beta)\.\d+)?$/;

/** Value-free configuration matrix. `where` is Vercel (project settings) or Script (Script Properties). `targets` lists the environments that must define it.
 * `secret` entries are checked for length and for independence from each other and from every other environment. */
export const ENV_MATRIX = Object.freeze([
  { name: "DASHBOARD_APPS_SCRIPT_URL", where: "Vercel", kind: "config", owner: "operator", targets: ["preview", "production"] },
  { name: "DASHBOARD_API_TOKEN", where: "Vercel+Script", kind: "secret", owner: "operator", targets: ["preview", "production"], min: 32 },
  { name: "DASHBOARD_RELAY_KEY", where: "Vercel+Script", kind: "secret", owner: "operator", targets: ["preview", "production"], min: 32 },
  { name: "DASHBOARD_SESSION_SECRET", where: "Vercel", kind: "secret", owner: "operator", targets: ["preview", "production"], min: 32 },
  { name: "DASHBOARD_ORIGINS", where: "Vercel", kind: "config", owner: "operator", targets: ["preview", "production"] },
  { name: "DASHBOARD_SCOPE_ID", where: "Vercel+Script", kind: "config", owner: "operator", targets: ["preview", "production"] },
  { name: "IDENTITY_DATABASE_URL", where: "Vercel", kind: "secret", owner: "operator", targets: ["preview", "production"], min: 12 },
  { name: "OIDC_ISSUER", where: "Vercel", kind: "config", owner: "operator", targets: ["preview", "production"] },
  { name: "OIDC_CLIENT_ID", where: "Vercel", kind: "config", owner: "operator", targets: ["preview", "production"] },
  { name: "OIDC_CLIENT_SECRET", where: "Vercel", kind: "secret", owner: "operator", targets: ["preview", "production"], min: 16 },
  { name: "OIDC_REDIRECT_URI", where: "Vercel", kind: "config", owner: "operator", targets: ["preview", "production"] },
  { name: "OIDC_SUBJECT_PREFIX", where: "Vercel", kind: "config", owner: "operator", targets: ["production"] },
  { name: "OIDC_REQUIRE_MFA", where: "Vercel", kind: "config", owner: "operator", targets: ["preview", "production"], optional: true },
  { name: "SQUARE_ENVIRONMENT", where: "Vercel+Script", kind: "config", owner: "operator", targets: ["preview", "production"] },
  { name: "SQUARE_SANDBOX_MERCHANT_ID", where: "Vercel", kind: "config", owner: "operator", targets: ["preview", "production"] },
  { name: "SQUARE_WEBHOOK_SIGNATURE_KEY", where: "Vercel", kind: "secret", owner: "operator", targets: ["preview", "production"], min: 16 },
  { name: "SQUARE_WEBHOOK_NOTIFICATION_URL", where: "Vercel", kind: "config", owner: "operator", targets: ["preview", "production"] },
  { name: "SQUARE_WEBHOOK_TOKEN", where: "Vercel+Script", kind: "secret", owner: "operator", targets: ["preview", "production"], min: 32 },
  { name: "HEALTH_PROBE_TOKEN", where: "Vercel", kind: "secret", owner: "operator", targets: ["preview", "production"], min: 32 },
  { name: "TELEMETRY_KEY", where: "Vercel", kind: "secret", owner: "operator", targets: ["preview", "production"], min: 32, optional: true },
  { name: "DASHBOARD_ENV", where: "Script", kind: "config", owner: "operator", targets: [], optional: true },
  { name: "DASHBOARD_SPREADSHEET_ID", where: "Script", kind: "config", owner: "operator", targets: [] },
  { name: "LEAD_CALENDAR_ID", where: "Script", kind: "config", owner: "operator", targets: [] },
  { name: "JOBS_CALENDAR_ID", where: "Script", kind: "config", owner: "operator", targets: [] },
  { name: "SQUARE_SANDBOX_ACCESS_TOKEN", where: "Script", kind: "secret", owner: "operator", targets: [] },
  { name: "SQUARE_SANDBOX_LOCATION_ID", where: "Script", kind: "config", owner: "operator", targets: [] },
]);
/** Names the platform provides; they are never operator configuration. */
export const PLATFORM_NAMES = Object.freeze(["NODE_ENV", "VERCEL_ENV", "VERCEL_GIT_COMMIT_SHA", "NODE_TEST_CONTEXT"]);

/** @param {string} text @returns {Record<string, string>} dotenv-style, quotes stripped, comments ignored */
export function parseEnv(text) {
  /** @type {Record<string, string>} */ const out = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    if (match) out[/** @type {string} */ (match[1])] = /** @type {string} */ (match[2]).trim().replace(/^(['"])(.*)\1$/, "$2");
  }
  return out;
}

/** Names-only validation of one environment's configuration. Returns problems; never returns, prints or logs a value.
 * @param {Record<string, string | undefined>} env @param {"preview" | "production"} target */
export function checkEnvironment(env, target) {
  /** @type {string[]} */ const problems = [];
  for (const entry of ENV_MATRIX) {
    const value = env[entry.name];
    if (!entry.targets.includes(target)) continue;
    if (!value) { if (!entry.optional) problems.push(`${entry.name}: missing`); continue; }
    if (entry.min && value.length < entry.min) problems.push(`${entry.name}: shorter than ${entry.min} characters`);
  }
  const secrets = ENV_MATRIX.filter(e => e.kind === "secret" && env[e.name]);
  const seen = new Map();
  for (const entry of secrets) {
    const digest = sha256(/** @type {string} */ (env[entry.name]));
    if (seen.has(digest)) problems.push(`${entry.name}: reuses the value of ${seen.get(digest)} (secrets must be independent)`);
    else seen.set(digest, entry.name);
  }
  const origins = String(env.DASHBOARD_ORIGINS || "").split(",").filter(Boolean);
  const unsafe = (/** @type {string} */ o) => { try { const u = new URL(o.trim()); return u.protocol !== "https:" || u.hostname === "localhost"; } catch { return true; } };
  if (origins.some(unsafe)) problems.push("DASHBOARD_ORIGINS: every origin must be a valid https origin that is not localhost");
  if (target === "production" && origins.some(o => /\.vercel\.app$/.test(safeHost(o)) && /-git-|-[a-z0-9]{9}-/.test(safeHost(o)))) problems.push("DASHBOARD_ORIGINS: production lists a preview-style hostname");
  if (env.SQUARE_ENVIRONMENT && env.SQUARE_ENVIRONMENT !== "sandbox") problems.push("SQUARE_ENVIRONMENT: only sandbox is supported; live Square needs a separate approved change");
  if (env.OIDC_REQUIRE_MFA && !["true", "false"].includes(env.OIDC_REQUIRE_MFA)) problems.push("OIDC_REQUIRE_MFA: must be true, false or empty");
  if (env.OIDC_ISSUER && !/^https:\/\//.test(env.OIDC_ISSUER)) problems.push("OIDC_ISSUER: must be https");
  if (env.DASHBOARD_APPS_SCRIPT_URL && !/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(env.DASHBOARD_APPS_SCRIPT_URL)) problems.push("DASHBOARD_APPS_SCRIPT_URL: not a Web App /exec URL");
  if (target === "production" && !env.OIDC_SUBJECT_PREFIX) problems.push("OIDC_SUBJECT_PREFIX: required in production");
  for (const name of Object.keys(env)) if (name.startsWith("VITE_")) problems.push(`${name}: public build variables are forbidden`);
  return problems;
}
const safeHost = (/** @type {string} */ origin) => { try { return new URL(origin.trim()).hostname; } catch { return ""; } };

/** Names that carry the same value in both environments. Preview must never share a secret, database, tenant or Script with production.
 * @param {Record<string, string | undefined>} a @param {Record<string, string | undefined>} b */
export function sharedValues(a, b) {
  const isolated = ENV_MATRIX.filter(e => e.where !== "Script" && e.name !== "SQUARE_ENVIRONMENT" && e.name !== "DASHBOARD_SCOPE_ID" && e.name !== "OIDC_SUBJECT_PREFIX");
  return isolated.filter(e => a[e.name] && b[e.name] && sha256(/** @type {string} */ (a[e.name])) === sha256(/** @type {string} */ (b[e.name]))).map(e => e.name);
}

/** @param {{ version: string, sha: string, dirty: boolean, node: string, npm: string, gas: Record<string, string>, locks: Record<string, string>, dist?: string | null }} input */
export function buildManifest(input) {
  return {
    schema: 1, version: input.version, tag: "v" + input.version, sha: input.sha, dirty: input.dirty,
    toolchain: { node: input.node, npm: input.npm },
    locks: input.locks,
    gas: { count: Object.keys(input.gas).length, files: input.gas },
    dist: input.dist ?? null,
    configuration: ENV_MATRIX.map(({ name, where, kind, targets, optional }) => ({ name, where, kind, targets, optional: Boolean(optional) })),
    rollback: { previous: "record the previous manifest and the previous Script version number here before promotion" },
  };
}

/** Compares a recorded manifest with the tree as it is now. Reports missing and extra Script files, changed content, lock drift and a different commit.
 * @param {ReturnType<typeof buildManifest>} recorded @param {ReturnType<typeof buildManifest>} current */
export function verifyManifest(recorded, current) {
  /** @type {string[]} */ const problems = [];
  if (recorded.schema !== 1) problems.push("unsupported manifest schema");
  if (recorded.sha !== current.sha) problems.push(`commit differs (recorded ${recorded.sha.slice(0, 12)}, current ${current.sha.slice(0, 12)})`);
  if (recorded.dirty || current.dirty) problems.push("a manifest must be generated from a clean tree");
  for (const name of Object.keys(recorded.gas.files)) if (!(name in current.gas.files)) problems.push("Script file missing: " + name);
  for (const name of Object.keys(current.gas.files)) if (!(name in recorded.gas.files)) problems.push("Script file not in manifest: " + name);
  for (const [name, digest] of Object.entries(recorded.gas.files)) if (name in current.gas.files && current.gas.files[name] !== digest) problems.push("Script file changed: " + name);
  for (const [name, digest] of Object.entries(recorded.locks)) if (current.locks[name] !== digest) problems.push("lockfile changed: " + name);
  return problems;
}

/** Compares a Script export (name -> content digest) with the reviewed inventory. @param {Record<string, string>} reviewed @param {Record<string, string>} deployed */
export function compareScript(reviewed, deployed) {
  return {
    missing: Object.keys(reviewed).filter(name => !(name in deployed)).sort(),
    extra: Object.keys(deployed).filter(name => !(name in reviewed)).sort(),
    changed: Object.keys(reviewed).filter(name => name in deployed && deployed[name] !== reviewed[name]).sort(),
  };
}

/** @param {string} changelog @param {string} version */
export function changelogSection(changelog, version) {
  const heading = new RegExp(`^## \\[?v?${version.replace(/[.+-]/g, "\\$&")}\\]?(?: .*)?$`, "m").exec(changelog);
  if (!heading) return null;
  const rest = changelog.slice(heading.index + heading[0].length);
  const next = /^## /m.exec(rest);
  return rest.slice(0, next ? next.index : undefined).trim();
}

/** A release entry must record the fields DEPLOYMENT.md requires. @param {string | null} section */
export function changelogProblems(section) {
  if (!section) return ["no changelog section for this version"];
  return ["Compatibility", "Configuration", "Rollback"].filter(word => !new RegExp(`^\\s*[-*]?\\s*\\**${word}`, "mi").test(section)).map(word => `changelog section is missing "${word}"`);
}

/** @param {string} path */
export const readText = path => readFileSync(path, "utf8");
