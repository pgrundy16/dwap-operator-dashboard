import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const keys = ["DASHBOARD_SESSION_SECRET", "DASHBOARD_PASSPHRASE", "DASHBOARD_RELAY_KEY", "OIDC_CLIENT_SECRET", "IDENTITY_DATABASE_URL", "DASHBOARD_API_TOKEN", "SQUARE_WEBHOOK_SIGNATURE_KEY", "SQUARE_SANDBOX_ACCESS_TOKEN"];
const env = { ...process.env };
for (const key of Object.keys(env)) if (key.startsWith("VITE_")) throw Error("Unexpected public build variable");
for (const key of keys) env[key] = "dwap_synthetic_private_marker_" + key;
for (const dir of [".", "test-fixtures/booking-site"]) {
  execFileSync("npm", ["run", "build"], { cwd: dir, env, stdio: "inherit" });
  const digest = createHash("sha256");
  const root = join(dir, "dist");
  for (const file of readdirSync(root, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name)).sort()) {
    const content = readFileSync(file);
    assert(!content.includes("dwap_synthetic_private_marker_"), "Private marker in build");
    digest.update(file).update(content);
  }
  console.log(dir, digest.digest("hex"));
}
