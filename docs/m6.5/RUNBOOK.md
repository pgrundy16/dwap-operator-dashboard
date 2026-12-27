# M6.5.10 · Operations runbook

**December 18, 2026.** Local implementation only: nothing here has run against a deployed environment, a monitoring destination or a real incident. Thresholds are trial numbers the operator must approve (X04). Design basis: [OBSERVABILITY.md](OBSERVABILITY.md), [DEPLOYMENT.md](DEPLOYMENT.md), [RELIABILITY.md](RELIABILITY.md), [SECURITY.md](SECURITY.md).

## 1. What the system emits

Every gateway route (`jobs`, `session`, `admin`, `authcb`, `webhook`, `report`, `health`) and the Apps Script write **one JSON line per stage** to standard output (Vercel runtime logs) or `console.log` (Apps Script execution log / Cloud Logging). Schema v1, closed vocabulary, no free text:
`v, ts (UTC), env, build (12 hex), service, action, stage, outcome, code, durationMs` plus optional `correlationId, attempt, budgetMs, effect, provider, statusFamily, disposition, opRef, count`. Source of truth: `server/telemetry.js` (gateway) and `apps-script/Telemetry.gs` (Script). Anything outside that vocabulary is rejected before serialization and replaced by a bare `TELEMETRY_REJECTED` marker, so an unexpected field is itself a countable signal and never a leak.

**Correlation.** The gateway mints one random UUID per attempt (a caller-supplied value is never trusted), returns it as `X-Correlation-Id` and in the error/receipt body (what the operator quotes as the "Reference"), and sends it to the Script as `correlationId`. The Script validates it (a malformed one is replaced and logged `CORRELATION_MISMATCH`). **Search both logs for that one ID** to see gateway and Script legs together. A retry is a new attempt with a new ID; join attempts of one business command through `opRef` (a keyed, one-way reference to the operation ID; webhooks use a separate keyed reference to the Square event ID). Raw Request IDs, Square IDs, names, notes, amounts, URLs, tokens, cookies, provider text and stacks are never logged. [.7 attributable audit](IDENTITY.md) stays in the identity database and is not a log.

**Never in logs, by construction (tested):** see `tests/observability.test.js` (sentinels planted in notes, names, Request IDs, URLs, provider errors, cookies, tokens and email addresses through every route, the Script, the collector, health, alert previews and the browser reporter).

## 2. Signals and alert conditions

Run the summary on exported logs (no paid service): `npm run ops:summary < exported.log` (add `--now ISO` to replay, and `--expect-probe` whenever a probe is scheduled so an export with no probe at all pages). Export Script lines from the Apps Script executions log as the raw JSON text; set the `DASHBOARD_ENV` Script Property so they carry the right `env`. It prints attempts, refusals (business denials, kept apart from dependency errors), dependency errors, timeouts, error rate and p50/p95 per route/action, then evaluates the alert rules in `server/opsSummary.js`. Exit code 2 means at least one alert. Low volume: a rate is never shown without its count, and consecutive-failure rules (not rates) cover quiet periods.

| Rule | Trigger (trial) | Severity | First response |
| --- | --- | --- | --- |
| `integrity` | Any event with `effect=partial`, `RECONCILIATION_REQUIRED`, a write readback mismatch (`UPSTREAM_INVALID` with `effect=unknown`) or `CORRELATION_MISMATCH` in 60 min | page | Section 4 (integrity). Fence writes, do not retry. |
| `dependency:<provider>` | 3 consecutive failures for the same provider (`script`, `square`, `postgres`, `oidc`) inside 10 min with no success between | page | Check the dependency, then the pending list; section 4 (dependency). |
| `webhook-pending` | 3 or more webhook responses with `disposition=pending` in 30 min and no later success | page | Square retries on its own; confirm Script reachability and lock health, then read the invoice state in Square. |
| `denial-burst` | 5 or more session/authorization/signature denials on one service in 5 min | ticket | Possible abuse or a rollout mismatch; section 4 (access). A single *accepted* revoked principal is an integrity incident. |
| `latency:fast` / `latency:slow` | p95 over 8 s (15 s for billing and communication actions) in two consecutive 5-min windows, each with 20+ samples | ticket | Compare build, then lock wait, Script and provider timing. |
| `heartbeat-missing` | No `health/probe` event for 10 min after probes were seen, or none at all with `--expect-probe` | page | The monitor or the shell is down; check the monitor separately first. |

**Probes.** `GET /api/health` is public and returns only `{ ok, build }`. With `Authorization: Bearer $HEALTH_PROBE_TOKEN` it adds readiness: configuration shape, Script target shape and an identity-database ping (3 s cap), as pass/fail only. It never calls the Script, Sheets, Calendar or Square (no effect can be created and no quota is spent), so their health is judged from recent request outcomes in the logs. A free scheduler (for example a GitHub Actions cron or any uptime checker the operator already has) can call the public form every 5 minutes and the bearer form at most hourly (it wakes the identity database, and more often would exhaust Neon's free monthly compute); **whichever sends the alert must itself be checked by a synthetic heartbeat**. Routing, named primary and backup, acknowledgement deadline and coverage hours are operator decisions (checklist O-4).

## 3. Access and retention (proposal; operator approves)

| Data | Where | Readers | Retention |
| --- | --- | --- | --- |
| Structured events (no identifiers) | Vercel runtime logs; Apps Script execution log / Cloud Logging | Operators with Vercel or Script access only; separate Preview and Production access; no public log drain, no third-party sink without a repeat privacy review | Target 7 days of restricted diagnostics. **Vercel's native retention is plan-dependent and short; check [current limits](https://vercel.com/docs/observability/limits-and-pricing) and, if it is shorter than 7 days, export the summary daily (or accept the shorter window in writing).** Aggregates (counts, p50/p95, no IDs) may be kept 30 days. |
| Attributable audit (who did what) | Identity database `audit_events` | Administrators; restricted role | Per the privacy decision P1 in SECURITY.md; separate from logs |
| Financial records and receipts | Workbook, Square | Per existing business rules | Unchanged by this package |

Revoke log access at role change; audit exports; deletion by provider expiry only (copies count: delete exported files with the same schedule). Logs hold no personal data by design, which is what makes the short native window acceptable; do not add free text to an event to "help debugging" (the builder will refuse it).

## 4. Incident response

**Acknowledge** → record time, build and Reference (correlation ID) → **scope** by that ID across both logs → **fence** affected actions (below) → inspect provider truth (Square invoice/payment, calendar events, workbook rows) → **resume only a proven safe stage** or request manual review → roll back if compatible (section 5) → verify neighbors, backlog and alerts → record cause, reopening authority and a regression test.

* **Integrity (wrong target, duplicate effect, unverified payment, lost audit):** stop the writer first (remove the operator role's write path by setting a maintenance origin list, or suspend affected operators with `scripts/identity-admin.mjs`/the admin API, or rotate `DASHBOARD_API_TOKEN` in both places which makes the Script refuse the gateway). Preserve logs and the audit table. Never replay an invoice, message or calendar change; reconcile by Request ID against provider truth. Tell the privacy owner at once if any private marker appeared in a log.
* **Unknown outcome (`effect=unknown`, `DEADLINE_EXCEEDED`):** the dashboard has already told the operator to check the job before repeating. Read the job, the calendar pair and the invoice; only then repeat.
* **Dependency down:** Script/Sheets quota or outage → reads fail with `UPSTREAM_*`, writes report `unknown`; wait, do not hammer. Postgres/Auth0 down → sign-in and every gateway call fail closed (`AUTH_UNAVAILABLE`); existing sessions cannot be validated, which is intended.
* **Access:** a burst of denials with valid-looking sessions after a deploy is usually a version mismatch (section 5). Unauthorized success is an integrity incident.
* **Exposure:** limit access, rotate affected credentials by class (OPERATOR-ACTIONS §4 item 3), involve the privacy lead.
* **Communication/billing retries:** never resend a message or recreate an invoice until delivery or the invoice has been checked manually.

## 5. Rollback and recovery

**Before any promotion record:** previous Vercel deployment (alias), previous Script version number, the previous release manifest (`outputs/release-manifest.json` from the last release run), and the Script version the manifest names.

**Decision.** Roll back on unexpected denial, elevated errors, missed alerts, wrong target, ambiguous side effects or incompatible state. Stop promotion, fence writes, preserve receipts and pending operations.

1. Disable new writers (set the origin list to maintenance, or suspend the operator role).
2. **Gateway/UI** → promote the previous Vercel deployment (Vercel dashboard: Deployments → previous → Promote; this is an operator action and a documented one-step action).
3. **Script** → only if needed and compatible: Deploy → Manage deployments → edit the existing deployment to the previous version (keeps the `/exec` URL). The Script and gateway are a matched pair across the M6.5.7 boundary: an older Script cannot talk to the new gateway and the reverse. Never relax assertion checks to accommodate an older caller.
4. Verify pairing with one read (`GET /api/jobs` while signed in), the deep health probe, and `node scripts/release.mjs gas-plan --deployed <exported Script dir>` against the manifest.
5. Reopen writers only after neighbors, backlog counts and alert clearance are verified.

**Data recovery.** Restore the workbook or database to a *disposable copy* first, compare by Request ID with current provider truth, keep newer evidence, reconcile explicitly. Identity data: restore the Postgres backup to a new database, re-point `IDENTITY_DATABASE_URL` only after comparing operators, roles and revocations (a restored backup can resurrect a revoked session or operator: revoke sessions for everyone afterwards). Record recovery time and data loss against the approved limits (decision O-6).

**Drills (operator evidence, not yet performed):** one synthetic alert delivery and escalation; one rollback rehearsal on the isolated pair; one restore into a disposable copy.
