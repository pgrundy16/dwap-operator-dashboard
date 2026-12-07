# M6 operational workflow acceptance plan

**In progress; billing implementation locally verified, manual Sandbox acceptance pending.** Start from the accepted M4–M5 single-operator baseline. Complete and verify the non-AI lifecycle, including payment evidence, operator-initiated communication, and terminal outcomes. This is the detailed acceptance plan behind the [roadmap](ROADMAP.md#dashboard-milestones-and-gates). Source for the expanded scope and original checklist: [December 7 continuation memo](https://chatgpt.com/c/6b16d53c-3d6c-83ea-a7e1-b205967db899).

## Billing and Square verification

The [3.1 billing implementation](m6-billing-verification.md) extends the [first deposit slice](m6-deposit-verification.md) with customer/order/invoice identities, creation/resume, deposit/balance evidence, manual reconciliation/recovery and signed webhooks. Automated synthetic checks pass. The operator owns external configuration/deployment and real Sandbox testing; 3.1 acceptance and the main merge remain pending those results.

- Complete quote, deposit request, balance collection and reconciliation. Select the appropriate Square server integration and use immutable Request ID to correlate customer, invoice and payment IDs.
- Retrieve and verify actual deposit and balance status in Square Sandbox. Persist the evidence separately from operator attestations. Define status mapping and reconciliation for pending, partial, paid, failed, cancelled and refunded payments. Keep manual recovery available.
- Authenticate and validate webhook signatures where webhooks are used. Handle repeats, duplicate invoice prevention and partial failures idempotently. Enforce authorization so dashboard requests cannot fabricate payment facts.
- Confirm the first verification slice, credentials, event/identifier mapping, and manual recovery procedure against the sandbox before deployed acceptance.

## Operator-initiated customer communication

- Confirm channels and assess Quo, email and existing infrastructure. Support quote/deposit, confirmation, reschedule, completion/balance and cancellation messages.
- Provide reusable English/French templates and previews. Require explicit operator initiation and approval before sending. Record message and delivery history, make failures visible and retryable, and suppress duplicate sends.
- Protect customer contact data and verify applicable privacy and communication requirements for the chosen channels. The roadmap assigns AI recommendations and approved action automation to M7–M9.

## Lost and cancelled workflows

- Define lost lead versus cancelled booking and the permitted server-enforced transitions, reasons, timestamps, actor attribution where available, and controlled correction/reopening. Guard against accidental reactivation. Update metrics and filters.
- Preserve booking history and reconcile any lead/Jobs events, occupied capacity, deposit/balance/refund obligations and customer notifications. Verify retries and partial failures. Define retention and operator permissions with the owner.

## Exit evidence

- Trace synthetic intake, editing, quote preparation and sending, verified deposit, confirmation and calendar handoff, reschedule/duration, completion and verified balance. Exercise lost and cancelled paths, refunds/reconciliation as applicable, and message history/delivery.
- Confirm persistence after reload, repeated or concurrent requests, denied/malformed requests, failure recovery and no duplicate external actions. Compare the dashboard, Sheet rows, Calendar and provider sandbox records by Request ID.
- Pass applicable checks in [testing](TESTING.md) and document any unresolved acceptance gate before starting [M6.5](hardening-plan.md).
