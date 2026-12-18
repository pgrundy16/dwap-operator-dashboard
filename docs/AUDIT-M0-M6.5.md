# DWAP engineering audit · M0 through M6.5

**Hold M7 and the main merge.** Reviewed `codex/m6.5-hardening` at `fb4f76a` plus the local accessibility correction. Git ancestry confirms main `902b1ae`, M6 merge `1b47ab2` and PR #4. The separate audit draft `9dd233d` shares that base. Its roadmap is reconciled here. Its Linux results are historical evidence only. No push, deployment, real message, transaction or Time Ticket change.

Compared the original Part 9 dashboard roadmap, December 7 Development Continuation Memo recovered from saved files, subsequent implementation prompts, [decisions](DECISIONS.md), [M6 ledger](m6-acceptance-ledger.md), [hardening requirements](hardening-plan.md) and [acceptance tests](m6.5/ACCEPTANCE.md). The memo expands manual billing. Public visibility and Auth0 selection supersede the original private-repo and single-login assumptions. Operator acceptance below applies only to the revision and environment recorded.

## A. Requirement traceability and decisions

Use [canonical numbering](m6.5/PROGRESS.md). The prompt's .3 spans .3–.4, .4–.8 correspond to .5–.9, .9 and .10 share .10, .11 remains acceptance. Redesign is .0. Test names below refer to tests/*.test.js unless a path is given. **Local** means covered by the successful subset in B. **Prior** means earlier evidence only. **Partial** includes unimplemented work. No deployed acceptance of the new candidate was established.

| Owner and requirement | Implementation | Automated evidence | Deployed and manual status | Decision or gap |
| --- | --- | --- | --- | --- |
| M0 source, configuration and privacy | .gitignore, .gitleaks.toml, synthetic fixtures, server-only config | Build sentinel local, history scan incomplete | M6 A28 operator-reported | Source baseline only, §8 steps 0 and 6 |
| M1 cross-app contract | data-contract.md, JobRepository.gs, Time.gs, contracts/jobs.js, immutable Request ID vs display ID | contracts, calendar-sync local | Test workbook only | Partial production header and labour mapping |
| M2 gateway, expiration, protected reads and writes | api/session.js, jobs.js, server/identity, Auth.gs | gateway-authz and security local | M6 login superseded | Requalify under .7 |
| M3 intake, loading, empty, retry, expiry, malformed rows, demo isolation | App.jsx, useJobs, useSession, demoBackend | workspace-states, demo-simulation, qa/app-demo.spec.jsx local | A05 and Batch 6 reported | Baseline only, D01 |
| M4 edits, quote/deposit/balance, notes, duration, contact, guards, confirmations, refresh | JobDetail.jsx, useJobActions, JobLifecycle.gs | dashboard-parity, confirm-sheet, action-recovery local | Isolated baseline accepted at 2e21819 | Preserve M01 parity |
| M5 distinct event IDs, conflicts, alternatives, repeated confirmation, reschedule, DST, compensation | CalendarService.gs, BookingRepository.gs, Time.gs | calendar-sync and activity-conflicts local | Accepted with M6 recovery evidence | Google contention needs D02 |
| M6 §3.1 Square IDs, invoices, signed callbacks, partial/pending/failed/cancelled/refunded payments, recovery | square-webhook.js, SquareService.gs, Billing.gs, PaymentService.gs | square-deposit and square-webhook local, square-billing local | Sandbox baseline accepted | D03. Square establishes payment facts. Cash and refund exception disposition goes to M9 |
| M6 §3.2 bilingual quote through cancellation, preview, approval, duplicate protection, history, failure and retry | CommunicationService.gs, CommunicationPanel.jsx | qa/communication-panel.spec.jsx, demo-simulation local | M6 manual handoff accepted | M02. Copy to Quo or open email draft. Outcomes are attestations. Provider sending, delivery receipts and retry automation belong to M9 |
| M6 §3.3 lost vs cancelled, reason, actor, cleanup, financial review, correction, filters | JobLifecycle.gs, CalendarService.gs, App.jsx | pending-terminal-ui, dashboard-metrics, demo-simulation local | Isolated baseline accepted | Retain history and recheck identity on M01 |
| M6 §3.4 intake through DONE, LOST or CANCELLED, refresh, recovery and contention | Router.gs, JobRepository.gs, useJobActions | action-recovery, calendar-sync, demo-simulation local | M6 ledger accepted at 1b47ab2 | Changed boundaries still require D01–D03, M01 |
| .0 five-workspace redesign | App.jsx, Dock, DemoChip and page components | qa/app-demo.spec.jsx, dashboard-parity local | Device and assistive tech pending | Partial L13, M03 |
| .1 §4.9 ownership and debt | INVENTORY.md and module maps | Source review, no runtime gate for inventory | Document only | Inventory complete, dispositions pending |
| .2 §§4.6, 6.1 installs, quality, coverage and CI | foundation.yml, qa, scripts/suite.mjs | B, L01 | Negative protection test pending | Partial |
| .3 §4.4 strict types | tsconfig targets and contracts/domain.ts | L02 local | Local toolchain only | Partial legacy Script, JSX and tests |
| .4 §4.2 independent validation, time, money, injection | contracts/scalars.js, Validation.gs, JobRepository.gs | contracts, apps-script-security, square-deposit local | Workbook D01 pending | Partial D1, see D |
| .5 §4.7 backend ownership, locking, idempotency | 14 Script modules, Router, Auth, repositories and services | gas, backend-workload local | D02/D05 pending | Partial extraction and lookup work |
| .6 §4.8 state, selection, commands and drafts | src/lib/useSession, useJobs, useBookingDraft, useJobActions | hooks and UI local | M03 pending | Partial App orchestration and device parity |
| .7 §§4.3, 5.2 MFA, roles, removal, recovery, sessions and audit | server/identity, api/admin.js, Auth.gs | identity and gateway-authz local, identity-postgres skipped | A1–A12 pending | Implemented locally, provisioning and race verification outstanding |
| .8 §§5.1–5.6 security | D below, SECURITY.md and RUNBOOK.md | L07/L09/L10 partial | X, D04, M04 pending | Hold |
| .9 §§4.1, 6.4 deadlines, retries, reconciliation and error boundary | server/errors.js, appsScript.js, useJobActions | relay, action-recovery, qa/error-boundary.spec.jsx local | D05/M05 pending | Partial durable journal and revision checks |
| .10 §§4.5–4.6 alerts, correlation, health, approval and rollback | Telemetry.gs, server/opsSummary.js, api/health.js, scripts/release.mjs, release.yml | observability local, release-ops local | R/O evidence pending | Local tooling only |
| .11 §§6.1–6.5 final regression | ACCEPTANCE.md L01–L14 and D/M/X | B below | Mandatory evidence outstanding | **Not accepted** |

## B. Reproduction record

After dependency installation, reran the working tree including the demo fix on Node 25.8.1 and npm 11.11.0. CI uses Node 24.24.0. Results supersede the earlier missing-module failures. Suites overlap.

| Command | Fresh result |
| --- | --- |
| npm ci --offline --ignore-scripts --no-audit | All three locked installs passed separately in the clean clone at 3542c1c |
| npm run lint, format:check, check:build | Passed including both builds and marker checks |
| npm run typecheck | All four TypeScript targets passed |
| npm run check:gas | Generated Script and passed 2/2 |
| npm test | 315 passed, 0 failed, 2 skipped of 317. The no-skips runner exited 1. No disposable IDENTITY_TEST_DATABASE_URL for concurrent admin removal and invitation binding. Require both on Foundation PostgreSQL 16 |
| npm run coverage | 315 passed, same two skipped. 91.60% lines, 85.52% branches, 80.32% functions |
| npm run test:contracts | 184/184 passed without skips |
| npm run test:ui, test:hooks | 29/29 and 32/32 |
| npm run coverage:ui | 23/23. 63.38% lines, 73.87% branches, 50.36% functions |
| npm run audit:locks plus separate QA and fixture audits | All blocked by registry DNS. No current advisory verdict |
| npm run scan, scan:staged | gitleaks unavailable. Limited common key-pattern check over all refs (133 reachable commits) and staged additions returned zero matches. Cannot clear history or personal data |
| npm run test:e2e and explicit firefox/webkit runs | All three Playwright binaries absent. Installed Chrome aborted during launch. No fresh axe, viewport, screenshot or real keyboard result |
| node scripts/release.mjs dry-run 0.2.0-rc.1, gas-plan, manifest, verify | Clean clone of fb4f76a passed, 16 Script files. Unversioned npm run release:dry-run in dirty workspace correctly refused. No real release |
| GitHub workflow lookup for fb4f76a | No runs returned. Foundation 50196506112 recorded for 486d2b9 cannot establish current CI |

The earlier 9dd233d review reports 315 passes plus two separate PostgreSQL passes, 184 contracts, Chromium and clean scans. The real-database tests require a disposable database for concurrent administrator removal and invitation races. Mock Sheets and Calendar calls exercise recovery and 100/1,000-row workloads without measuring provider quotas or lock contention. The demo exercises quotation through completion, payment reconciliation, terminal correction and message outcomes in memory. Browser smoke covers a subset of screens. None proves an integrated deployed lifecycle.

## C. Corrections

The new rendered test failed on “Demodata” because adjacent responsive text nodes joined in the accessible name. Explicit names now preserve “Demo data” and “Partly demo”. The regression navigates five workspaces, checks nine disclosures, Escape focus and zero fetches. Corrected stale PR and provider decisions, broken Script references, roadmap dependencies and the candidate checklist. No financial or lifecycle logic changed.

## D. Security acceptance withheld

- **§5.1** Build isolation and synthetic demo checks passed. Review rotation, retirement and separation under §8. Across local refs, 79 commits have a personal-mail domain and nine contain collaboration trailers. Metadata requires review, not evidence of credential compromise. No history rewritten.
- **§5.2** OIDC limits ID tokens to RS256. Opaque sessions, database authorization, same-origin checks, cookie controls and durable counters replace the shared password. No passphrase entry found in runtime paths. The gateway uses Node HMAC-SHA256 for a 30-second actor, role, scope, action, Request ID and command-bound assertion. Verify deployment, replay controls, revocation and recovery before acceptance.
- **§§5.3–5.4** Review scope includes jobs, auth, admin, report, health, webhook, Script and intake boundaries. See [security register](m6.5/SECURITY.md) for access, URL redirects, XSS, injection, CSP, transport, storage and limits. Gateway masking does not close raw Script exceptions (G2). List bounds (G3), durable webhook receipts (W1), fixture exposure and deposit-host policy remain open. JobRepository already rejects duplicate Request IDs on writes and protects formulas and unowned cells. D1 still requires control-data and schema verification. Do not assume all historical findings persist unchanged.
- **§§5.5–5.6** L1–L6, provider selection and public visibility have recorded operator decisions. Privacy applicability, retention/deletion, backups, access, account scopes, incident and restore evidence remain open. No compliance or infrastructure assurance. Threat model and incident procedures are in SECURITY and RUNBOOK. Full cryptographic inventory belongs to Phase D.

## E–G. Roadmap and advertised scope

[Implementation plan](ROADMAP.md#m7m11-implementation-plan) covers memo §7. [Nine disclosures](ROADMAP.md#frontend-coming-soon-reconciliation) and [future phases](ROADMAP.md#after-m11) cover §§8–9 and remaining product decisions.

## H. Remaining operator work

Use [OPERATOR-ACTIONS §8](m6.5/OPERATOR-ACTIONS.md#8-final-consolidated-acceptance-checklist) once, in dependency order. Its linked procedures define expected results. Preserve redacted evidence against the exact candidate.

## I. Engineering verdict

1. **Fully implemented? No.** M6 has an accepted baseline. Multiple M6.5 packages remain partial.
2. **Fully tested and accepted? No.** New candidate verification is incomplete.
3. **Release blockers? Yes.** Required gates lack evidence. No newly confirmed critical exploit or provider failure. Residual security and reliability risks require disposition.
4. **Architecture ready?** The gateway, contracts and approval boundaries support recommendation-only work after acceptance.
5. **M7–M11 planned? Yes.** Business rules, provider selection and budgets remain M7 inputs.
6. **Coming soon accounted for? Yes, nine of nine.**
7. **Previous additions preserved?** All identified roadmap, memo and repository items are mapped. Optional ideas still need product validation.
8. **Merge ready? No.** Authorization alone cannot close failed or missing verification.
9. **Before M7** complete §8 on a clean revision, resolve blockers, sign acceptance and obtain separate merge approval.
