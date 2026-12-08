# M6 operational workflow acceptance plan

**Local slices 3.1–3.4 implemented and synthetically tested; combined isolated acceptance pending.** Start from the operator-accepted M4–M5 baseline. Verify the complete non-AI workflow before M6.5. The lifecycle map is [3.4 acceptance](m6-lifecycle-acceptance.md); the only open manual checklist is [M0–M6 acceptance](m6-manual-acceptance.md). Source for the expanded scope and original checklist: [December 7 continuation memo](https://chatgpt.com/c/6b16d53c-3d6c-83ea-a7e1-b205967db899).

## Billing and Square verification

The [3.1 billing implementation](m6-billing-verification.md) extends the first deposit slice with customer/order/invoice identities, creation/resume, deposit/balance evidence, reconciliation/recovery and signed webhooks. Automated synthetic checks pass. Operator-reported Sandbox outcomes and the remaining revision-matched cases are captured in the [3.4 acceptance record](m6-lifecycle-acceptance.md).

- Complete quote, deposit request, balance collection and reconciliation. Select the appropriate Square server integration and use immutable Request ID to correlate customer, invoice and payment IDs.
- Retrieve and verify actual deposit and balance status in Square Sandbox. Persist the evidence separately from operator attestations. Define status mapping and reconciliation for pending, partial, paid, failed, cancelled and refunded payments. Keep manual recovery available.
- Authenticate and validate webhook signatures where webhooks are used. Handle repeats, duplicate invoice prevention and partial failures idempotently. Enforce authorization so dashboard requests cannot fabricate payment facts.
- Confirm the first verification slice, credentials, event/identifier mapping, and manual recovery procedure against the sandbox before deployed acceptance.

## Operator-initiated customer communication

The local 3.2 manual handoff, templates and status ledger are in [customer communication](m6-customer-communication.md). Isolated deployment, provider account review, consent/privacy policy and live delivery acceptance remain operator-owned and are listed in [manual acceptance](m6-manual-acceptance.md).

- Confirm channels and assess Quo, email and existing infrastructure. Support quote/deposit, confirmation, reschedule, completion/balance and cancellation messages.
- Provide reusable English/French templates and previews. Require explicit operator initiation and approval before sending. Record message and delivery history, make failures visible and retryable, and suppress duplicate sends.
- Protect customer contact data and verify applicable privacy and communication requirements for the chosen channels. The roadmap assigns AI recommendations and approved action automation to M7–M9.

## Lost and cancelled workflows

The local 3.3 state machine, calendar removal/retry design and financial follow-up are in [lost and cancelled workflow](m6-terminal-workflow.md). Deployed tests are in [manual acceptance](m6-manual-acceptance.md).

- Define lost lead versus cancelled booking and the permitted server-enforced transitions, reasons, timestamps, actor attribution where available, and controlled correction/reopening. Guard against accidental reactivation. Update metrics and filters.
- Preserve booking history and reconcile any lead/Jobs events, occupied capacity, deposit/balance/refund obligations and customer notifications. Verify retries and partial failures. Define retention and operator permissions with the owner.

## Exit evidence

Complete every applicable item in [M0–M6 manual acceptance](m6-manual-acceptance.md), map prior reported passes to the deployed revisions, and record combined results in [3.4 lifecycle acceptance](m6-lifecycle-acceptance.md) and the handoff. Do not proceed to [M6.5](hardening-plan.md) while an applicable case remains failed or unresolved.
