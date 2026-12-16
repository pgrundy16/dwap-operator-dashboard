# M6 3.4 complete lifecycle acceptance

**Local implementation and synthetic checks complete; isolated end-to-end acceptance is pending.** This document defines the full verification path from synthetic intake through terminal outcomes. The [single outstanding manual test checklist](m6-manual-acceptance.md) is the operator's only remaining checklist for M0–M6.5 pre-gate work. Prior live M4–M5 passes recorded below are excluded from that checklist.

## Acceptance path

Trace one fresh synthetic Request ID through:

1. Booking form submission, intake row, lead-calendar event and dashboard `NEW` display.
2. Review/edit date, time, duration, notes and quote; persist a `DEPOSIT_SENT` quote/deposit and English/French message approval/history. Sending remains manual.
3. Create/resume the Square Sandbox invoice twice. Verify one customer/order/invoice and payment link; make deposit and balance payments, reconcile actual card evidence, and keep operator flags separate.
4. Confirm only after manual acceptance/payment review; transfer the lead event to one Jobs event. Change schedule/duration and verify the existing Jobs event ID, both Sheet records and conflict rejection. Complete the job, record actual duration, collect/reconcile balance and test a late refund.
5. On separate synthetic requests, close an unconfirmed lead as `LOST` and a confirmed job as `CANCELLED`. Verify calendar capacity release, retained Request ID/reason/event identities/financial evidence, optional approved communication, and Square invoice/refund reconciliation after terminal status.
6. At each stage, refresh and compare the dashboard, intake/Jobs rows, Calendar and Square by Request ID. Exercise a repeated action, two-tab request, denied/invalid request, provider or Calendar/Sheet failure, uncertain response and supported retry. Verify no false success, duplicate external resources, fabricated payment facts or unapproved customer message.

Detailed domain setup and recovery information stays in [Square billing](m6-billing-verification.md), [customer communication](m6-customer-communication.md), [terminal outcomes](m6-terminal-workflow.md), [data contract](data-contract.md) and [testing guide](TESTING.md). This acceptance page is the lifecycle map; the manual checklist gathers the remaining live actions in one place.

## Evidence already reported by the operator

The December 7, 2026 M4–M5 final verification records operator-reported isolated acceptance for quote/edit/save, lead-to-Jobs event handoff, confirmation/completion, persistence, rescheduling and duration, conflict alternatives, sign-in, contact links, duplicate/near-simultaneous confirmation and relevant focused validations. Its five final focused checks passed for source revision `4afbd47`; the baseline was later merged at `2e21819`. These checks are treated as complete and are not repeated in the outstanding checklist. Historical records: [final M4–M5 evidence](milestones-4-5-final-verification.md).

The operator also reported 3.1 Square Sandbox outcomes in the December 8 handoff: invoice creation and expired-attempt recovery; refund details/net outstanding; invoice cancellation as cancelled; external remittance shown PAID but requiring reconciliation with zero verified card funds; and zero/full-deposit `NOT_REQUIRED` boundaries. Exact deployment revisions and scenario-by-scenario records were not supplied. Therefore only outstanding or revision-unmatched 3.1 checks appear in the checklist; the reported cases are not requested again unless the deployed revision changed.

The final operator report closes the applicable LOST/CANCELLED and bilingual manual communication checks, including M6-D and French subjects. See the [release ledger](m6-acceptance-ledger.md#december-16-2026--release-closeout) for evidence by batch and the final revision record.

## Automated evidence

The local suite uses synthetic Sheets, Calendar, Square and gateway stubs. It covers lifecycle transitions, calendar retry/reconciliation, terminal intent/retry, billing idempotency and webhook handling, manual communication approval/deduplication, validation and demo isolation. Automated tests cannot establish deployed Google locking, live provider delivery, real Sandbox state, account privacy policy or UI behavior in the operator's isolated deployment.

M6 3.4 is accepted only when all uncompleted checks in [the manual checklist](m6-manual-acceptance.md) are marked PASS, already reported checks are mapped to the exact deployed revision or explicitly accepted as prior evidence, any BLOCKED item has an agreed disposition, and the combined regression evidence is recorded in the handoff. M6 acceptance precedes M6.5 architectural hardening.
