# DWAP Dashboard handoff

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
