// Local release tooling. Never deploys, never touches Vercel, Google, Square or GitHub accounts.
//   node scripts/release.mjs manifest [--out outputs/release-manifest.json]
//   node scripts/release.mjs verify <manifest.json>
//   node scripts/release.mjs env <preview|production> [--file path]      (names only; reads process.env when no file)
//   node scripts/release.mjs compare <preview.env> <production.env>      (prints names that share a value, never values)
//   node scripts/release.mjs gas-plan [--deployed <dir with exported .gs/appsscript.json>]
//   node scripts/release.mjs dry-run <version>                           (every local gate a release needs, in order)
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { gasFiles } from "./gas-build.mjs";
import { buildManifest, changelogProblems, changelogSection, checkEnvironment, compareScript, parseEnv, SEMVER, sha256, sharedValues, verifyManifest } from "./lib/release.mjs";

const [command, ...rest] = process.argv.slice(2);
const option = (/** @type {string} */ name) => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : undefined; };
const git = (/** @type {string[]} */ ...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

function currentManifest() {
  const version = JSON.parse(readFileSync("package.json", "utf8")).version;
  const gas = Object.fromEntries(Object.entries(gasFiles()).map(([name, content]) => [name, sha256(content)]));
  const locks = Object.fromEntries(["package-lock.json", "qa/package-lock.json", "test-fixtures/booking-site/package-lock.json"].filter(existsSync).map(path => [path, sha256(readFileSync(path))]));
  return buildManifest({ version, sha: git("rev-parse", "HEAD"), dirty: git("status", "--porcelain").length > 0, node: process.version, npm: execFileSync("npm", ["--version"], { encoding: "utf8" }).trim(), gas, locks });
}
const fail = (/** @type {string[]} */ problems) => { for (const p of problems) console.error("PROBLEM " + p); process.exit(1); };

if (command === "manifest") {
  const manifest = currentManifest();
  const out = option("--out") ?? "outputs/release-manifest.json";
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(manifest, null, 2) + "\n");
  console.log(`wrote ${out} (${manifest.gas.count} Script files, commit ${manifest.sha.slice(0, 12)}${manifest.dirty ? ", DIRTY tree" : ""})`);
} else if (command === "verify") {
  const path = rest[0];
  if (!path) fail(["manifest path required"]);
  const problems = verifyManifest(JSON.parse(readFileSync(/** @type {string} */ (path), "utf8")), currentManifest());
  if (problems.length) fail(problems);
  console.log("manifest matches the current tree");
} else if (command === "env") {
  const target = rest[0];
  if (target !== "preview" && target !== "production") fail(["target must be preview or production"]);
  const file = option("--file");
  const problems = checkEnvironment(file ? parseEnv(readFileSync(file, "utf8")) : process.env, /** @type {"preview" | "production"} */ (target));
  if (problems.length) fail(problems);
  console.log(`${target}: configuration names, lengths and independence pass (values not printed)`);
} else if (command === "compare") {
  const [a, b] = rest;
  if (!a || !b) fail(["two env files required"]);
  const shared = sharedValues(parseEnv(readFileSync(/** @type {string} */ (a), "utf8")), parseEnv(readFileSync(/** @type {string} */ (b), "utf8")));
  if (shared.length) fail(shared.map(name => name + ": same value in both environments"));
  console.log("no isolated name shares a value between the two environments");
} else if (command === "gas-plan") {
  const reviewed = Object.fromEntries(Object.entries(gasFiles()).map(([name, content]) => [name, sha256(content)]));
  const dir = option("--deployed");
  if (dir) {
    const deployed = Object.fromEntries(readdirSync(dir).filter(n => /\.(gs|js|json)$/.test(n)).map(n => [n === "Contracts.js" ? "Contracts.gs" : n.replace(/\.js$/, ".gs").replace("appsscript.gs", "appsscript.json"), sha256(readFileSync(dir + "/" + n, "utf8"))]));
    const diff = compareScript(reviewed, deployed);
    console.log(JSON.stringify(diff, null, 2));
    if (diff.missing.length || diff.extra.length || diff.changed.length) process.exit(2);
    console.log("exported Script matches the reviewed inventory");
  } else console.log(`reviewed inventory: ${Object.keys(reviewed).length} files\n` + Object.entries(reviewed).map(([n, d]) => `${d.slice(0, 12)}  ${n}`).join("\n") + "\nRun npm run build:gas, then copy ALL of outputs/gas/ into the isolated Script (see docs/m6.5/DEPLOYMENT.md#script-release).");
} else if (command === "dry-run") {
  const version = rest[0] ?? "";
  const steps = [];
  const check = (/** @type {string} */ name, /** @type {string[]} */ problems) => { steps.push([name, problems]); };
  check("version is semantic (vMAJOR.MINOR.PATCH, optional -rc.N or -beta.N)", SEMVER.test(version) ? [] : ["invalid version " + version]);
  check("changelog records compatibility, configuration and rollback", changelogProblems(changelogSection(existsSync("CHANGELOG.md") ? readFileSync("CHANGELOG.md", "utf8") : "", version)));
  check("Script inventory builds and every file is accounted for", (() => { try { gasFiles(); return []; } catch (error) { return [String(error instanceof Error ? error.message : error).slice(0, 200)]; } })());
  check("tree is clean and manifest can be generated", git("status", "--porcelain") ? ["working tree has uncommitted changes (a real release requires a clean tree)"] : []);
  let failed = 0;
  for (const [name, problems] of steps) { console.log((problems.length ? "FAIL  " : "ok    ") + name); for (const p of problems) { console.log("      - " + p); failed += 1; } }
  console.log(failed ? "\nDry run found problems. Nothing was deployed or changed." : "\nDry run passed. Nothing was deployed or changed. Continue with docs/m6.5/DEPLOYMENT.md#release-procedure.");
  process.exitCode = failed ? 1 : 0;
} else {
  console.error("usage: release.mjs manifest|verify|env|compare|gas-plan|dry-run");
  process.exit(1);
}
