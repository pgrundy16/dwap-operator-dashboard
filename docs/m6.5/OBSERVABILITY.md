# M6.5.10 · Production observability

Original §4.5. Shared package with [deployment](DEPLOYMENT.md). Design only, December 11, 2026. Application 80cdb7d, planning base fcc2db9. No implementation revision, monitoring configuration, measured baseline or alert proof. Operator approval of destinations, access, retention, thresholds and coverage hours remains open.

## Instrumentation order

1. Inventory browser failures in App and lib/api, session/jobs/webhook exits, server/auth and server/appsScript transport, Script dispatch, lock and persistence stages, Calendar and Square calls. Include the existing Billing.gs diagnostic Logger output. Inspect platform defaults for automatic URL, exception and request capture. Replace free-form serialization with a tested event builder before enabling collection.
2. Adopt [.9 identifiers and outcome rules](RELIABILITY.md). Mint one random correlationId at the gateway per attempt, ignore caller-supplied identifiers for trust, return it in the response header and operator envelope and propagate it through authenticated Script calls. Validate at both ends. Keep webhook responses provider-compatible. Associate provider calls locally without changing signed bytes or passing private IDs downstream.
3. Emit start and terminal events for critical stages, including denied, failed, pending, duplicate, recovered and unknown outcomes. Join retries via a keyed opaque operation reference in restricted diagnostics. Keep Request ID, operation ID, attempt, webhook event and provider idempotency keys distinct. Maintain [.7 attributable audit](IDENTITY.md) separately. A telemetry outage must not replay an effect or turn failure into success. Missing mandatory audit follows the protected write gate.
4. Catch render, transport, decode and unhandled browser failures. Show a safe reference when available. Submit only bounded error classifications and build metadata through a rate-limited same-origin collector with schema/origin checks. Treat browser reports as untrusted, drop on transport failure without recursion, and disable in demo. No session replay, console scraping or automatic form capture.

**Event contract** · Required schema version, UTC timestamp, environment alias, build, service, action, stage, outcome, stable code and duration in ms. Add validated attempt reference, attempt ordinal, remaining budget, effect, provider class/status family and receipt disposition where applicable. Use closed enums and bounded integers. Reject extra fields before serialization. Keep identifiers out of metric labels. Never record raw IDs, names, addresses, amounts, messages, notes, tokens, cookies, headers, URLs, bodies, provider exceptions or unfiltered stacks. Keep the protected join key server-side and versioned. Test nested private sentinels through every sink including alert previews.

## Signals and response

Count attempts separately from unique completed operations. Calculate error rate against eligible attempts in the same window. Split business refusals from dependency errors. Track p50/p95 latency, timeout count, lock wait, retries exhausted, backlog count and oldest pending age. Use UTC for event ordering and Toronto time for business interpretation. Preserve sparse counts alongside rates.

| Signal | Proposed trigger for isolated rehearsal | Owner and first response |
| --- | --- | --- |
| Wrong target, duplicate effect, unverified payment marked verified, lost required audit or private marker | One confirmed occurrence | Operator immediately fences affected writes, preserves evidence and escalates to security/privacy owner. No automatic reopen. |
| Intake, confirmation, reschedule, terminal cleanup or Calendar transfer | Pending past agreed recovery window or three consecutive dependency failures in ten minutes | Operations checks lock/readback and both calendar identities before resuming the original intent. |
| Square create/publish, webhook disposition, reconciliation or communication approval/outcome | Any unresolved financial inconsistency, exhausted retries or overdue pending handoff | Billing owner compares authoritative evidence and receipts. Check delivery manually before another send. |
| Session, authorization and service access | Five unexpected denials per route in five minutes or one accepted revoked principal | Security owner checks rollout, grants and abuse limits. Escalate unauthorized success immediately. |
| UI, gateway, Script, Sheets and external availability | Two consecutive failed probes, missing heartbeat for two intervals, or p95 over budget for two five-minute windows with at least 20 samples each | Release owner compares builds and failing stage. Use consecutive failures at low volume. Check the monitor separately. |

Start with a five-minute read-only shell/build probe and a restricted readiness check for compatible configuration and dependency access under a quota budget. Return minimal status, never rows or configuration. Use passive recent request outcomes where active checks would create effects. Show unknown when evidence is stale. No invoice, email, calendar mutation or public diagnostic route. Test the alert path independently with a synthetic heartbeat.

**Routing** · X04 must replace or approve these trial numbers before release. Assign named primary and backup, private channel, acknowledgement deadline and escalation coverage. Group by environment, stage and code. Send first failure, escalate an unacknowledged incident at the deadline and notify recovery after two healthy windows and backlog reconciliation. Never suppress a new integrity incident. Include build, safe reference, impact, time and runbook link only.

## Storage, incident handling and exit

Evaluate native Vercel and Google logs first using the same synthetic trace. Compare cross-service search, redaction before ingestion, export restrictions, deletion, region, cost, alert latency and idle monitoring against a centralized sink. Prefer native collection if the operator can locate both legs and receive tested alerts within budget. Otherwise pilot one approved collector with the same schema and repeat privacy review before export. No vendor selected or external setup assumed.

Propose seven days of restricted diagnostics and 30 days of nonidentifying aggregates, subject to [.8 privacy approval](SECURITY.md) and demonstrated provider deletion. Separate preview and production readers, restrict raw access to assigned responders, audit exports, revoke on role change and test expiry including copies. Keep financial records, protected audit and approved incident holds under separate schedules.

**Incident drill** · Acknowledge and record time/build → scope by safe reference → fence affected actions → inspect authorized durable receipts and provider truth → resume only a proven safe stage or request manual review → [roll back if compatible](DEPLOYMENT.md) → verify neighbors, backlog and alerts → record reopening authority, cause and regression case. For exposure, limit access and involve the privacy lead immediately.

**Exit** · [L10/L11/L14, D05, M05, X03/X04](ACCEPTANCE.md) must demonstrate trace continuity across retries, zero leaked markers, sink failure isolation, denied diagnostic access, timed alert delivery/escalation/clear, low-volume detection and measured overhead. Next after .9 freeze the event schema and build redaction fixtures before instrumenting handlers.
