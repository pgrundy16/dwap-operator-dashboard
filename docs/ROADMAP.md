# DWAP Dashboard roadmap

Deliver a portfolio-quality Operator Dashboard for reviewing intake, scheduling jobs, and managing billing and customer communications. Keep the booking website and Time Ticket independently deployable. Use synthetic data for portfolio and acceptance evidence. Production adoption and any visibility changes have their own release checks.

**Current sequence** M0–M5 baseline → M6 accepted and merged → M6.5 hardening (code merged, acceptance pending) → M7–M11 in order → Post-M11 phases A–D. The [handoff](HANDOFF.md) carries the current checkpoint.

## Dashboard milestones and gates

| Milestone | Status and acceptance gate |
| --- | --- |
| M0 — Repository and data protection | **Source baseline established.** Independent public repository, ignore rules, sanitized fixtures, and server-only configuration in place. M6 A28 passed by operator confirmation for credential and deployment retirement. [Public history and privacy verification](m6.5/SECURITY.md#public-repository-review) remains open under .8. |
| M1 — Shared architecture | **Test contract documented and partly verified.** Confirm tab/header mappings, Request ID and display Job ID, lifecycle, manual payment boundary, Toronto time and app ownership on schema changes. Production mappings and Time Ticket allocation remain open. [Data contract](data-contract.md) |
| M2 — Authenticated gateway | **Implemented and locally tested for one operator.** Same-origin gateway, signed session, server-held Apps Script token and independent validation. Individual identities, authorization and attribution, revocation and durable abuse controls are M6.5 gates. |
| M3 — Reliable job loading | **Implemented locally.** Demo/live separation, loading/empty/error/retry and expiry states, malformed-row handling, and Toronto formatting. [A05 and Batch 6](m6-acceptance-ledger.md) document operator-reported isolated intake → Sheet → dashboard and UI checks. Production remains unverified. |
| M4 — Operator booking management | **Accepted on isolated baseline; merged.** Validated edits, quotes/deposits/balance, notes and actual duration, contact links, lifecycle guards/dialogs, and persistence across refresh. Payment amounts and balance flags in this baseline are operator records. |
| M5 — Calendar synchronization | **Accepted on isolated baseline; merged.** Distinct lead and Jobs IDs, one reconciled event per Request ID, conflict alternatives, retry-safe lead transfer, confirmed rescheduling and DONE event update. Applicable fault recovery, DST and colour rollback checks were completed during M6 closeout. Broader concurrency/load coverage remains bounded by documented Google lock and provider limitations. [M6 ledger](m6-acceptance-ledger.md) |
| M6 — Complete operational workflow | **Complete and merged.** Square billing and reconciliation, manually approved customer communication, terminal outcomes and complete lifecycle acceptance are recorded in the [M6 acceptance ledger](m6-acceptance-ledger.md). The release preserves main's custom booking contact fields. |
| M6.5 — Architecture, security and reliability hardening | **Implementation merged to `codex/m6.5-hardening`; acceptance pending external evidence ([audit](AUDIT-M0-M6.5.md)).** Redesign authentication and the operator workspace (.0), preserving M6 behavior. Coordinate with React extraction (.6). Follow [package status](m6.5/PROGRESS.md) and [acceptance gates](m6.5/ACCEPTANCE.md). Remediate the security audit, standardize errors and validation, add multi-operator identity and type checks, improve observability and deployment automation, modularize Apps Script and React with targeted hooks, retire technical debt, and close baseline test gaps. [Hardening and audit plan](hardening-plan.md) |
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

Authoritative as of the [December 18, 2026 audit](AUDIT-M0-M6.5.md). None of this is implemented. M7 starts only after [M6.5 acceptance](m6.5/ACCEPTANCE.md#final-acceptance-checklist--pending). Rule for every milestone: the model recommends, deterministic code constrains, a signed-in operator approves, and only then does an existing service act. No model output authorizes an external action or overrides a financial constraint.

### M7 — AI-assisted quoting

- **Objective.** Produce a validated, explainable quote recommendation and bilingual draft messages for each new request, without taking any action.
- **Prerequisites.** M6.5 accepted. Business-owned quoting rules supplied by the operator. Provider and cost approved by the operator (decision card required; use the account's existing providers where possible).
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
- **Tasks.** Approval and recommendation ledger in the Jobs workbook, reusing the M6 bounded-ledger pattern. Gateway action with server-side role check and revision token. UI states for approved, rejected, superseded and stale. Audit entries through existing telemetry.
- **Dependencies.** M7. Revision tokens from M6.5.9 (currently open there).
- **Testing.** Role matrix, stale and double-submit races, partial-failure readback, referential traceability from recommendation to approval to resulting action.
- **Acceptance.** No action possible without a matching, current approval. Any resulting action can be traced to its approval and recommendation.
- **Done.** Documented approval contract and lifecycle, tests green, operator walkthrough on the isolated stack.

### M9 — Approved external action automation

- **Objective.** Let an approved recommendation trigger Square and communication actions that M6 currently requires the operator to perform by hand.
- **Prerequisites.** M8. Square and messaging provider test accounts. Operator approval for each provider.
- **Scope.** Reuse M6 Square invoice, webhook and reconciliation services. Add approved invoice and payment-request generation, approved email and Quo sending where an API exists, delivery evidence from the provider (distinct from operator-attested outcomes), action audit records, bounded retries, reconciliation and operator intervention. Also the billing follow-up: auditable resolution of cash or external remittances and refund exceptions, keeping pending, completed and failed refunds distinct. Includes durable webhook event receipts with expiry (open item W1).
- **Tasks.** Execution layer keyed by approval ID. Provider adapters behind interfaces already used by M6. Delivery status ingestion. Failed-action queue with retry, cancel and manual-resolve. Telemetry and alerts for stuck actions.
- **Testing.** Provider sandboxes and contract tests, duplicate-trigger and replay tests, crash-between-effect-and-record recovery, no real customers or money.
- **Acceptance.** One approval produces at most one external effect. Every effect has a provider reference and audit record. Failures are visible and recoverable without duplicate sends.
- **Done.** Sandbox end-to-end run recorded, runbook updated, operator accepts.

### M10 — End-to-end testing and final production hardening

- **Objective.** Prove the M7–M9 system under realistic and adversarial conditions on top of the M6.5 test and security infrastructure.
- **Scope and tasks.** AI evaluation regression in CI. Deployed synthetic run through intake, quote, approval, action, payment, calendar and closure. Cross-service failure injection, concurrency and recovery. AI-specific threats (prompt injection, data exfiltration, cost abuse). Financial and calendar integrity reconciliation. Production configuration acceptance. Performance, accessibility and responsive passes. Full regression across the application. Resolve deferred M6.5 items still open (list bounds G3, retention P1, Script data integrity D1).
- **Acceptance.** All gates green on the deployed stack, no open release blockers, limitations and recovery operations documented.
- **Done.** Signed final acceptance record, replacing duplicated checklists.

### M11 — Portfolio and production release

- **Objective.** Publish a portfolio-ready, privacy-reviewed repository and, if the operator chooses, a production release.
- **Scope and tasks.** Professional README. Architecture and sequence diagrams. Synthetic demo and screenshots. Environment and deployment instructions. Verified-versus-planned feature list. Known limitations. Final security and privacy review including a fresh full-history credential scan and a review of commit-author metadata (see audit finding). Operational and recovery documentation. Release version and changelog. Link to the Time Ticket project. Any production use or visibility change requires explicit operator approval.
- **Acceptance and done.** Reviewer can set up the demo from the README alone. No real data or credentials in files or history. Release tagged through the approval-gated workflow.

### Frontend "Coming soon" reconciliation

The only user-facing "Coming soon" source is `src/lib/demoNotes.js`, rendered by `src/components/DemoChip.jsx`. The sample flags on `FinancesPage.jsx`, `DispatchPage.jsx` and `RouteMap.jsx` show the same items as sample data. No disabled navigation, dead button or feature flag was found.

| Item (page) | Purpose | Status and foundation | Target |
| --- | --- | --- | --- |
| Crew availability and assignments (Week) | Know who can work when | Sample crew in day view only. Time Ticket holds employees separately | Post-M11 Phase A |
| Live drive times between jobs (Week) | Realistic scheduling | Estimates from sample coordinates | Post-M11 Phase B |
| Real addresses and live traffic (Dispatch) | Real routes | Sample coordinates | Post-M11 Phase B |
| Routing that respects customer time windows (Dispatch) | Route optimization | Preview only, changes nothing | Post-M11 Phase B |
| Sending a route to the crew (Dispatch) | Crew notification | Not built | Post-M11 Phase B, after M9 messaging |
| Square payouts and fees (Finances) | Cash reconciliation | Sample card. Square payment data exists from M6 | Post-M11 Phase C (payout data is separate from M9 invoices) |
| Revenue history beyond loaded jobs (Finances) | Reporting | Only current jobs are loaded | Post-M11 Phase C |
| Crew labour and fuel costs for margins (Finances) | Real margin | Demo rates | Post-M11 Phase C, needs Time Ticket data |
| Tax reports (Finances) | HST reporting | Sample HST card | Post-M11 Phase C |

Ambiguous, for operator review: whether the Dispatch and Week pages are committed product or a design experiment. They are treated as committed because they ship in the five-workspace redesign. None of these is required by M0–M6.5.

## After M11

Committed means recorded in an accepted requirement or the continuation memo. Optional means it needs product validation first.

- **Phase A, resources and availability (committed).** Multiple independent crews, vehicles and equipment. Employee-to-crew and crew-to-vehicle assignment. Resource-specific availability and capacity-based concurrent bookings. Resource-aware conflicts, reassignment and substitution. Decide between resource calendars and a dedicated scheduling model first. Operating hours, employee shifts, breaks, maximum hours and labour limits, holidays and closures, and availability-based alternatives. Evaluate integration with Time Ticket.
- **Phase B, travel and geography (committed).** Routing and travel-time APIs, travel between consecutive jobs, vehicle departure and return locations, loading and prep buffers, traffic-aware scheduling, geographic grouping, route optimization, sending routes to the crew. Depends on Phase A.
- **Phase C, finance and reporting (optional, from Coming soon).** Square payouts and fees, revenue history, labour and fuel costs, tax reports. Needs product validation and Time Ticket data.
- **Phase D, cryptographic modernization (committed).** Repository-wide inventory of encryption, signing, hashing, authentication and key establishment. Review against NIST and Canadian Centre for Cyber Security guidance current at that time, plus provider support. Assess post-quantum applicability and cryptographic agility. Prefer established libraries and protocols, never custom cryptography. Plan rotation, compatibility, migration and rollback with tests. Not blocked by other phases and may run any time after M6.5.
- **Deferred technical debt (committed).** Items listed as open in the [M6.5 tracker](m6.5/PROGRESS.md) that M10 does not absorb: Script TypeScript conversion, further Apps Script slices, provider-signed deposit-link origins, fixture intake abuse controls.
- **Time Ticket (separate repository).** Its own roadmap above, including its release-blocking authentication.
