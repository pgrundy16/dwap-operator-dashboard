# Job lifecycle and verification rules

## Model and evidence

The dashboard currently displays `NEW`, `DEPOSIT_SENT`, `CONFIRMED`, `DONE`, `LOST`, and `CANCELLED`. Its Apps Script accepts `sendDeposit`, `confirmBooking`, and `completeJob`; the UI exposes all three buttons on a selected job. The supplied booking export has `Status` in both X and AB. Dashboard updates now target the first `Status` column (X in the supplied schema), leaving the second automation column alone. Historical AB labels have not been reconciled with the dashboard's canonical states. The operator reported that isolated confirmation, handoff and lifecycle status synchronization passed. See the [M4–M5 evidence](milestones-4-5-final-verification.md).

## Target canonical states

| State | Meaning | Entry evidence | Implementation status |
| --- | --- | --- | --- |
| `NEW` | Intake received; operator review/quote pending | Unique Request ID and booking row | Implemented as dashboard default for blank status |
| `QUOTED` | Quote prepared/approved internally; no customer delivery implied | Operator-approved quote and amounts | Not a dashboard state; quote/deposit action goes directly to `DEPOSIT_SENT` |
| `DEPOSIT_SENT` | Quote and deposit request recorded as sent | Operator records amounts, Square link, and send time; actual delivery is manual | Current code sets this when details are recorded, **without sending anything**; label is currently stronger than evidence |
| `CONFIRMED` | Operator has checked acceptance/payment and scheduling | Manual Square check and operator confirmation, or future verified Square event | Backend transition is restricted to `DEPOSIT_SENT`; the operator confirmation dialog attests manual checks, then a Jobs event is created and persisted. `depositPaid` is an operator attestation, not Square verification. |
| `DONE` | Work completed and operator has closed job | Manual completion and actual duration/payment reconciliation | Implemented as a manual action that updates the existing Jobs event title and colour. Square Sandbox balance reconciliation is implemented separately from completion. |
| `LOST` | Unconfirmed lead closed | Operator reason/date and financial review | Implemented locally; isolated acceptance pending |
| `CANCELLED` | Confirmed booking called off | Operator reason/date, payment/calendar follow-up | Implemented locally; isolated acceptance pending |

`Pending`, `Deposit Paid`, and `Completed` are **source or external labels**, not additional canonical dashboard states. Map `Pending` to `NEW` only after confirming its meaning; map `Completed` to `DONE` only with a deliberate migration. `Deposit Paid` is a payment fact, not a job lifecycle state. The dashboard owns the first intake Status field for its transitions; the second Status field remains a separate automation field. Unknown source values must be surfaced for review rather than silently treated as `NEW`.

## Allowed transitions

| From → to | Current trigger | Required verification in target flow |
| --- | --- | --- |
| Intake → `NEW` | Booking form writes row | Automatic: valid unique Request ID and accepted booking payload |
| `NEW` → `DEPOSIT_SENT` | Current `Record Quote and Deposit` action | Operator approves the quote and manually sends the Square request; dashboard records the amounts/link but does not prove delivery. It first persists the edited schedule and operator note to the Jobs record; a schedule change also updates the intake row and existing lead event. The event stays on the lead calendar until confirmation. |
| `DEPOSIT_SENT` → `CONFIRMED` | `Mark Confirmed` button | Backend accepts only this source state, checks calendar availability, creates/reuses and persists the Jobs event, removes the matching lead event, then persists confirmation. UI requires a manual acceptance/payment/schedule attestation. |
| `CONFIRMED` → `DONE` | `Mark Done` button | Backend accepts only CONFIRMED and requires explicit positive actual duration. Payment reconciliation remains manual. |
| `NEW`/`DEPOSIT_SENT` → `LOST` | `Mark lead lost` | Save pending intent, remove lead and any staged Jobs event, persist reason and terminal history. |
| `CONFIRMED` → `CANCELLED` | `Cancel confirmed booking` | Save pending intent, remove Jobs event and any remaining lead event, preserve identities and financial evidence. |
| `LOST`/`CANCELLED` → same status | `Correct reason` | Append a reason correction; do not reactivate. A new booking requires a new Request ID through intake. |

The dashboard API and Apps Script validate transition source states. The interface also disables actions outside their supported states. Repeating an identical terminal transition is safe; a saved pending transition must be retried to finish Calendar and Sheet convergence. Confirmation is idempotent when the job and matching marked calendar event are already confirmed. See [M6 3.3](m6-terminal-workflow.md) for failure recovery and financial review.

## Square: operator attestations and Sandbox evidence

The operator saves quote/deposit details and manually presses `Mark Confirmed` or `Mark Done`. [Sandbox billing](m6-billing-verification.md) can create/resume one manually shared invoice, recover an existing matching invoice, and reconcile deposit/balance against actual Square payments. Signed webhooks trigger provider reconciliation. `squareBilling` contains this as-of evidence and its frozen intent; amounts cannot change after intent is saved. The legacy standalone lookup remains in `squareDepositEvidence` and is disabled once invoice billing starts. Neither changes or gates booking lifecycle or operator attestations (`depositPaid`, `depositSentAt`, `balanceCollected`). Production payment access remains disabled; customer communication is an approved manual handoff. Real Sandbox and messaging acceptance are pending. Square remains the financial source of truth.

The [M6 plan](milestone-6-plan.md) specifies verified Square payments and operator-initiated communication. The [roadmap](ROADMAP.md) assigns approved action automation to M9. Provider actions may use Square invoices/payment links and verified Square webhooks through a server endpoint. It must authenticate webhook signatures, correlate events by immutable Request ID and Square invoice/payment ID, handle retries idempotently, and store payment evidence separately from the lifecycle state. The quote agent may draft a recommendation, but operator approval remains a separate transition. Customer outbound messages require an explicit review/send step under the supplied quoting process.

## Calendar behavior and required transfer

The active test booking Apps Script creates an intake event in the **test service lead calendar** immediately after appending the `Sheet1` row. It writes the event ID to column Z, whose physical header currently says `Booking Calendar Event ID`. The observed event was `[NEW] JUNK — Sample Milestone 1 Verification` on Wednesday, November 4, 2026, 10:00–11:00 a.m. Toronto time, and Google Calendar identified its calendar as `Test Service Lead Calendar`. The event ID is present in Z. The script generates a fresh Request ID on each POST and has no retry deduplication.

The agreed lifecycle is: new requests live on the lead calendar; quote/deposit recording leaves them there and may update the proposed time on that same lead event; after the operator confirms acceptance/payment and schedule in the dashboard, the lead event is handed off to a new event in the **test service booking calendar**. The event on the booking calendar is then the scheduled-job event. Keep the historical lead and current Jobs event references distinct. The [data contract](data-contract.md#calendar-identity) describes the intake current pointer and dedicated lead field.

The checked-in dashboard Apps Script implements a retry-safe handoff. `confirmBooking_` creates or recovers a Jobs event by Request ID, persists `Jobs.calendarEventId`, then removes the verified lead event by `leadCalendarEventId` before saving `CONFIRMED`. Configure both `LEAD_CALENDAR_ID` and `JOBS_CALENDAR_ID`; source event descriptions must include the exact `Request ID: <id>` marker used by the booking intake script. If event creation, Sheet persistence, or lead-event removal fails, confirmation remains retryable and must not show success. The operator reported successful isolated handoff, near-simultaneous confirmation and the final focused status/identity checks.

M6 3.3 defines lost and cancellation paths. Event deletion and Sheet writes are independent operations, so retries and manual reconciliation remain necessary for some failures. The [final verification](milestones-4-5-final-verification.md) distinguishes isolated recovery and conflict checks from mock-only scenarios.

## Test-environment verification

See the [final verification report](milestones-4-5-final-verification.md) for the isolated results and the [testing guide](TESTING.md#manual-and-deployed-checks) for targeted regression and provider sandbox procedures. The Time Ticket Request ID allocation chain remains a separate end-to-end check.
