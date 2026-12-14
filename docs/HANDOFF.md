# DWAP Dashboard handoff

## M6 Batches 4 and 5 · December 14, 2026

Local candidate on `codex/m6-square-billing`, base `4f60f4c`, includes the existing Batches 2–3 work and a webhook correction for protected Vercel Previews. The handler can verify Square's HMAC against an exact notification URL containing Vercel's automation credential query parameter. Square's reported delivery `401`s are consistent with a Preview protection or destination issue. The live cause still needs corresponding Square and Vercel logs.

Local results are in the [acceptance ledger](m6-acceptance-ledger.md). Authenticated financial edits were rejected with intent only and after publication, permitted notes edits persisted, the five card thresholds matched, and signed fixtures covered retry, duplicate and older events. `npm test` passed 156/156, both Vite builds passed and `git diff --check` passed. The [roadmap](ROADMAP.md) now includes auditable manual-remittance and refund review resolution.

**Next step** Review credential disposition (A28), prepare the matching isolated revisions and rotate or pair settings privately using the [webhook recovery steps](m6-billing-verification.md#recovering-sandbox-webhook-deliveries-returning-401). Run the read-only Apps Script Square diagnostic if outbound Square requests also fail. Confirm genuine webhook `200` with durable linked evidence before resuming the remaining [manual checks](m6-manual-acceptance.md#m6-31-billing-and-payment-verification--reported-subset-excluded). Skip unsupported live replay and record its disposition. Record the full candidate SHA, Vercel deployments and active Apps Script source/manifest versions (E06). Keep the M6-D and French subject checks below.

## M6 Batches 2 and 3 · December 14, 2026

The operator reported both manual batches passed except M6-D reconciliation after a combined Square Sandbox cancellation/refund and English subjects on French templates. Local changes on `codex/m6-square-billing` above `4f60f4c` close a pending-terminal standalone payment association gap, align the frontend with the pending-state rules, localize all six French subjects, and handle Square's documented order rewrite for an already associated partially paid invoice. Existing invoice and already associated standalone evidence remain eligible for reconciliation. Synthetic rejection, interrupted retry, refund and rendered UI evidence are in the [acceptance ledger](m6-acceptance-ledger.md#december-14-2026--batches-2-and-3).

**Next step** Record matching isolated dashboard Preview and Apps Script revisions. Reconcile the existing M6-D fixture and check refund evidence and the preserved Request ID. Open a French email draft and confirm its subject. Keep prior passing manual results and the open deployment/source correspondence and A28 gates below.

## M6 Batch 1 · December 14, 2026

Base revision `4f60f4c` on `codex/m6-square-billing`, with local changes for Batch 1. An intake or Jobs row missing its Request ID previously blocked the list. The dashboard now loads available rows in read-only mode, flags incomplete job details and resumes writes after the original ID is restored and the list refreshed. Independently verified the authenticated conflicting-ID rejection and both request boundaries with synthetic data. Invoice reconciliation now rejects equal-time contradictions and backwards refund totals. Full suite passed 141/141. Both Vite builds and the diff check passed.

**Next step** Record the new candidate and matching isolated dashboard Preview and Apps Script versions after the operator deploys, then run the two [Batch 1 follow-ups](m6-manual-acceptance.md#batch-1-follow-up-on-the-isolated-candidate). Keep the [ledger](m6-acceptance-ledger.md) current. Exact provider timing is covered locally. The private A28 disposition and deployment/source correspondence remain unrecorded here.

## M6 Batch 0 · December 14, 2026

Local candidate on top of `80cdb7d` for `codex/m6-square-billing`. Use the full commit from `git bundle list-heads outputs/m6-batch0.bundle` or the imported commit titled `fix: harden M6 booking identity, Sheet writes, Calendar matching and deposit freshness`. The original checkout cannot write its Git index in this session. Import the candidate before pushing. Main and M6.5 remain untouched.

R1–R4 implemented, including intake fixture changes. The Batch 0 candidate stopped loading on missing, duplicate or orphaned identities. See the Batch 1 checkpoint for the missing-ID recovery. Conflicting legacy Calendar headers also require review. Local checks cover synthetic Sheet formula metadata, Calendar and Square mocks and recovery logic.

**Next step** Follow [Batch 0](m6-manual-acceptance.md#batch-0-release-candidate) before resuming outstanding batches. A28 is unresolved. Both Vercel Previews and both Apps Script projects require matching revision evidence. See the [ledger](m6-acceptance-ledger.md). Preserve the historical evidence below for unchanged behavior.

## Previous checkpoints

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
