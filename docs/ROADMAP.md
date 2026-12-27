# DWAP Dashboard roadmap

Deliver a portfolio-quality Operator Dashboard for reviewing intake, scheduling jobs, and managing billing and customer communications. Keep the booking website and Time Ticket independently deployable. Use synthetic data for portfolio and acceptance evidence. Production adoption and any visibility changes have their own release checks.

**Current sequence** M0–M5 baseline → M6 accepted and merged → M6.5 hardening (code merged, acceptance pending) → M7–M11 in order → Post-M11 phases A–D. The [handoff](HANDOFF.md) carries the current checkpoint.

## Dashboard milestones and gates

| Milestone | Status and acceptance gate |
| --- | --- |
| M0 — Repository and data protection | **Source baseline established.** Independent public repository, ignore rules, sanitized fixtures, and server-only configuration in place. M6 A28 passed by operator confirmation for credential and deployment retirement. [Public history and privacy verification](m6.5/SECURITY.md#public-repository-review) remains open under .8. |
| M1 — Shared architecture | **Test contract documented and partly verified.** Confirm tab/header mappings, Request ID and display Job ID, lifecycle, manual payment boundary, Toronto time and app ownership on schema changes. Production mappings and Time Ticket allocation remain open. [Data contract](data-contract.md) |
| M2 — Authenticated gateway | **Individual identity implemented locally, isolated acceptance pending.** Same-origin gateway, opaque revocable session, server-held Apps Script token and independent validation. Individual identities, authorization and attribution, revocation and durable abuse controls are M6.5 gates. |
| M3 — Reliable job loading | **Implemented locally.** Demo/live separation, loading/empty/error/retry and expiry states, malformed-row handling, and Toronto formatting. [A05 and Batch 6](m6-acceptance-ledger.md) document operator-reported isolated intake → Sheet → dashboard and UI checks. Production remains unverified. |
| M4 — Operator booking management | **Accepted on isolated baseline; merged.** Validated edits, quotes/deposits/balance, notes and actual duration, contact links, lifecycle guards/dialogs, and persistence across refresh. Payment amounts and balance flags in this baseline are operator records. |
| M5 — Calendar synchronization | **Accepted on isolated baseline; merged.** Distinct lead and Jobs IDs, one reconciled event per Request ID, conflict alternatives, retry-safe lead transfer, confirmed rescheduling and DONE event update. Applicable fault recovery, DST and colour rollback checks were completed during M6 closeout. Broader concurrency/load coverage remains bounded by documented Google lock and provider limitations. [M6 ledger](m6-acceptance-ledger.md) |
| M6 — Complete operational workflow | **Complete and merged.** Square billing and reconciliation, manually approved customer communication, terminal outcomes and complete lifecycle acceptance are recorded in the [M6 acceptance ledger](m6-acceptance-ledger.md). The release preserves main's custom booking contact fields. |
| M6.5 — Architecture, security and reliability hardening | **Partial implementation on `codex/m6.5-hardening`, scope decisions and verification outstanding ([audit](AUDIT-M0-M6.5.md)).** Redesign authentication and the operator workspace (.0), preserving M6 behavior. Coordinate with React extraction (.6). Follow [package status](m6.5/PROGRESS.md) and [acceptance gates](m6.5/ACCEPTANCE.md). Remediate the security audit, standardize errors and validation, add multi-operator identity and type checks, improve observability and deployment automation, modularize Apps Script and React with targeted hooks, retire technical debt, and close baseline test gaps. [Hardening and audit plan](hardening-plan.md) |
| M7 — AI-assisted quoting | **Planned.** See [plan](#m7m11-implementation-plan). |
| M8 — Human approval | **Planned.** See [plan](#m7m11-implementation-plan). |
| M9 — Approved external action automation | **Planned.** See [plan](#m7m11-implementation-plan). |
| M10 — End-to-end tests and production hardening | **Planned.** See [plan](#m7m11-implementation-plan). |
| M11 — Portfolio and production release | **Planned.** See [plan](#m7m11-implementation-plan). |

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

## M7–M11 implementation plan

Authoritative as of the [engineering audit](AUDIT-M0-M6.5.md). The milestones below are planned. Existing M6 services remain in place. M7 starts only after [M6.5 acceptance](m6.5/ACCEPTANCE.md#final-acceptance-checklist--pending). Rule for every milestone: the model recommends, deterministic code constrains, a signed-in operator approves, and only then does an existing service act. No model output authorizes an external action or overrides a financial constraint.

### M7 — AI-assisted quoting

- **Objective.** Produce a validated, explainable quote recommendation and bilingual draft messages for each new request, without taking any action.
- **Prerequisites.** M6.5 accepted. Business-owned quoting rules supplied by the operator. Model and provider compared on bilingual evaluation quality, privacy, latency and cost. Selection and budget approved by the operator (decision card required; use the account's existing providers where possible).
- **Scope.** Versioned quoting rules file (rates, minimums, crew sizes, surcharges, service classes, tax). Deterministic pricing module in shared contracts that clamps every recommendation (floor, ceiling, deposit rule, CAD rounding). Server-side model call from the gateway only, with timeout, bounded retry on transient errors, and per-actor and global spend limits. Schema-validated structured output: service classification, missing-information list, crew and duration, price with rationale, risk flags, English and French drafts.
- **Tasks.** (1) Rules capture and versioning. (2) Pricing module and property tests. (3) Provider adapter and prompt with customer text treated as untrusted data. (4) Output validator, malformed/out-of-policy rejection and visible failure state. (5) Evaluation set of synthetic bookings, including adversarial and French cases, with pass thresholds. (6) Minimal UI to display recommendations read-only. (7) Privacy review: field minimization, no retention at the provider where configurable, redaction in telemetry.
- **Dependencies.** M6 pricing and templates, M6.5 identity, errors and telemetry. Provides recommendation records to M8.
- **Testing.** Unit and property tests for pricing clamps. Evaluation harness run against a recorded provider fixture in CI and against the live provider manually. Prompt-injection suite. Timeout, 5xx, malformed JSON and refusal cases. Confirm no code path writes quote, deposit, status, calendar or messages from model output.
- **Acceptance.** Every evaluation case meets its threshold. No out-of-policy value reaches the UI as valid. A failed model call leaves the manual quote flow fully usable. Recorded cost per recommendation is within the operator's budget.
- **Done.** Rules versioned, evaluation report committed, limitations documented, operator signs off the evaluation results.

### M8 — Human approval

- **Objective.** Make every AI-derived value an explicit, attributable, editable operator decision.
- **Prerequisites.** M7 recommendation records. Existing M6 communication approval and M6.5 actor attribution.
- **Scope.** Recommendation review screen with rationale and message previews. Edit before approve. Approve, reject with reason, request revision. Approval records bound to Request ID, recommendation version, rules version, actor, role and time. Stale-approval protection (recommendation or job revision changed since display). Duplicate-approval prevention by stable key.
- **Tasks.** Persist approvals and recommendations with explicit retention and audit guarantees. Evaluate the existing Jobs ledger against those guarantees. Gateway action with server-side role check and revision token. UI states for approved, rejected, superseded and stale. Audit entries through existing telemetry.
- **Dependencies.** M7. Implement revision checks before enabling approval if still open at .9.
- **Testing.** Role matrix, stale and double-submit races, partial-failure readback, referential traceability from recommendation to approval to resulting action.
- **Acceptance.** No action possible without a matching, current approval. Any resulting action can be traced to its approval and recommendation.
- **Done.** Documented approval contract and lifecycle, tests green, operator walkthrough on the isolated stack.

### M9 — Approved external action automation

- **Objective.** Let an approved recommendation trigger Square and communication actions that M6 currently requires the operator to perform by hand.
- **Prerequisites.** M8. Square and messaging provider test accounts. Operator approval for each provider.
- **Scope.** Reuse M6 Square invoice, webhook and reconciliation services. Add approved invoice and payment-request generation, approved email and Quo sending where an API exists, delivery evidence from the provider (distinct from operator-attested outcomes), action audit records, bounded retries, reconciliation and operator intervention. Also the billing follow-up: auditable resolution of cash or external remittances and refund exceptions, keeping pending, completed and failed refunds distinct. Includes durable webhook event receipts with expiry (open item W1).
- **Tasks.** Recheck actor scope and current approval immediately before execution. Key each effect by approval ID and action type. Validate signed callbacks and reject replays. Provider adapters behind interfaces already used by M6. Delivery status ingestion. Failed-action queue with retry, cancel and manual-resolve. Telemetry and alerts for stuck actions.
- **Testing.** Provider sandboxes and contract tests, duplicate-trigger and replay tests, crash-between-effect-and-record recovery, no real customers or money.
- **Acceptance.** Each approved action produces at most one external effect. Every effect has a provider reference and audit record. Failures are visible and recoverable without duplicate sends.
- **Done.** Sandbox end-to-end run recorded, runbook updated, operator accepts.

### M10 — End-to-end testing and final production hardening

- **Objective.** After M9 sandbox acceptance, prove the M7–M9 system under realistic and adversarial conditions on top of the M6.5 test and security infrastructure.
- **Scope and tasks.** AI evaluation regression in CI. Deployed synthetic run through intake, quote, approval, action, payment, calendar and closure. Cross-service failure injection, concurrency and recovery. AI-specific threats (prompt injection, data exfiltration, cost abuse). Financial and calendar integrity reconciliation. Production configuration acceptance. Performance, accessibility and responsive passes. Full regression across the application. Retest list bounds G3, retention P1 and Script data integrity D1. Only explicitly approved residual work can carry forward.
- **Acceptance.** All gates green on the deployed stack, no open release blockers, limitations and recovery operations documented.
- **Done.** Signed final acceptance record, replacing duplicated checklists.

### M11 — Portfolio and production release

- **Objective.** After M10 sign-off, publish a portfolio-ready, privacy-reviewed repository and, if the operator chooses, a production release.
- **Scope and tasks.** Professional README. Architecture and sequence diagrams. Synthetic demo and screenshots. Environment and deployment instructions. Verified-versus-planned feature list. Known limitations. Final security and privacy review including a fresh full-history credential scan and a review of commit-author metadata (see audit finding). Operational and recovery documentation. Release version and changelog. Link to the Time Ticket project. Any production use or visibility change requires explicit operator approval.
- **Acceptance and done.** Rehearse clean setup, demo isolation, manifest verification and rollback. Reviewer can set up the demo from the README alone. No real data or credentials in files or history. Release tagged through the approval-gated workflow.

### Frontend "Coming soon" reconciliation

The header disclosure (`DemoChip.jsx`, `src/lib/demoNotes.js`) lists all nine items in demo mode. Week and Dispatch disclose estimates in live mode too. Finances hides sample cards in live mode. Operations and Pipeline have no upcoming entries. All five dock destinations work in the rendered DOM. Disabled save, lifecycle, billing and refresh controls protect state or permissions. The intake fixture’s placeholder place IDs are synthetic test inputs.

| Upcoming item and workspace | Current foundation | Phase and dependencies | What proves it works |
| --- | --- | --- | --- |
| Crew availability and assignments · Week | Sample day-view crew and Finances capacity | A · roster, shifts and resource model | Assign and substitute a qualified crew, reflect load and reject overlaps. |
| Live drive times between jobs · Week | Estimated travel blocks | B · A and routing API | Recompute gaps after rescheduling and label unavailable estimates. |
| Real addresses and live traffic · Dispatch | Preview map and sample coordinates | B · approved geocoding and traffic provider | Verify authorized stops, traffic changes and degraded routing without changing bookings. |
| Routing that respects customer time windows · Dispatch | Local stop ordering | B · travel estimates and recorded windows | Keep feasible arrivals in bounds and flag infeasible stops. |
| Sending a route to the crew · Dispatch | Preview only | B · assignment, M9 messaging and approval | Deliver the approved version once to the assigned crew and reconcile failures. |
| Square payouts and fees · Finances | Sample payout, M6 payment IDs | C · authorized payout feed | Match settlement totals and fees to provider records and flag discrepancies. |
| Revenue history beyond the loaded jobs · Finances | Current records and demo bars | C · historical access and retention | Totals survive pagination and reconcile refunds across date boundaries. |
| Crew labour and fuel costs for real margins · Finances | Demo rates | C · approved time and fuel sources | Reproduce job margins and show missing costs as unknown. |
| Tax reports · Finances | Sample HST reserve | C · approved jurisdiction and tax rules | Reconcile a known period including refunds and rounding. Sample HST is no tax rule. |

## After M11

- **A · Capacity first (committed planning).** Compare resource calendars with a dedicated scheduling model. Map employees to independent crews and crews to vehicles and equipment. Support concurrent jobs only with sufficient capacity. Check reassignment, substitution, conflicts and alternatives against configurable hours, shifts, individual availability, breaks, absences, holidays, closures, maximum hours and applicable labour rules. Evaluate a read-only Time Ticket integration separately.
- **B · Travel after A (committed planning).** Evaluate routing APIs, depot departure and return, traffic between consecutive jobs, preparation, loading and unloading buffers, geographic grouping and optimization. Validate customer windows and sending routes as product extensions before committing to delivery.
- **C · Reporting (optional).** Validate demand and source access for each Finances row independently. Prioritize provider reconciliation before derived margins or tax reporting.
- **D · Cryptography (independent review).** Inventory encryption, signing, hashing, authentication, key establishment, dependencies and provider support. Compare against then-current NIST and Canadian Centre for Cyber Security guidance. Assess post-quantum applicability and agility. Retain appropriate mechanisms. Use established protocols and libraries only. Document and test key rotation, compatibility, staged migration and rollback.
- **E · Second factor (planned).** Switched off in December 2026 to keep Auth0 free. Compare passkeys built into the app, which cover both factors in one step at no vendor cost, with a provider plan that includes MFA. The provider route already works with `OIDC_REQUIRE_MFA=true`. Include lost-device recovery.
- **F · Jobs data in SQL (planned, no change now).** Move bookings and jobs from Google Sheets to Postgres for transactions, enforced unique Request IDs, indexed lookups, paging and history. Job rules, Calendar and Square calls live in Apps Script today, so the practical route is to move those commands into the server API and retire the Script. Booking intake and Time Ticket both use the workbook, so agree their replacement first. Stages: schema and importer, read-only comparison against the Sheet, one-way copy back to the Sheet, switch writes, then retire Sheet writes. Never let both stores accept edits. Schedule independent backups, since free database plans keep little history. Decide before M8 whether to bring this forward, because M8 approvals and M9 action records need the same guarantees.
- **G · Run on any host (planned).** Document a supported setup outside Vercel: an adapter for the `api/` handlers, the security headers in `vercel.json`, a configurable trusted client-address header (without it, all visitors share one rate limit), and the build version and environment name. Keep booking intake independent of Supabase.
- **H · Further AI automation (planned).** M7–M9 deliver AI quoting, approval and approved actions. Choose later automations from operator experience with those, under the same approval rule.
- **Residual engineering work.** Before M7 resolve or explicitly disposition each open [package](m6.5/PROGRESS.md). Proposed destinations only if approved: revision checks before M8, durable action journal and webhook receipts before M9 execution, list and privacy controls before production, further Script typing, module extraction, point lookup and React separation as maintenance. Resolve deposit-link host policy and fixture abuse controls before exposing affected flows. No security blocker rolls forward by default.
