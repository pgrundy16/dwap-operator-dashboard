# Independent audit of M0–M6.5 and roadmap reconciliation

**December 18, 2026** · Revision audited: `codex/m6.5-hardening` @ `fb4f76a` (PRs #1–#4 merged). Nothing is merged to `main` and nothing is deployed. This is the single consolidated audit record. It replaces nothing in [M6.5 acceptance](m6.5/ACCEPTANCE.md) or the [M6 ledger](m6-acceptance-ledger.md). It points to them for per-requirement detail.

**Limits of this audit.** The December 7 continuation memo is not in the repository (only a chat link in [hardening-plan](hardening-plan.md)) and was not supplied. Memo sections 3.1–3.4, 5.1–5.6, 6.1–6.5 and 7–9 were therefore checked through their repository transcriptions ([hardening-plan](hardening-plan.md), [PROGRESS](m6.5/PROGRESS.md), [ACCEPTANCE](m6.5/ACCEPTANCE.md)) and not against the original text. No external system (Google, Square, Vercel, Auth0, GitHub settings) was reachable. The audit re-ran all automated gates and reviewed documented status against source structure. It did not re-derive a line-by-line requirement-to-test matrix. The existing [acceptance matrix](m6.5/ACCEPTANCE.md) and [M6 ledger](m6-acceptance-ledger.md) are that traceability record. Rows below cite them.

## A. Milestone completion matrix

Status words: **V-local** implemented and verified by automated tests here. **V-isolated** accepted on the operator's isolated stack (operator-reported, M6 ledger). **Partial**. **Pending-external** needs evidence only the operator can produce.

| Milestone | Implementation | Automated | Deployed / manual | Open items | Decision |
| --- | --- | --- | --- | --- | --- |
| M0 repository and data protection | V-local. `.gitignore`, `.gitleaks.toml`, sanitized `test-fixtures/` | gitleaks clean over all refs (115 commits) | A28 credential/deployment retirement reported by operator | Public-history and commit-author review (finding R-1), rotation evidence in OPERATOR-ACTIONS §8 | Accepted for source. Pending-external for rotation |
| M1 shared architecture | V-local. `contracts/`, [data-contract](data-contract.md) | contracts 184/184 | Production header mapping and Time Ticket allocation unverified | Production mappings | Accepted as test contract. Production unverified |
| M2 authenticated gateway | V-local, now with individual identity (see .7). `api/`, `server/auth.js` | 317 Node tests | None deployed | Auth0 tenant, DB, sign-in not exercised | Pending-external |
| M3 job loading | V-local | UI 29, hooks 31, Chromium e2e 4 widths + axe | Isolated intake→Sheet→dashboard reported (A05, Batch 6) | Production | Accepted on isolated baseline |
| M4 booking management | V-local | contracts and UI suites | Accepted on isolated baseline, merged `2e21819` | None | Accepted |
| M5 calendar sync | V-local (`CalendarService.gs`, `calendar-sync` tests) | included in 184 contracts | Accepted on isolated baseline. DST, fault recovery done in M6 closeout | Google lock concurrency cannot be proven by two-tab test (documented) | Accepted, with documented limit |
| M6 operational workflow | V-local (`SquareService.gs`, `PaymentService.gs`, `CommunicationService.gs`, `JobLifecycle.gs`, `square-*` tests) | included | Accepted on isolated baseline, merged `1b47ab2`. Communication outcomes are operator-attested. Automatic sending is deferred to M9 by [accepted decision](DECISIONS.md) | Refund/cash-remittance resolution workflow is deferred to M9 | Accepted |
| M6.5.0 redesign | V-local, five workspaces | UI, hooks, Chromium+axe at 1440/768/375/320 | Operator review M02–M03 pending | Device and assistive-technology acceptance | Not accepted (manual) |
| M6.5.1 inventory | Complete ([INVENTORY](m6.5/INVENTORY.md)) | n/a | n/a | None | Accepted |
| M6.5.2 test infra and CI | Mostly. Lint, format, types, vitest, Playwright, gitleaks, audit, CI workflows | All green here. CI green on `486d2b9` per final review | Branch protection not configured | Coverage-threshold decision, browser lifecycle journeys | Partial |
| M6.5.3 types | Partial. Strict TS on portable code, browser slices, gateway, generated GAS | `npm run typecheck` passes | n/a | Legacy Script, TSX, remaining tests | Partial |
| M6.5.4 validation | Partial. Shared terminal ledger and per-action checks | in suites | none | D1 Script data integrity, durable receipts, workbook acceptance | Partial |
| M6.5.5 backend modularity | Partial. Code.gs/Billing.gs mechanically split into 14 files | GAS parity test, both load orders | No Script deployment | Behavior-changing slices, error codes, point lookup | Partial |
| M6.5.6 React hooks | Partial. Session, jobs, selection, draft, command hooks | hooks 31, UI 29 | Device/AT acceptance open | F1 root split, F6 | Partial |
| M6.5.7 identity | V-local. Auth0 OIDC, private Postgres, signed 30 s assertion, revocation, roles | identity suite incl. real Postgres race tests (2/2, run here against Postgres 16) | A1–A12 external evidence pending. Old passphrase path is gone from `api/`, `server/`, `src/`, `apps-script/` (grep, no matches) | Operator provisioning | Pending-external |
| M6.5.8 security | Partial. A1–A3, B1, G2 (gateway), S1 fixed locally | security, browser-security, relay tests | CSP/HSTS on real CDN, account reviews pending | D1, G3 list bounds, W1 durable receipts, P1 retention decision, I1 intake fixture, X1 | Partial. No known release-blocking code defect |
| M6.5.9 reliability | Partial. Error catalogue, one-dispatch writes, deadlines, error boundary | gateway-authz, relay | none | Journal and revision tokens | Partial |
| M6.5.10 observability and release | V-local. Telemetry, health, ops summary, release workflow with approval gate | 19 dedicated tests | No monitoring, alerts, protection, rollback rehearsal | OPERATOR-ACTIONS §7 R/O items | Pending-external |
| M6.5.11 acceptance | Final review done, F1–F6 fixed (PR #4) | all gates green on `fb4f76a` | X/D/M rows pending | [OPERATOR-ACTIONS §8](m6.5/OPERATOR-ACTIONS.md#8-final-consolidated-acceptance-checklist) | **Not accepted** |

**Numbering reconciliation.** The audit prompt uses a different subsection numbering from the repo. Canonical numbers are in [PROGRESS](m6.5/PROGRESS.md). Mapping: prompt .4 backend = canonical .5; prompt .5 frontend = .6 (redesign is .0); prompt .6 identity = .7; prompt .7 security = .8; prompt .8 reliability = .9; prompt .9 observability and .10 deployment = canonical .10; prompt .11 = .11. The prompt's .3 covers canonical .3 and .4.

## B. Verification results (this audit, Node 24.11.1, Linux, `fb4f76a`)

| Command | Result |
| --- | --- |
| `npm ci` (root, qa, booking fixture) | Lockfiles consistent, 0 vulnerabilities |
| `npm run lint` | Clean |
| `npm run format:check` | Clean |
| `npm run typecheck` (browser, server, GAS) | Pass |
| `npm test` | 317 tests, 315 pass, 0 fail, 2 skipped. The two skipped need a disposable Postgres |
| `identity-postgres.test.js` with Postgres 16 | 2/2 pass. Skips are therefore not hiding failures |
| `npm run test:contracts` | 184/184 |
| `npm run test:ui` | 29/29 |
| `npm run test:hooks` | 31/31 |
| `npm run check:build` | Build and secret-marker scan pass |
| `npm run audit:locks` | 0 advisories in three lockfiles |
| gitleaks over all refs | 115 commits, no leaks |
| `node qa/browser.js chromium` | Pass at 1440, 768, 375, 320 with axe. Firefox and WebKit cannot be installed in this sandbox. They run in CI only |

Not run: live Google, Square sandbox, Auth0, Vercel deployment, real alert delivery, branch protection, CI re-run on `fb4f76a` (the final review recorded CI green on `486d2b9`. Confirm the run for `fb4f76a`). Test quality was sampled, not exhaustively reviewed: skips are explained, tests use real PGlite or Postgres for identity, and the final review's F1 showed one vacuous assertion that was replaced.

## C. Remediation summary

No code defect was found in this audit that is release-blocking, so no source change was made. Documentation defects fixed: HANDOFF described PR #4 as open and ROADMAP described M6.5 as in progress and M7–M11 in a single line each. Roadmap, handoff and AGENTS were updated. Previously known open code items (D1, G3, W1, P1, revision tokens, Script typing) are recorded in the tracker and were deliberately left open rather than starting another hardening cycle. They are scheduled in M9/M10 or the Post-M11 debt list.

## D. Security acceptance

- **Verified locally.** No secrets in any ref. CSP, HSTS and header tests. Postgres-backed rate limits. Admin-count race proven on real Postgres. Obsolete shared passphrase absent. Dependencies pinned, audit 0.
- **Requires external verification.** Credential rotation and endpoint retirement evidence, deployed header and cookie behavior, Auth0/Postgres/Google/Vercel/Square permissions, branch protection, monitoring. All in OPERATOR-ACTIONS §8.
- **Accepted by the operator.** Limitations L1–L6, public repository, Auth0 plus isolated Postgres, second Vercel project as intentional intake fixture.
- **Cryptographic review.** Considered for authentication (RS256 ID tokens, hashed opaque sessions, signed assertions via `jose`, no custom primitives). The repository-wide inventory and post-quantum review is scheduled as Post-M11 Phase D.
- **New finding R-1 (privacy, not a code vulnerability).** 76 commits in the public repository carry a personal Gmail address as author, and 9 pushed commits have `Co-Authored-By`/`Claude-Session` trailers that the project rule forbids. Rewriting public history is not done without explicit operator approval. Decision for the operator: accept, or approve a history rewrite (this invalidates PR refs), and set `git config user.email` to the no-reply address going forward.
- **Not independently re-audited here.** Full line-by-line review of memo sections 5.1–5.6 against the original memo (not supplied).

## E. M7–M11

See [ROADMAP](ROADMAP.md#m7m11-implementation-plan). It keeps every outcome from the original rows and the memo section 7 list as transcribed.

## F–G. Coming soon and Post-M11

See the [reconciliation table](ROADMAP.md#frontend-coming-soon-reconciliation) and [After M11](ROADMAP.md#after-m11). All nine "Coming soon" items in `src/lib/demoNotes.js` are mapped. A static search found no disabled navigation, dead control or feature flag. No placeholder advertises finished functionality.

## H. Remaining operator actions

Single list: [OPERATOR-ACTIONS §8](m6.5/OPERATOR-ACTIONS.md#8-final-consolidated-acceptance-checklist). Additions from this audit: (1) supply the December 7 memo so the traceability check against its original text can be completed; (2) decide R-1; (3) confirm CI is green on `fb4f76a`; (4) review whether Dispatch and Week are committed features.

## I. Verdict

1. M0–M6.5 fully implemented? **No.** M0–M6 yes. M6.5.2–.6, .8, .9 are Partial by their own tracker.
2. Fully tested and accepted? **No.** Automated gates pass. M6.5 is not accepted: external, deployed and manual gates are open.
3. Release-blocking issues? None found in code. Release is blocked by unsatisfied external acceptance and open decision R-1.
4. Architecture ready for M7? Yes technically, but M7 start waits for M6.5 acceptance.
5. M7–M11 planned? Yes, with the caveat that the memo text was not available.
6. Every Coming Soon item represented? Yes (9 of 9).
7. Previous future requirements preserved? Yes as far as repository text shows. Memo sections 8–9 verified only through transcription.
8. Ready to merge? PR into `codex/m6.5-hardening`: yes. `codex/m6.5-hardening` into `main`: not until §8 is signed.
9. Actions before M7: operator checklist §8, R-1 decision, memo supplied for a final cross-check, M6.5 sign-off.
