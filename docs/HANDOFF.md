# DWAP Dashboard handoff

## M6.5.11 verification planning — December 11, 2026

The [acceptance strategy](m6.5/ACCEPTANCE.md) and [tracker](m6.5/PROGRESS.md) record the four verification layers, M6 correction comparison and merge blockers. Reviewed hardening revision `498e2b0`, application baseline `80cdb7d` and the M6-side typed-validation and reliability specifications through `98fe8ed`. Planning only. Implementation and operator acceptance are pending.

**Next action.** The M6 owner resolves R1–R4 and verifies historical credential retirement, matches deployed Script sources to the candidate and closes outstanding [M6 ledger](m6-acceptance-ledger.md) cases. After M6 acceptance and its separate main merge, record the accepted SHAs and execute the correction inventory and baseline comparison before hardening implementation. Start .2 with the existing Node suites and shared Script loader.

## Subsection 4.7 backend planning — December 10, 2026

[Backend migration plan](m6.5/BACKEND.md) complete on the hardening branch, reviewed at `356de4b` against application revision `80cdb7d`. The request calls this M6.5.4. The [tracker](m6.5/PROGRESS.md) retains .5 for modularity and .4 for validation. Documentation only. Local Node regressions passed 129/129 and the dashboard production build passed. The package has no lint/type script. Isolated deployment, M6 acceptance and backend implementation remain pending.

**Next action.** Operator and M6 owner close the [release and credential gates](m6.5/M6-SECURITY.md) and reconcile accepted M6 via main as described in the [implementation guide](m6.5/README.md). Then assign the shared .gs loader and failure-path characterization to Sol High under .2. Require .3 boundary typing and the .4 repository integrity contracts before module moves. The identity gate 0 operator decisions below can proceed independently.

## Subsection 4.3 multi-operator planning — December 10, 2026

The [identity plan](m6.5/IDENTITY.md) covers the requested M6.5.6 subsection. The branch tracks identity under .7. Source reviewed at ff9c9d8, application baseline 80cdb7d. Hosted Auth0 is the conditional recommendation. No identity implementation, deployment or acceptance has occurred.

**Next action.** Operator records provider, workbook visibility, role, recovery, revocation and operating decisions in gate 0. Historical credential review and M6 release remediation below remain urgent. After accepted M6 reconciliation and harness/record-identity dependencies, Sol High starts with the authorization matrix fixtures and private schema constraints. [Tracker](m6.5/PROGRESS.md)

## M6.5.7 security assessment — December 10, 2026

Application revision `80cdb7d` and local history reviewed at hardening revision `33c856f`. [Security assessment and package specifications](m6.5/SECURITY.md) complete. Local tests passed 129/129, the dashboard bundle excluded the synthetic server-secret markers, and both dependency checks reported zero known advisories. External configuration, historical revocation and deployed controls await operator evidence.

**Next action:** The operator checks the historical dashboard and intake credentials immediately and rotates any exposed material without retirement evidence. The M6 owner addresses the four integrity findings in the [separate release report](m6.5/M6-SECURITY.md) and records matched isolated acceptance before merge. Continue M6.5 with the .2 harness after the M6 gate, using the [tracker](m6.5/PROGRESS.md).

## M6.5.1 assessment — December 10, 2026

The [architecture inventory](m6.5/INVENTORY.md) and work specifications cover M6.5.2–11. The [M6 release finding](m6.5/M6-IDENTITY.md) requires owner disposition before M6 release. Next, address the Request ID collision on the M6 release path and verify it alongside the remaining isolated acceptance. Resume M6.5 implementation with the .2 test harness. The assessment changed documentation only.

## M6.5 initialization — December 10, 2026

`codex/m6.5-hardening` starts from `80cdb7d8142019113d407b40fb6f35fc2972863a` in an isolated worktree. The full local suite passed 129/129 and the production build passed. The [baseline](m6.5/BASELINE.md) records exact sources, checks and acceptance limits. All 11 [work packages](m6.5/PROGRESS.md) are scoped and implementation is pending.

Next, the operator matches active Apps Script Version 13 source to the deployed M6 candidate, then completes the [M6 acceptance runbook](m6-manual-acceptance.md) and records revision-matched results, including the recovery fix. After M6 acceptance and its merge to main, incorporate the final M6 changes here and verify the reconciled baseline. See the [M6.5 implementation guide](m6.5/README.md) for branch rules and exit gates.

## Inherited M6 checkpoint

**Checkpoint:** M6 3.1–3.4 implemented locally on `codex/m6-square-billing`, December 8, 2026. The M4–M5 accepted baseline and operator-reported subset of 3.1 are carried forward; remaining combined isolated checks are consolidated in the [single manual acceptance checklist](m6-manual-acceptance.md). Main merge and M6.5 remain gated on applicable checks. The operator owns all external account edits/deployments under [AGENTS.md](../AGENTS.md).

## Verified local state

- [3.2 implementation](m6-customer-communication.md): approved manual email/Quo handoff, English/French templates, history and duplicate controls. Cancellation and optional lost-lead closure templates are now gated by the corresponding 3.3 status.
- [3.3 implementation](m6-terminal-workflow.md): independently validated LOST/CANCELLED transitions, read-back pending intent, verified Calendar event removal and retry, historical IDs/reasons/shared-session attribution, as-of financial review, reason correction, terminal Square reconciliation, counts and filters. No automatic Square action or message is sent.
- [3.4 acceptance map](m6-lifecycle-acceptance.md) covers the complete intake to terminal workflow and records prior reported passes. The [single manual checklist](m6-manual-acceptance.md) contains only outstanding or revision-unmatched operator checks.
- Local evidence before this documentation-only checkpoint: `npm test` passed 126/126; `npm run build` and `git diff --check` passed. No lint/type script is configured. Tests use synthetic fixtures and do not prove deployed Calendar, Square or message behavior.
- 3.1 Square contract and provider recovery detail remain in [billing verification](m6-billing-verification.md). Prior operator-reported Sandbox results are identified in [lifecycle acceptance](m6-lifecycle-acceptance.md); outstanding cases are consolidated in the [manual checklist](m6-manual-acceptance.md). No external deployment or main merge was performed in this checkpoint.

## Open criteria and exact next step

1. Run applicable unchecked items in the [single manual acceptance checklist](m6-manual-acceptance.md), first matching already reported 3.1 results to deployed revisions. Do not repeat documented M4–M5 passes unless the revision changed.
2. Record exact revisions and results in this handoff, resolve failures, then proceed to M6.5 and the required main merge review.

## Environment acceptance checkpoint — December 8, 2026

Candidate `c69a75d27f9212f534cc4e46fdb7d2921f76e59d`. Direct Vercel API confirms both the booking-form and dashboard Previews are READY at that exact Git SHA. The prior unauthenticated `/api/jobs` 401 remains recorded. Operator confirms PASS for the isolated Apps Script Version 13/endpoint, synthetic-only workbook, isolated and distinct calendars with permissions, Toronto timezone, Sandbox merchant/location and webhook pairing, controlled email/Quo destinations and approved messaging details, and captured baseline. Public-link sharing is accepted; workbook's Excel-format label is not itself a blocker, and no conversion is requested. No browser navigation, external mutation, deployment, send/payment, or lifecycle batch was performed in this checkpoint.

Source correspondence is complete for the Vercel deployment revision, including its frontend and API source at the candidate commit. Exact active Apps Script source correspondence remains BLOCKED because direct tools available here cannot return Version 13 source or compare its endpoint to the masked Vercel setting. The required comparison is `apps-script/Code.gs`, `apps-script/Billing.gs`, and `apps-script/appsscript.json` against active Version 13. Environment results and exact next evidence are in the [acceptance ledger](m6-acceptance-ledger.md) and [manual runbook](m6-manual-acceptance.md).

Previously reported Square invoice creation/recovery, refund, cancellation, remittance and `NOT_REQUIRED` observations remain valid as historical results and are preserved. Their deployment SHA is unknown; code comparison found webhook gateway unchanged since `9f0515a`, while Apps Script billing eligibility changed for terminal reconciliation and pending-terminal guards. Do not repeat the prior unchanged scenarios solely due to missing SHA. Current-revision terminal invoice reconciliation and pending-terminal rejection still need evidence. M4–M5 reported passes remain preserved; normal flows are not repeated. The runbook now states the supported lifecycle branches and six status-gated message types for the next isolated batch.

## Batch 1 lifecycle acceptance and UI recovery — December 8, 2026

Operator-reported Batch 1 evidence is mapped criterion-by-criterion in the [acceptance ledger](m6-acceptance-ledger.md): M0–M3 intake/edit, M6.1 invoice/deposit/balance, M6.2 eligible main-path bilingual previews and one manual email, and M6.4 sequential lifecycle through DONE. Only specific missing observations remain; no Google/Square checks were repeated. Manual close-together two-tab actions do not establish server-level concurrency; retain technical contention for Batch 5.

Fixed the local dashboard response handling so a failed/replayed job or communication outcome action refreshes its Request ID and clears the error only when readback proves the requested saved state. Exact duplicate communication outcomes remain rejected by Apps Script. The blank job-cycle response was not sufficiently detailed to identify its precise server-side cause; if readback does not prove success, the UI now shows a useful fallback error and refreshed state. Targeted test `node --test tests/action-recovery.test.js` passed 3/3; `npm run build` passed. The fix is local and has not been deployed or manually retested.
