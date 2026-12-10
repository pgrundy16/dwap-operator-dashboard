# M6.5 initialization baseline

**Recorded December 10, 2026 (America/Toronto).**

## Repository

| Item | Starting state |
| --- | --- |
| Source branch and exact base | `codex/m6-square-billing` at `80cdb7d8142019113d407b40fb6f35fc2972863a` |
| Cached remote-tracking source | `origin/codex/m6-square-billing` at the same SHA. No fetch or push was performed. |
| Main | `86b37fe2e8739f4be5149f1354db6e92c03a5d35`, also the cached `origin/main` SHA |
| Original checkout | Sole worktree before setup, on the M6 branch. No staged, unstaged or untracked non-ignored paths. Existing ignored files and local configuration stayed in that checkout. |
| M6.5 checkout | `codex/m6.5-hardening` in a separate sibling worktree, `DWAP Dashboard M6.5`. Git status was clean before documentation edits. |
| Scope | Documentation and verification only. No external environment access, deployment or source behavior changes. |

## Fresh local verification at the exact base

| Check | Result |
| --- | --- |
| `npm ci --offline --no-audit --no-fund` | PASS. Lockfile install from the local cache, Node 25.8.1, npm 11.11.0. |
| `npm test` | PASS. 129 passed, 0 failed, 0 skipped. Includes the three action-recovery tests added since the 126-test checkpoint. |
| `npm run build` | PASS. Vite 8.3.5 production bundle. |
| `git diff --check` | PASS at baseline. |
| Lint, type checking, CI, automated browser/deployed suites | Unconfigured. These remain part of M6.5 scope. |

The local suites cover authorized and denied gateway/Apps Script requests, lifecycle and Calendar guards and recovery, Square invoice/payment and signed webhook behavior, manual message approval/history, terminal transitions and client readback after ambiguous responses. Provider services are simulated. See the [testing guide](../TESTING.md) for coverage and gaps.

## Deployed acceptance carried forward from M6

- M4–M5 isolated acceptance was recorded and merged. Its listed evidence gaps carry forward where applicable. [M4–M5 evidence](../milestones-4-5-final-verification.md)
- The ledger records both isolated Vercel Previews at `c69a75d27f9212f534cc4e46fdb7d2921f76e59d`. Batch 1 operator reports cover the synthetic main path from intake through DONE, Square Sandbox deposit and balance reconciliation, eligible bilingual previews and one manually sent email. Two-tab attempts establish the observed outcome. Technical concurrent execution remains open. [Acceptance ledger](../m6-acceptance-ledger.md)
- Active Apps Script Version 13 source equivalence remains blocked pending comparison of `Code.gs`, `Billing.gs` and `appsscript.json` to the Preview candidate. The recovery change at the branch base has only local evidence. Prior Square observations with an unknown deployment SHA retain their historical status. [M6 handoff](../HANDOFF.md)
- Outstanding deployed checks include webhook/replay and provider failure recovery, remaining payment-state and frozen-amount checks, Quo and message retry/outcomes, LOST/CANCELLED paths and reconciliation, actual contention, boundary denial, demo isolation and device/accessibility checks. Prior Google DST/default-colour rollback and fault-injection gaps remain where applicable. The existing runbook owns the exact unchecked items. [M6 manual acceptance](../m6-manual-acceptance.md)
- Historical exposure, rotation/revocation and old deployment retirement remain unverified. Initialization did not include a security audit. [Hardening audit plan](../hardening-plan.md#security-audit-remediation)

**Next action** The operator compares active Version 13 files with the pinned candidate, then completes the applicable unchecked runbook items and retests the local recovery change on a matching isolated candidate. Record exact revisions and outcomes on the M6 acceptance ledger before closing M6. After M6 is finalized and merged, follow the [M6.5 reconciliation and verification gates](README.md#checkpoint-and-merge-gates).
