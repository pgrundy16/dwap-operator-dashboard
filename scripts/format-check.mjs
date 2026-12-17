import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard",
  "src", "server", "api", "apps-script", "scripts", "tests", "contracts", "qa", "test-fixtures/booking-site"], { encoding: "utf8" });
for (const name of files.split("\0").filter(name => existsSync(name) && /\.(?:[cm]?[jt]sx?|gs|css|html)$/.test(name))) {
  const source = readFileSync(name, "utf8");
  if (/[^\S\n]+$/m.test(source) || !source.endsWith("\n") || /^\t/m.test(source)) {
    console.error("Check indentation, line endings and trailing whitespace in", name);
    process.exitCode = 1;
  }
}
