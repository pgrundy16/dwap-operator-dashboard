# Outstanding manual acceptance: M0–M6

Use isolated Vercel Preview, Apps Script, workbook, lead/Jobs calendars, Square Sandbox and test-controlled email/Quo destinations. Use synthetic customer data only. Record PASS, FAIL or BLOCKED, test date, Request ID privately, and deployed Vercel/Apps Script revisions. Never put credentials, real contact/payment details or raw provider payloads into shared evidence. **Do not repeat checks marked already reported below** unless the deployed revision changed or the original result is contradicted.

## Already reported; do not repeat

- **M4–M5 baseline:** operator reported the final five focused acceptance checks PASS on revision `4afbd47`, and the accepted baseline merged to main at `2e21819`. The final verification also records reported live passes for quote/deposit edits, persistence, confirmation/completion, calendar identities, rescheduling/duration, conflicts, two-tab confirmation, contact links and authentication. See [historical evidence](milestones-4-5-final-verification.md).
- **M6 3.1 subset:** operator reported Square Sandbox invoice creation and expired-attempt recovery; refund/net outstanding behavior; Square cancellation state; external remittance reconciliation semantics; and zero/full-deposit `NOT_REQUIRED` boundaries. Match these to deployed revisions before relying on them. Exact revision/scenario records were not supplied.

## Setup and revision record

- [ ] Identify isolated Preview URL, Apps Script deployment and test workbook/calendar IDs privately. Confirm no production integration is connected.
- [ ] Deploy one matching reviewed source revision (`api`, `Code.gs`, `Billing.gs`, manifest and frontend); record Vercel deployment and Apps Script version IDs.
- [ ] Confirm Sandbox merchant/location and webhook URL/token pairing. Confirm test-controlled email and Quo destinations, consent/preference source, approved sender/contact and any required unsubscribe wording before a test send.
- [ ] Capture baseline synthetic row/status, lead and Jobs event IDs, Square resource counts, communication history and both calendars before exercising writes.

## M0–M3 intake and protection — outstanding only

- [ ] From the isolated synthetic booking form, submit one booking. Compare returned Request ID, one intake row, one lead event and dashboard `NEW` state. Verify the complete deployed form → configured intake service → Sheet → dashboard path. Prior observed lead-intake evidence alone does not certify the current deployed chain.
- [ ] Confirm the demo route makes no jobs/session calls and all mutation controls remain disabled. No real customer/employee data or secrets appear in repository changes, shared logs or screenshots. Historical credential rotation/revocation and deployment retirement remain an M0 owner check only if still applicable.

## M6 3.1 billing and payment verification — reported subset excluded

- [ ] On a fresh synthetic `DEPOSIT_SENT` request, approve invoice creation; repeat from two tabs. Verify one Square customer/order/invoice/link per Request ID, durable IDs after refresh and no lifecycle/Calendar/operator-flag changes.
- [ ] Verify invoice schedule and card evidence through deposit-only then balance paid. Attempt a declined card and partial payment if supported; neither may overstate verified funds. Any supported state lacking prior evidence stays untested.
- [ ] Deliver a genuine Sandbox webhook, replay the same event, then deliver an older event after newer state. Confirm dedupe and current-state reconciliation. Exercise a retryable webhook failure and recovery using the same event ID. Do not repeat reported cancellation/refund/remittance outcomes if the same deployed revision is confirmed.
- [ ] With a frozen invoice intent, try quote/deposit edits through the dashboard and authenticated server boundary. Confirm both reject changes. Verify permitted nonfinancial edits. Reconcile a late refund on an archived DONE request if not covered by the reported refund run.
- [ ] Compare Square, Jobs evidence, intake row, dashboard and Calendar after refresh. Confirm provider failures, uncertain saves and invalid/denied requests show no false success or unintended side effects.

## M6 3.2 manually approved communication — no live result reported

- [ ] For each supported status-appropriate message type, preview English and French content. Check recipient/destination, date/time, amounts and payment link. Check approved sender/contact and any legally required content under the owner-approved policy.
- [ ] Approve one test-controlled email and one Quo message; verify approval persists as pending before opening/copying, and neither sends automatically. Send manually and mark the outcome. Compare external conversation/delivery evidence to dashboard history without recording private content in shared notes.
- [ ] Repeat approval in two tabs; confirm duplicate is blocked. Reload a pending item and inspect external account before resolving. Exercise a confirmed failed delivery, record FAILED, retry once, and record the final outcome. Confirm sent or pending entries cannot be resent as duplicates.
- [ ] Check cancellation and lost-lead closure messages only after their respective terminal state. Confirm `SENT` is an operator attestation; record actual provider delivery separately if the provider exposes it.

## M6 3.3 LOST/CANCELLED terminal workflow — no live result reported

- [ ] Close a fresh `NEW` lead and a `DEPOSIT_SENT` lead as LOST with allowed reasons. Verify lead-calendar capacity is released, first intake Status and Jobs status converge, and Request ID, event identity, reason/timestamp, financial evidence and reportable row remain after refresh.
- [ ] On a separate confirmed request, cancel it. Verify Jobs event is removed and the slot becomes available, both Sheet statuses converge, event IDs and billing/payment evidence remain, and no refund or message is initiated automatically.
- [ ] Confirm existing Square invoices and payments remain reconcilable after terminal status. Perform any required provider cancellation/refund only in Sandbox, then reconcile by Request ID and verify resulting evidence.
- [ ] Correct a terminal reason and verify an appended history item without reactivation. Try confirm/edit/completion or a different terminal transition after LOST/CANCELLED; all invalid reactivation must be rejected. A returning customer requires a fresh intake Request ID.
- [ ] With isolated fault injection, fail Calendar deletion, tombstone lookup, Jobs save/readback and intake status write at supported stages. Verify pending intent remains; retry the identical transition and confirm convergence without duplicate/missing events or lost history. Include a staged Jobs event left by interrupted confirmation before marking LOST.

## M6 3.4 full-path regression and recovery

- [ ] Trace one new synthetic Request ID through intake, editing, quote/deposit, manual message approval, Square verification, confirmation, calendar transfer, reschedule/duration change, completion, balance reconciliation and communication history. Refresh between stages and compare all systems by Request ID.
- [ ] Trace separate synthetic requests through LOST and CANCELLED, including applicable provider refund/payment reconciliation and optional manual customer communication.
- [ ] Exercise unauthenticated, expired-session, foreign-origin, malformed and extra-field requests at the Vercel boundary; exercise invalid token/fields directly at Apps Script. Confirm no provider, Sheet, Calendar or messaging side effects.
- [ ] Exercise repeated actions and two-tab contention for confirmation, billing, reconciliation, communication approval and terminal transition. Verify one external action per idempotency boundary and clear recovery after ambiguous responses.
- [ ] Check desktop, approximately 375px mobile, keyboard/focus/dialog behavior, loading/error/retry, reload persistence, filter/metrics, and no false success on failed operation. Demo remains synthetic/read-only.

## Previous milestones still open

- [ ] Exercise M4–M5 live fault injection for a Sheet/Calendar failure and recovery, DST gap/repeated-hour behavior, default event-colour rollback, missing/denied service permissions and any mobile/UI cases not covered by reported acceptance. These were explicitly mock-only or unreported in the accepted baseline; do not redo the reported normal flows.
- [ ] Confirm M1 production workbook/Time Ticket field mapping and Request ID allocation behavior if that integration is in scope for M6 release. M6 implementation does not certify Time Ticket dispatch behavior.
- [ ] Review applicable M0 full-history exposure/credential rotation and old deployment retirement only where the repository owner still has unresolved exposure. Do not infer that historical secrets are safe from current-file scans alone.

## Closeout record

- [ ] Enter a PASS/FAIL/BLOCKED result for each applicable unchecked item, with test date and exact deployed revisions. Mark unsupported provider states BLOCKED/unsupported rather than passed.
- [ ] Confirm no unresolved failure, ambiguous partial state or unreviewed financial obligation. Record any approved exception and owner.
- [ ] Consolidate results in [handoff](HANDOFF.md). Only after M6 acceptance, proceed to M6.5 hardening; main merge remains subject to the repository's required operator acceptance gate.
