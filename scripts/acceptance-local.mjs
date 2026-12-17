// No provider requests. Advisory checks need access to the npm registry.
import { spawnSync } from "node:child_process";
const revision = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim();
console.log(`Candidate ${revision} LOCAL ${new Date().toISOString()}`);
for (const script of ["lint", "format:check", "typecheck", "check:gas", "test", "test:contracts", "test:ui", "test:hooks", "check:build", "test:e2e", "scan", "scan:staged", "audit:locks"]) {
  const result = spawnSync("npm", ["run", script], { encoding: "utf8", timeout: 300000 });
  const pass = result.status === 0;
  if (!pass) process.exitCode = 1;
  console.log(pass ? "PASS" : "FAIL", script);
}
