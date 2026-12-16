# M6.5 synchronized baseline · December 16, 2026

| Revision | Role |
| --- | --- |
| `80cdb7d8142019113d407b40fb6f35fc2972863a` | Common ancestor. Historical 129-test assessment below. |
| `814795d6380ba06be9c276854787e843305a43f8` | Accepted M6 parent with release evidence |
| `1b47ab26c020f5669634d4d5d04144ccf5c4cf81` | M6 merge into main including custom booking contacts |
| `902b1aebe4c917b3d2c6259263a893ef392bb09b` | Main after documentation closeout |
| `c357419927c7c6fbcbc51ee659f47ed5a61df353` | Hardening before synchronization, eight documentation commits ahead and eleven behind |
| `3b4924a5d0a143728fd918bc04ab47dd51478481` | Hardening merge with main as second parent |

Main supplied the accepted HANDOFF, ROADMAP and TESTING conflict resolutions before editorial consolidation. The hardening plan merged automatically. No application, fixture, config or test difference between accepted M6, main and integration. The [ledger](../m6-acceptance-ledger.md) retains operator sign-off. Historical handoffs remain at the two parent revisions.

## Correction inventory

All rows land unchanged at the integration revision above. Test names refer to `tests/*.test.js`.

| Source | Accepted behavior and destination | Evidence |
| --- | --- | --- |
| 80cdb7d, 5f858f2 | App and lib/actionRecovery require matching durable readback after uncertain actions. Reject stale approval, closure or financial results. | A11–A22, action-recovery |
| 86b37fe, 4f60f4c | Booking intake fixture retains custom contacts with strict schedule validation and literal storage. | A05, R2, apps-script-security |
| 4f60f4c, 9d3ee67 | App selection, jobs gateway and Code.gs use Request ID, protect adjacent rows, allow first save and preserve valid partial reads while blocking unsafe writes. Literal text preserves unowned formulas. | R1–R2, security, apps-script-security, calendar-sync |
| 4f60f4c | Code.gs verifies trusted Calendar identity before update or removal and prevents stale deposit evidence replacing later observations. | R3–R4, calendar-sync, square-deposit |
| 9d3ee67, 5f858f2 | Billing.gs, webhook gateway and panels preserve frozen terms, invoice/refund freshness, exact URL signatures, replay safety, unlinked refund isolation, terminal guards and approved bilingual handoff. | A08–A24, square-billing, square-webhook, pending-terminal-ui, security |
| 6e6384f | Retain expanded regression assertions and provider harness including contention, DST, rollback and recovery. | A20/A24/A26, calendar-sync and billing suites |
| ee61175, ddac780, 472a296, 814795d, 902b1ae | Acceptance, approval and release documentation. Final dispositions supersede previous holds. | Batches 0–6 including A28 |

## Local verification

Node v25.8.1, npm 11.11.0, offline root clean install. Eight inherited test files, **172/172 passed**, zero skipped. Both Vite production builds passed. See [commands](../TESTING.md). The fixture shares root dependencies for this run. Its own clean install fails without a lockfile. Node version is observed, not a support recommendation. No configured lint, format, type, CI, dedicated component runner or browser suite. No new deployed or external evidence. Preserve the ledger's Sandbox and lock-scheduling qualifications.

## Archived initialization

The following December 10 snapshot is historical. All old next steps and M6 holds are superseded.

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

**Superseded action** The operator compares active Version 13 files with the pinned candidate, then completes the applicable unchecked runbook items and retests the local recovery change on a matching isolated candidate. Record exact revisions and outcomes on the M6 acceptance ledger before closing M6. After M6 is finalized and merged, follow the [M6.5 reconciliation and verification gates](README.md#checkpoint-and-merge-gates).
