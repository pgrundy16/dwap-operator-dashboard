import { spawnSync } from "node:child_process";

// TAP includes a test count even when the runner exits successfully without executing a case.
const result = spawnSync(process.execPath, ["--test-reporter=tap", "--test", ...process.argv.slice(2)], {
  encoding: "utf8", maxBuffer: 16 * 1024 * 1024,
});
process.stdout.write(result.stdout || "");
process.stderr.write(result.stderr || "");
if (result.status !== 0 || !/^# pass [1-9]\d*$/m.test(result.stdout) ||
    !/^# skipped 0$/m.test(result.stdout) || !/^# todo 0$/m.test(result.stdout)) process.exitCode = 1;
