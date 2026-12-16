# M6 3.3 lost and cancelled workflow

> Historical procedure and evidence. The [M6 release closeout](m6-acceptance-ledger.md) supersedes earlier pending statuses, unchecked items and next steps. Reuse affected procedures under [M6.5 acceptance](m6.5/ACCEPTANCE.md).

**Local implementation, December 8, 2026.** Isolated acceptance completed in M6. All account changes and external tests belong to the operator. No terminal action sends a customer message, changes Square funds or deletes a booking row.

## Lifecycle and recovery

- `LOST` means the lead was never confirmed: `NEW` or `DEPOSIT_SENT` → `LOST`. `CANCELLED` means a confirmed booking was called off: `CONFIRMED` → `CANCELLED`. `DONE` cannot be cancelled through this action; any post-service refund or dispute remains a financial reconciliation task. Neither terminal state can transition back to an active status. A customer who returns starts a new intake Request ID, with the old record retained for reporting. A mistake in the terminal reason uses `correctTerminalReason`, which appends history without reactivation.
- The gateway and Apps Script independently validate action, exact Request ID, reason code and 5–500 character note. Apps Script records UTC transition/correction timestamps and `authenticated_dashboard_session` attribution. The shared passphrase cannot identify an individual; do not present it as personal attribution.
- A terminal transition first saves a `terminalState.pending` intent in the Jobs row and reads it back. Under the script lock, it then verifies exact Request ID event markers, removes the lead event for `LOST` and the Jobs event plus any remaining lead event for `CANCELLED`, and checks calendar tombstones. A staged Jobs event left by interrupted confirmation is also removed for `LOST`. Last, it writes the first intake `Status` and Jobs status. Event IDs remain in history fields. If a deletion or later Sheet write fails, the intent remains and a repeat with the same reason finishes the forward transition. Other edits, confirmation, completion, new billing and communication approval are blocked while pending. No compensating event is created after a terminal decision.
- The Jobs JSON `terminalState` holds a bounded reason history, pending intent and financial review snapshot. `LOST` and `CANCELLED` remain in job listings and the Closed/All filters; they do not count as active scheduling capacity, open balance collection or completed revenue.

## Financial and communication follow-up

The terminal snapshot flags saved invoice intent, verified card funds/refunds and recorded balance. It is an **as-of review checklist**, not a decision that a refund is legally due. The operator checks the booking terms and Square, cancels or adjusts any open invoice in Square, handles any refund there, then reconciles provider evidence by Request ID. Existing invoices and signed refund webhooks remain reconcilable after terminal status. Existing standalone deposit evidence can be rechecked only for its already linked payment ID. No payment fact is fabricated by a terminal transition. A pending financial obligation remains visible; completion requires a later reconciliation or documented policy decision, not a booking status change.

While the terminal intent is pending, the same reconciliation eligibility applies to existing invoice and standalone payment IDs. Creation, resumption, invoice association and first-time standalone payment association are blocked. If Square Sandbox offers cancellation and refund as a combined action, reconcile once after it completes. Square may rewrite a partially paid invoice's order when cancelling it. The dashboard checks that rewrite against the original association and gross completed payments, preserves the quoted amount and records refund evidence for review.

The existing manual communication approval now enables the cancellation template after `CANCELLED` and an optional lead-closure template after `LOST`. Review the contact preference and required sender/opt-out details, send from the approved external account, then record the operator-reported outcome. A lead marked `NO_RESPONSE` need not receive a closure message; the operator decides.

## Combined M6 acceptance scenarios

Run with synthetic requests, isolated Sheets/calendars, Square Sandbox and test-controlled message destinations after the remaining M6 slices are ready:

1. Mark a `NEW` lead and a `DEPOSIT_SENT` lead lost. Confirm the lead event is removed, both first intake Status and Jobs status say `LOST`, Request ID/old event IDs and reasons remain, and an identical retry creates no new history entry. Repeat with a staged Jobs event from an interrupted confirmation and verify both calendars are clear.
2. Cancel a `CONFIRMED` job. Confirm the Jobs slot becomes available to another synthetic booking, the Jobs event tombstone is verified, intake and Jobs say `CANCELLED`, and quote, invoice and payment evidence remain. Verify a refund or invoice cancellation in Sandbox and reconciliation after terminal status. Check no automatic customer message was sent; approve and record a cancellation message separately.
3. Simulate Calendar deletion error, ambiguous API status, failed/uncertain Jobs write and failed intake status write. Inspect the saved pending intent, retry the exact request, and compare both Sheets/calendars. Reject a different reason while pending. If an external calendar event is missing or mismatched, stop for manual reconciliation rather than making a new event.
4. Reject malformed/foreign-origin/unauthenticated actions and invalid source statuses. Confirm terminal edit, confirm and completion controls cannot reactivate a booking. Correct a reason and verify history appends without changing status or event identities. Check filters, metrics, reload persistence, desktop/mobile/keyboard and demo read-only behavior.

The operator should return concise pass/fail results and the matching deployed revisions during the combined M6 verification. Individual actor identity, live provider delivery status, final cancellation/refund policy and cross-app Time Ticket handling remain explicit operational decisions.
