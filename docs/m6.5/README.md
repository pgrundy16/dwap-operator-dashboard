# M6.5 implementation guide

This branch checkpoint authorizes setup and baseline documentation before M6 deployed acceptance. Substantive hardening remains gated on completion of applicable M6 acceptance. The December 7 continuation memo supplies scope. Current repository evidence takes precedence for implementation status and reported results.

- [Baseline](BASELINE.md) records the starting revision, local checks, and open M6 acceptance.
- [Progress tracker](PROGRESS.md) defines M6.5.1–M6.5.11 and their exit evidence.
- [Hardening plan](../hardening-plan.md) holds the detailed engineering, security and verification requirements. [Roadmap](../ROADMAP.md) holds milestone order and follow-on scope.

## Planning index

Use [canonical package numbers](PROGRESS.md) by subject. Start with [architecture](INVENTORY.md), [types and validation](VALIDATION.md), [backend](BACKEND.md), [authorization](IDENTITY.md), [security](SECURITY.md), [recovery](RELIABILITY.md) and [acceptance](ACCEPTANCE.md). Keep [M6 release findings](M6-SECURITY.md) open until verified.

## Branch and implementation rules

- Keep work on `codex/m6.5-hardening`, based on the latest committed `codex/m6-square-billing` revision at initialization. Preserve existing work. Do not modify, merge, delete, or rewrite the M6 branch or main from this workstream.
- Preserve M6 functionality, integrations and lifecycle behavior. Keep Request ID immutable, lead and Jobs event identities distinct, and scheduling in Toronto wall time. Preserve server-side authorization, transition and financial checks, retry and readback behavior, Square evidence separate from attestations, and operator approval for communication.
- Make small, independently reviewable commits. Land changes through existing entry points and use regression checks for behavior at risk. Introduce dependencies or abstractions only when a demonstrated need justifies them.
- Keep the demo synthetic, read-only and independent of live APIs. Keep test and production data, credentials and endpoints isolated. Exclude secrets and customer or employee information from Git, client builds and shared evidence.
- Explicit authorization is required for any access to live Google, Square, Supabase or Vercel environments. Under repository rules the operator performs external account/configuration changes, deployments, credential actions and external tests. This workstream prepares local changes and exact manual steps. Time Ticket remains a separate repository.
- Escalate any confirmed release-blocking security issue affecting M6 immediately in a separate report. Record impact, sanitized evidence and the owner action. An unresolved audit item is tracked as pending evidence.
- Record planning, implementation, and verification independently. Record revisions and environments for evidence, and distinguish local checks, operator-reported deployed results, and pending acceptance. Record decisions, limitations, remaining manual tests and the exact next action.

## Checkpoint and merge gates

1. Keep the initialization checkpoint documentation-only. Use the [M6 manual runbook](../m6-manual-acceptance.md) and [M6 ledger](../m6-acceptance-ledger.md) for operator acceptance and closure.
2. After M6 acceptance and its merge into main, record the final main revision, incorporate those changes into the M6.5 branch, and verify its full baseline before relying on inherited evidence. Resolve any overlap on M6.5.
3. Before merging M6.5 or starting M7, complete the tracker, rerun the full regression suite on the reconciled branch, and record passing lint, type checks, tests, build and CI. Require isolated deployed and browser acceptance, verified security controls, and closure of release-blocking security findings. Update architecture, data contracts, verification, decisions, limitations and accepted risks.

## Package records

Add a package record in this directory when its planning starts. Include its package ID, scope, affected contracts, acceptance criteria, decisions and rationale, implementation revisions, local and deployed evidence, limitations or blockers, and next action. Keep the tracker current and update the [handoff](../HANDOFF.md) at meaningful checkpoints.
