# [PLACEHOLDER COMPANY] Dashboard roadmap

Deliver a portfolio-quality Operator Dashboard for reviewing intake, scheduling jobs, and managing billing and customer communications. Keep the booking website and Time Ticket independently deployable. Use synthetic data for portfolio and acceptance evidence. Production adoption and any visibility changes have their own release checks.

**Current sequence** M0–M5 baseline → M6 accepted and merged → M6.5 engineering and security hardening → M7–M11 in order → resource scheduling discovery. The [handoff](HANDOFF.md) carries the current checkpoint.

## Dashboard milestones and gates

| Milestone | Status and acceptance gate |
| --- | --- |
| M0 — Repository and data protection | **Source baseline established.** Independent public repository, ignore rules, sanitized fixtures, and server-only configuration in place. M6 A28 passed by operator confirmation for credential and deployment retirement. [Public history and privacy verification](m6.5/SECURITY.md#public-repository-review) remains open under .8. |
| M1 — Shared architecture | **Test contract documented and partly verified.** Confirm tab/header mappings, Request ID and display Job ID, lifecycle, manual payment boundary, Toronto time and app ownership on schema changes. Production mappings and Time Ticket allocation remain open. [Data contract](data-contract.md) |
| M2 — Authenticated gateway | **Implemented and locally tested for one operator.** Same-origin gateway, signed session, server-held Apps Script token and independent validation. Individual identities, authorization and attribution, revocation and durable abuse controls are M6.5 gates. |
| M3 — Reliable job loading | **Implemented locally.** Demo/live separation, loading/empty/error/retry and expiry states, malformed-row handling, and Toronto formatting. [A05 and Batch 6](m6-acceptance-ledger.md) document operator-reported isolated intake → Sheet → dashboard and UI checks. Production remains unverified. |
| M4 — Operator booking management | **Accepted on isolated baseline; merged.** Validated edits, quotes/deposits/balance, notes and actual duration, contact links, lifecycle guards/dialogs, and persistence across refresh. Payment amounts and balance flags in this baseline are operator records. [Acceptance evidence](milestones-4-5-final-verification.md) |
| M5 — Calendar synchronization | **Accepted on isolated baseline; merged.** Distinct lead and Jobs IDs, one reconciled event per Request ID, conflict alternatives, retry-safe lead transfer, confirmed rescheduling and DONE event update. Applicable fault recovery, DST and colour rollback checks were completed during M6 closeout. Broader concurrency/load coverage remains bounded by documented Google lock and provider limitations. [M4–M5 evidence](milestones-4-5-final-verification.md) and [M6 ledger](m6-acceptance-ledger.md) |
| M6 — Complete operational workflow | **Complete and merged.** Square billing and reconciliation, manually approved customer communication, terminal outcomes and complete lifecycle acceptance are recorded in the [M6 acceptance ledger](m6-acceptance-ledger.md). The release preserves main's custom booking contact fields. |
| M6.5 — Architecture, security and reliability hardening | **In progress before M7.** Redesign authentication and the operator workspace (.0), preserving M6 behavior. Coordinate with React extraction (.6). Follow [package status](m6.5/PROGRESS.md) and [acceptance gates](m6.5/ACCEPTANCE.md). Remediate the security audit, standardize errors and validation, add multi-operator identity and type checks, improve observability and deployment automation, modularize Apps Script and React with targeted hooks, retire technical debt, and close baseline test gaps. [Hardening and audit plan](hardening-plan.md) |
| M7 — AI-assisted quoting | **Planned.** Obtain/version quoting rules. Apply deterministic pricing constraints in code, call the model from the server and evaluate it against the versioned quoting rules. Validate structured recommendations for classification, missing inputs, risk, duration, crew, rationale, and English/French drafts. Reject malformed or out-of-policy output. |
| M8 — Human approval | **Planned.** Show editable recommendations, rationale and message previews. Require explicit approval before retaining approved values or initiating external actions. Persist approval and repeat-action keys. |
| M9 — Approved external action automation | **Planned.** Build on M6 payment verification and operator-initiated communications. Automate approved Square, Quo and required email actions with provider/test accounts, privacy rules, webhook/signature validation where relevant, idempotency, delivery/error records, invoice IDs and verified payment status. Failures must be visible and recoverable. |
| M10 — End-to-end tests and production hardening | **Planned.** Exercise deployed synthetic intake, roles, invalid requests, service failure, lifecycle and financial integrity, calendar conflicts/retries, AI constraints and approval, automated cross-service actions, repeated actions, and mobile. Document limitations and recovery operations. This extends M6.5 coverage to the M7–M9 system. |
| M11 — Portfolio and production release | **Planned.** Prepare README, architecture diagram, environment instructions, synthetic screenshots, implemented/planned features, tests, known limits, and a Time Ticket link. Review files and full Git history for credentials and real data, and confirm deployment configuration before any production use or visibility change. |

M4–M5 isolated acceptance was reported complete and merged at `2e21819`. M6 acceptance was completed and merged at `1b47ab2`. The [M6 acceptance ledger](m6-acceptance-ledger.md) is the release record; detailed manual procedures preserve historical execution guidance. See [testing](TESTING.md) for automated versus deployed evidence.

M9 billing follow-up will add an auditable resolution workflow for cash/external invoice remittances and refund exceptions. Track operator approval, who resolved it and when, and the provider facts supporting the disposition. Keep manual collections and reimbursements distinct from verified Square card funds. Pending refunds, completed refunds and failed or rejected refunds need distinct dispositions. Resolving a review must preserve the original provider evidence and avoid automatic payment, refund or lifecycle changes.

## Related Time Ticket milestones

Time Ticket follows its own [repository roadmap](https://github.com/pgrundy16/dwap-time-ticket/blob/main/docs/PROJECT_ROADMAP.md). The shared gates below retain the dependency on the booking Request ID and workbook contract.

| Milestone | Status and shared gate |
| --- | --- |
| M0 — Separate repository | **Established.** Preserve independent versioning, sanitized examples, and a single source of Apps Script. The repository is private. Keep it private and synthetic-only until M5 passes. |
| M1 — Workbook contract | **In progress.** Verify synthetic native Sheet tabs, headers, formulas and protections, pay periods, mapping to employee allocations and Request IDs, classification column S, key column AM, travel/vehicle return, exact vs rounded hours and office review. |
| M2 — Revenue classification | **Planned.** Confirm business-owned codes for move/junk/delivery and residential/commercial where applicable. Validate at both boundaries, persist raw selection, and verify column S and summary behavior for valid, missing and invalid codes. |
| M3 — Confirmed booking sync | **Partial.** Current date lookup by Request ID lacks confirmation/assignment filtering. Preserve multiple/manual jobs and reassignment, reject unconfirmed or cancelled work, and verify lifecycle and dates with the dashboard. |
| M4 — Reliable offline delivery | **Prototype.** Verify drafts, queued dates, reconnect and browser restart/update, failure visibility, save-before-submit gating, retries and idempotent saves, submissions and office emails. |
| M5 — Employee authentication | **Open release blocker.** Verify individual identity and authorize every employee-scoped read/write. Protect proxy and script, validate inputs, and test unauthorized requests, actor isolation and session expiry before real data use. |
| M6 — Corrections and audit | **Partial audit foundation.** Implement submitted-day locking and role-based, traceable amendments with actor, reason, timestamps, original values and office review. |
| M7 — Integration testing | **Planned.** Check multiple employees/jobs, manual entries, offline retries, duplicate operations/emails, corrections, missing pay periods, revenue allocation, exact/rounded totals and email recipients against log, cells and summaries. |
| M8 — Mobile acceptance | **Prototype; device acceptance pending.** Check job/date selection, touch targets, validation, offline and submission feedback, installation, icons, manifest and service-worker updates. |
| M9 — Portfolio release | **Planned.** Requires M5 and verified workbook/mobile/offline behavior, synthetic screenshots, configuration and limitations, a dashboard link, and a full-history privacy review. |

Coordinate M1 workbook verification and Request ID mapping before Time Ticket M2/M3 integration. Dashboard M6 and Time Ticket offline/security work are independent once their shared contract is stable.

## After M11

- **Crews, vehicles and equipment.** Plan employee/crew/vehicle assignments, resource-specific availability, concurrent capacity, substitutions and reassignments. Compare resource calendars with a scheduling data model.
- **Travel and working time.** Evaluate routing and traffic, travel between jobs, departure/return locations, geographic grouping and loading/prep buffers. Model business hours, employee shifts, breaks, maximum hours, closures and holidays. Generate conflict alternatives from resource availability and assess Time Ticket integration.
- **Cryptographic modernization.** Review transport, signing, hashing, encryption and key establishment against applicable current guidance and provider support. [Cryptography follow-up](hardening-plan.md#cryptography-follow-up)
