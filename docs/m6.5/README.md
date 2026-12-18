# M6.5 implementation guide

[ROADMAP](../ROADMAP.md) defines scope, [HANDOFF](../HANDOFF.md) the current checkpoint, [PROGRESS](PROGRESS.md) package status, [ACCEPTANCE](ACCEPTANCE.md) required evidence and [TESTING](../TESTING.md) commands. These override earlier plans, checklists and prompt numbering. Source observations dated before M6 integration are historical.

- [Baseline](BASELINE.md) records synchronization and inherited regression evidence.
- [Progress tracker](PROGRESS.md) defines M6.5.0–M6.5.11 and their exit evidence.
- [Hardening plan](../hardening-plan.md) holds the detailed engineering, security and verification requirements. [Roadmap](../ROADMAP.md) holds milestone order and follow-on scope.

## Planning index

The original scope maps to the [canonical packages](PROGRESS.md) below. All designs are recorded. Implementation and release evidence remain separate.

| Original scope | Package and authority |
| --- | --- |
| Redesign amendment | .0 [Login and workspace](FRONTEND.md) |
| 4.9 Technical debt | .1 [Inventory](INVENTORY.md) |
| 6.1 Automated testing and 4.6 CI | .2 [Test infrastructure](TEST-INFRA.md) |
| 4.4 Type safety and 4.2 input integrity | .3/.4 [Types and validation](VALIDATION.md) |
| 4.7 Modular backend | .5 [Backend](BACKEND.md) |
| 4.8 React and custom hooks | .6 [Frontend](FRONTEND.md) |
| 4.3 Multi-operator authorization | .7 [Identity](IDENTITY.md) |
| 5.1–5.6 Security and privacy | .8 [Security](SECURITY.md) and closed [M6 findings](M6-SECURITY.md) |
| 4.1 Errors and recovery | .9 [Reliability](RELIABILITY.md) |
| 4.5 Monitoring and 4.6 release operations | .10 [Observability](OBSERVABILITY.md), [Deployment](DEPLOYMENT.md), [Runbook](RUNBOOK.md) and [operator checklist](OPERATOR-ACTIONS.md#7-m6510-consolidated-external-configuration-and-operator-actions) |
| 6.2–6.4 Integration, browser and resilience verification | .11 [Acceptance](ACCEPTANCE.md) |

## Branch and implementation rules

- Keep work on `codex/m6.5-hardening`, based on the latest committed `codex/m6-square-billing` revision at initialization. Preserve existing work. Do not modify, merge, delete, or rewrite the M6 branch or main from this workstream.
- Preserve M6 functionality, integrations and lifecycle behavior. Keep Request ID immutable, lead and Jobs event identities distinct, and scheduling in Toronto wall time. Preserve server-side authorization, transition and financial checks, retry and readback behavior, Square evidence separate from attestations, and operator approval for communication.
- Make small, independently reviewable commits. Land changes through existing entry points and use regression checks for behavior at risk. Introduce dependencies or abstractions only when a demonstrated need justifies them.
- Keep the demo synthetic, in-memory and independent of live APIs. Keep test and production data, credentials and endpoints isolated. Exclude secrets and customer or employee information from Git, client builds and shared evidence.
- Explicit authorization is required for any access to live Google, Square, Supabase or Vercel environments. Under repository rules the operator performs external account/configuration changes, deployments, credential actions and external tests. This workstream prepares local changes and exact manual steps. Time Ticket remains a separate repository.
- Escalate any confirmed release-blocking security issue affecting M6 immediately in a separate report. Record impact, sanitized evidence and the owner action. An unresolved audit item is tracked as pending evidence.
- Record planning, implementation, and verification independently. Record revisions and environments for evidence, and distinguish local checks, operator-reported deployed results, and pending acceptance. Record decisions, limitations, remaining manual tests and the exact next action.

## Checkpoint and merge gates

Follow the [final acceptance checklist](ACCEPTANCE.md#final-acceptance-checklist--pending) before requesting approval for a main merge or starting M7.

## Package records

Add a package record in this directory when its planning starts. Include its package ID, scope, affected contracts, acceptance criteria, decisions and rationale, implementation revisions, local and deployed evidence, limitations or blockers, and next action. Keep the tracker current and update the [handoff](../HANDOFF.md) at meaningful checkpoints.
