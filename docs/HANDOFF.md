# DWAP Dashboard handoff

**Checkpoint:** December 7, 2026. Source baseline is `main` at merge `2e21819`; the locally recorded `origin/main` matches. The M4–M5 accepted source is `4afbd47`, with acceptance recorded at `62cb823`. This checkpoint adds documentation only.

## Verified state

- M4–M5 are accepted for the isolated single-operator baseline. The operator reported all five final Google/Vercel checks passed. Covered draft saves before transitions, duration and required fields, calendar handoff and identity, DONE appearance, and conflict recovery. The [final verification](milestones-4-5-final-verification.md) owns the evidence.
- This documentation session reran `npm test -- --test-reporter=dot` (58 passed), `npm run build` (passed), and documentation link, whitespace, and change-scope checks. See [testing](TESTING.md) for commands and evidence boundaries.

## Next work package

**M6 scope and first implementation slice.** Start with the [M6 plan](milestone-6-plan.md). Define the payment evidence model and first Square Sandbox verification slice by Request ID. Inspect `sendDeposit` and `postAction` in [browser API](../src/lib/api.js), `validateActionPayload` in [job gateway](../api/jobs.js), and `CANONICAL_HEADERS` / `updateJobForDeposit_` in [Apps Script](../apps-script/Code.gs). Confirm sandbox access, provider IDs, and operator verification/recovery expectations before any deployed test.

Remaining M6 gates are verified deposit/balance and reconciliation, approved customer communications, lost/cancelled outcomes, and end-to-end acceptance. Channel selection, refund/retention policy, reopening permissions, and sandbox/test resources remain open. Current payment state is operator-attested, and outbound actions are manual.

## Outstanding verification and risks

- M4–M5 normal paths stand. Live fault injection, production-like concurrency/load, DST boundaries, restoration of Google default event colour, and broader browser/mobile coverage are open. Use the [isolated checklist](milestones-4-5-live-test-checklist.md) for affected paths and the [M6.5 plan](hardening-plan.md) for deferred coverage.
- Main deployment settings, production intake, workbook access/time zones, historical credential rotation and Git secret review, and Time Ticket allocation are unverified here. Keep acceptance synthetic. Confirm any discovered exposure promptly.
- Once M6 passes, complete M6.5 before M7–M11. The [roadmap](ROADMAP.md) tracks ordering and release gates.
