# Testing the DWAP Dashboard

## Local checks

For the redesigned workspaces, run `node --test tests/workspace-states.test.js tests/demo-simulation.test.js tests/action-recovery.test.js`. This covers isolated data loading, explicit booking identity, queue rendering, collection totals, sample-only estimates, route controls and demo resets. Repeat browser checks for changed interactions before release.

From the repository root, use a Node version compatible with the locked Vite package (20.19+ on Node 20, or 22.12+). Install with `npm ci` when setting up or when dependencies change.

| Check | Command |
| --- | --- |
| Full Node regression | `npm test` |
| Compact full output | `node --test --test-reporter=dot "tests/*.test.js"` |
| Selected suites | `node --test tests/security.test.js`, `node --test tests/apps-script-security.test.js`, or `node --test tests/calendar-sync.test.js` |
| One scenario | `node --test --test-name-pattern='confirmation blocks conflicting' tests/calendar-sync.test.js` |
| Both builds plus regression and unstaged whitespace | `node scripts/acceptance-local.mjs` |
| Booking fixture production build | `npm --prefix test-fixtures/booking-site run build` after `npm ci --prefix test-fixtures/booking-site`. |
| Production bundle | `npm run build` |
| Frontend smoke | `npm run dev` and open the printed URL with `?demo=1` |
| Built demo smoke | `npm run preview` after building, then open the printed URL with `?demo=1` |
| Local API integration | `vercel dev` with isolated server settings from the [README](../README.md#server-configuration) |
| Diff whitespace | `git diff --check`, `git diff --cached --check`, `git diff --check origin/main...HEAD` |

The [manifest of scripts](../package.json) configures Node's built-in test runner and Vite. Vite's dev/preview servers serve the frontend. Use the Vercel runtime for API routes.

## Automated coverage and gaps

- [Gateway and client helpers](../tests/security.test.js) exercise authenticated reads, signed/expiring sessions, same-origin writes, validation, malformed/failed upstream replies, and browser parsing, links, dates and metrics. The handlers and helpers run against mocks.
- [Apps Script validation](../tests/apps-script-security.test.js) loads all dashboard scripts in a Node VM with service stubs. Covers HTTP entry points, token and input handling, normalization, typed Sheet cells, status, schedule and event IDs.
- [Calendar and Sheet scenarios](../tests/calendar-sync.test.js) mock Google dependencies for lifecycle, matching and duplicate events, retries, conflicts, rescheduling, rollback and DST edge cases. Tests check behavior and resulting state.
- [Square deposit scenarios](../tests/square-deposit.test.js) exercise Apps Script authorization, identity and provider validation, payment outcomes, serialization/normalization through in-memory Sheet stubs, evidence-cell-only saves, repeat refresh, failed/uncertain persistence and retry recovery. The gateway suite also checks the action's session/origin/field boundary. These are synthetic provider mocks, not real Sandbox results.
- [Billing scenarios](../tests/square-billing.test.js) cover intent/identifier persistence, provider idempotency at each creation step, frozen amounts, invoice/payment reconciliation and recovery, archived-job webhook processing, duplicate/out-of-order delivery and an integrated gateway → Apps Script → simulated Square → signed webhook → Sheet flow. [Webhook tests](../tests/square-webhook.test.js) cover raw-byte signatures, URL/merchant/body checks, safe forwarding and retryable failures. Expired-order recovery scenarios cover complete pagination, missing IDs, mismatched provider records, lost responses and recovery readback failures. Date scenarios cover Toronto/UTC/location calendar boundaries, a provider-rejected legacy schedule, correction readback failure, lost response using the revised invoice key, and refusal to revise ambiguous failures. All use synthetic stubs; external deployment/settings/credentials and actual Sandbox testing are operator-owned.
- Manual communication tests cover gateway session/origin/allowlist checks and Apps Script Request ID, duplicate/pending/sent/failed retry rules. Local tests do not prove provider delivery.
- Terminal workflow tests cover validated reasons, LOST/CANCELLED transitions, calendar release, staged Jobs-event cleanup, retries after Calendar/Sheet failure, blocked reactivation, reason correction and Square reconciliation after terminal status.
- The [reconciled baseline](m6.5/BASELINE.md) passed 172/172 and both builds. `action-recovery.test.js` checks durable readback and `pending-terminal-ui.test.js` checks terminal guards. The integrated local test covers a missing Request ID in either Sheet, successful load and refresh, blocked mutations, and recovery after restoring the ID. Earlier local demo browser smoke confirmed synthetic LOST/CANCELLED counts, Closed filter, read-only controls, history and financial review render. See the foundation checks below for the current runners and open CI gates. The [M6 acceptance ledger](m6-acceptance-ledger.md) records completed live acceptance and the limits of automated evidence.

## Manual and deployed checks

[M6.5 acceptance](m6.5/ACCEPTANCE.md) governs new checks. The operator performs all external setup, deployment and verification. The M6 ledger closeout supersedes all historical holds and unchecked runbook items. Use M6 procedures only where affected. Environment URLs and deployment IDs were redacted from the ledger. Earlier public revisions retain them. The owner should verify access and intended visibility under [.8](m6.5/SECURITY.md#public-repository-review) before sharing.

1. For UI changes, smoke-test the affected desktop and mobile views and keyboard flow. Use demo for synthetic, in-memory workflows and an isolated Vercel Preview for session, API and mutation behavior. Check loading, empty, error and expired-session states when touched. Verify demo makes no session or jobs API calls and resets to the original seed.
2. For Sheet, Calendar or lifecycle changes, configure the [isolated fixtures](../test-fixtures/README.md) and deploy a matching Vercel Preview and test Apps Script revision. Use the [M6 acceptance ledger](m6-acceptance-ledger.md) for release status. Compare both Sheet rows and both calendars. Preserve IDs privately and record any partial saved edits.
3. For M6 provider integration, use Square Sandbox and test-only message destinations/configuration. Exercise end-to-end deposit, balance, permitted sends, terminal states and reconciliation. Verify state after reload and at the provider. Include permission, malformed input, duplicate/replayed event and recovery checks as applicable.
4. For cross-system checks, trace a synthetic booking from the test website through its actual configured intake service to the Sheet, dashboard and lead/Jobs calendars. Verify Time Ticket Request ID and allocations against the synthetic workbook when that interface is in scope. A single prior intake-to-lead test covers the booking script path. It does not certify the test Supabase deployment or the full production website flow.

## Milestone completion

- Match each changed acceptance criterion to an automated or deployed check. Exercise denied and malformed input at every changed trust boundary, including token/session/origin and authorization where relevant, and validate applicable financial and retry invariants. Run the full local suite and build for milestone gates, plus configured checks.
- Record the tested revision, environment, command or scenario, who performed it, result and any required follow-up. Distinguish local mocks, user-reported isolated results, unverified cases and deployed production evidence. Reuse passing evidence where behavior and environment are unchanged.
- M4–M5 baseline acceptance and applicable carried-forward M6 recovery, DST and Calendar colour checks are recorded in the [M6 ledger](m6-acceptance-ledger.md). The suite does not reproduce Google lock scheduling, exhaustive load, or browser/device behavior. Those limits remain explicit in the release evidence.

## Foundation checks on hardening

Use Node from .nvmrc and npm 11.11.0. Run `npm ci` and `npm ci --prefix test-fixtures/booking-site`. The separate QA tools require `npm ci --prefix qa --ignore-scripts` and `qa/node_modules/.bin/playwright install --with-deps chromium firefox webkit`. The QA lock is committed. Install Gitleaks 8.24.3. Run `npm run scan:staged` before committing and `node scripts/acceptance-local.mjs` before review. The latter prints only gate results. Run an individual failing script privately. Use `npm run coverage` and `npm run coverage:ui` for separate V8 samples. Vite SSR and VM coverage attribution is incomplete.

The Foundation workflow runs on PRs, hardening/main pushes and Mondays. Require **required** only after verifying positive and deliberately failing jobs on an isolated branch. Browser jobs build and scan locally, then serve that output via Playwright interception. No server, credentials, trace or live website is needed.


## Identity, relay and gateway suites (M6.5.7–6.5.9)

`tests/identity.test.js` (sign-in, tokens, sessions, CSRF, limits, step-up, admin API, policy matrix) runs real SQL on in-memory Postgres (PGlite) with a mock issuer that signs real RS256 ID tokens; `tests/gateway-authz.test.js` covers gateway authorization, audit and ambiguous outcomes; `tests/relay.test.js` exercises the Script's assertion checks and lock clamp; `tests/browser-security.test.js` checks headers. Older gateway suites sign in through `tests/helpers/legacy-session.js`, which uses the same real code. Hooks and the error boundary run under `npm run test:hooks`. These establish local behavior only.
