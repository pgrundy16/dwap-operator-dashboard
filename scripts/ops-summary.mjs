// Summarize exported structured logs: node scripts/ops-summary.mjs [--now ISO] [--expect-probe] < exported.log
// --expect-probe: page when the export holds no health probe at all (use it whenever a probe is scheduled; RUNBOOK §2).
// Prints per-action attempts, error rate and p50/p95, then any alert conditions. Exit 0 = quiet, 2 = alert. Reads stdin only; no network.
import { readFileSync } from "node:fs";
import { evaluateAlerts, parseLog, summarize } from "../server/opsSummary.js";

const nowIndex = process.argv.indexOf("--now");
const now = nowIndex > 0 ? Date.parse(process.argv[nowIndex + 1] ?? "") : Date.now();
if (Number.isNaN(now)) { console.error("Invalid --now"); process.exit(1); }
const { events, rejected } = parseLog(readFileSync(0, "utf8"));
console.log(`events ${events.length}, rejected lines ${rejected}`);
for (const row of summarize(events)) console.log(`${(row.service + "/" + row.action).padEnd(34)} attempts ${String(row.attempts).padStart(4)}  ok ${String(row.ok).padStart(4)}  refused ${String(row.refused).padStart(3)}  dep-errors ${row.dependencyErrors}  timeouts ${row.timeouts}  p50 ${row.p50Ms ?? "-"}ms  p95 ${row.p95Ms ?? "-"}ms`);
const alerts = evaluateAlerts(events, now, undefined, { expectProbe: process.argv.includes("--expect-probe") });
for (const alert of alerts) console.log(`ALERT [${alert.severity}] ${alert.preview}`);
process.exitCode = alerts.length ? 2 : 0;
