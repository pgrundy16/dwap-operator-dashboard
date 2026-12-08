# Testing the DWAP Dashboard

## Local checks

From the repository root, use a Node version compatible with the locked Vite package (20.19+ on Node 20, or 22.12+). Install with `npm ci` when setting up or when dependencies change.

| Check | Command |
| --- | --- |
| All automated checks | `npm test` |
| Compact full output | `npm test -- --test-reporter=dot` |
| Selected suites | `node --test tests/security.test.js`, `node --test tests/apps-script-security.test.js`, or `node --test tests/calendar-sync.test.js` |
| One scenario | `node --test --test-name-pattern='confirmation blocks conflicting' tests/calendar-sync.test.js` |
| Production bundle | `npm run build` |
| Frontend smoke | `npm run dev` and open the printed URL with `?demo=1` |
| Built demo smoke | `npm run preview` after building, then open the printed URL with `?demo=1` |
| Local API integration | `vercel dev` with isolated server settings from the [README](../README.md#server-configuration) |
| Diff whitespace | `git diff --check` |

The [manifest of scripts](../package.json) configures Node's built-in test runner and Vite. Vite's dev/preview servers serve the frontend. Use the Vercel runtime for API routes.

## Automated coverage and gaps

- [Gateway and client helpers](../tests/security.test.js) exercise authenticated reads, signed/expiring sessions, same-origin writes, validation, malformed/failed upstream replies, and browser parsing, links, dates and metrics. The handlers and helpers run against mocks.
- [Apps Script validation](../tests/apps-script-security.test.js) loads `Code.gs` in a Node VM with service stubs. Covers HTTP entry points, token and input handling, normalization, typed Sheet cells, status, schedule and event IDs.
- [Calendar and Sheet scenarios](../tests/calendar-sync.test.js) mock Google dependencies for lifecycle, matching and duplicate events, retries, conflicts, rescheduling, rollback and DST edge cases. Tests check behavior and resulting state.
- [Square deposit scenarios](../tests/square-deposit.test.js) exercise Apps Script authorization, identity and provider validation, payment outcomes, real serialization/normalization through in-memory Sheet stubs, evidence-cell-only saves, repeat refresh, failed/uncertain persistence and retry recovery. The gateway suite also checks the new action's session/origin/field boundary. These are synthetic provider mocks, not real Sandbox results.
- [Billing scenarios](../tests/square-billing.test.js) cover intent/identifier persistence, provider idempotency at each creation step, frozen amounts, invoice/payment reconciliation and recovery, archived-job webhook processing, duplicate/out-of-order delivery and an integrated gateway → Apps Script → simulated Square → signed webhook → Sheet flow. [Webhook tests](../tests/square-webhook.test.js) cover raw-byte signatures, URL/merchant/body checks, safe forwarding and retryable failures. Expired-order recovery scenarios cover complete pagination, missing IDs, mismatched provider records, lost responses and recovery readback failures. Date scenarios cover Toronto/UTC/location calendar boundaries, a provider-rejected legacy schedule, correction readback failure, lost response using the revised invoice key, and refusal to revise ambiguous failures. All use synthetic stubs; external deployment/settings/credentials and actual Sandbox testing are operator-owned.
- The current working tree has 110 passing tests and a successful bundle build (December 7, 2026). A local demo browser smoke confirmed the standalone deposit and invoice creation/reconciliation controls are disabled, evidence is separately labeled, the recovery section opens from the keyboard and keeps its controls disabled, and no browser errors/warnings were captured. Source review confirms demo skips job/session API loading and verification writes. There are no configured lint, TypeScript checks, CI workflows, browser/component suite or automated deployed end-to-end suite. Real Square Sandbox, messaging and Time Ticket allocation checks remain pending. See the [M6.5 plan](hardening-plan.md) for coverage and tooling work.

## Manual and deployed checks

1. For UI changes, smoke-test the affected desktop and mobile views and keyboard flow. Use demo for synthetic/read-only rendering and an isolated Vercel Preview for session, API and mutation behavior. Check loading, empty, error and expired-session states when touched. Verify demo does not call the jobs API or permit writes.
2. For Sheet, Calendar or lifecycle changes, configure the [isolated fixtures](../test-fixtures/README.md) and deploy a matching Vercel Preview and test Apps Script revision. Use the [M4–M5 checklist](milestones-4-5-live-test-checklist.md) for the affected mix of intake, draft/save/reload, transitions, event ID and markers, conflict rejection/alternatives, reschedule, completion and retries. Compare both Sheet rows and both calendars. Preserve IDs privately and record any partial saved edits.
3. For M6 provider integration, use Square Sandbox and test-only message destinations/configuration. Use the [M6 gates](milestone-6-plan.md#exit-evidence) for end-to-end deposit, balance, permitted sends, terminal states and reconciliation. Verify state after reload and at the provider. Include permission, malformed input, duplicate/replayed event and recovery checks as applicable.
4. For cross-system checks, trace a synthetic booking from the test website through its actual configured intake service to the Sheet, dashboard and lead/Jobs calendars. Verify Time Ticket Request ID and allocations against the synthetic workbook when that interface is in scope. A single prior intake-to-lead test covers the booking script path. It does not certify the test Supabase deployment or the full production website flow.

## Milestone completion

- Match each changed acceptance criterion to an automated or deployed check. Exercise denied and malformed input at every changed trust boundary, including token/session/origin and authorization where relevant, and validate applicable financial and retry invariants. Run the full local suite and build for milestone gates, plus configured checks.
- Record the tested revision, environment, command or scenario, who performed it, result and any required follow-up. Distinguish local mocks, user-reported isolated results, unverified cases and deployed production evidence. Reuse passing evidence where behavior and environment are unchanged.
- M4–M5 normal isolated paths passed at the accepted revision. Google fault injection, Google default-colour rollback, live DST boundaries, exhaustive concurrency/load and broader mobile/browser coverage remain open. Use the [final report](milestones-4-5-final-verification.md) for the actual acceptance record and limits. Update the [handoff](HANDOFF.md) and [roadmap](ROADMAP.md) when the milestone status changes.
