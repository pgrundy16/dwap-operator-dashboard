# M0–M6 execution runbook

## Current acceptance checklist

| Batch | Result | Scope |
| --- | --- | --- |
| 0 | **PASS** | Original candidate, R1–R4, UI recovery, tests/builds, credential disposition, isolated deployment and operator source/manifest match. |
| 1 | **PASS** | Identity, initial saves, Sheet data, Calendar protection, Square freshness, demo and both authorization/validation boundaries. |
| 2 | **PASS** | Fixtures B/C/D, terminal lifecycle and pending-terminal billing protection. |
| 3 | **PASS** | Bilingual previews, eligibility, controlled handoff and communication history/retry. |
| 4 | **PASS for applicable checks** | Square Sandbox and automated coverage. Live scenarios unavailable in Sandbox remain **BLOCKED / unsupported**. |
| 5 | **PASS for applicable checks** | Recovery and contention. Deterministic tests cover injected failures and simulated locks. |
| 6 | **PASS** | Desktop/mobile, accessibility, load/empty/error/retry, persistence, filters, operational ownership, demo, sensitive-information review, Time Ticket disposition and financial/partial operations review. Final local suite **172/172** and both production builds passed. |

Evidence, prior observations and limits are in the [release ledger](m6-acceptance-ledger.md#december-16-2026--release-closeout). All acceptance batches have been reported complete.

## Merge gate

1. Record the exact release SHA, READY Preview IDs for dashboard and booking site, and dashboard/intake Apps Script versions. Reuse byte-equivalent deployments if their source correspondence is recorded. Exact Batch 0 Apps Script IDs were omitted from the report. The later READY Previews currently documented at `9d3ee67` do not pin the final release changes. Keep endpoint settings private.
2. Use the existing Sandbox and dashboard records to tie one genuine linked payment delivery to its saved webhook event and matching evidence after reload. Record any unsupported live scenario and the operator's disposition for using deterministic evidence. Reuse the operator's passed smoke and financial review evidence. Where exact revision correspondence is needed for the prior DST/colour observations, attach the existing record if available.
3. Open the M6 pull request with base `main` and head `codex/m6-square-billing`. If `main` is still at `86b37fe`, Git reports one merge conflict in `test-fixtures/booking-intake/Code.gs`. Preserve the M6 version, which already accepts custom test contacts and retains date/time and literal-write safeguards. Verify the combined tree and obtain operator merge approval after the evidence is recorded. Keep M6.5 separate.

## Historical acceptance procedures

The procedures and unchecked boxes below preserve earlier checkpoint context. The current checklist and merge gate above supersede their status.

## Batch 0 release candidate

Use synthetic data only. Keep secret values, script endpoint URLs, customer data and screenshots containing identifiers out of shared evidence.

1. **A28 before external acceptance.** Privately compare historical dashboard passphrase, dashboard API token, session signing secret, intake webhook credentials and applicable Square webhook signing key, relay token and Sandbox access token against rotation records. If retirement is uncertain, replace the affected values at both ends. Change the session signing secret to invalidate old cookies. Disable obsolete Preview URLs, Apps Script web deployments and webhook routes. Confirm superseded credentials and old sessions no longer grant access. Record date, scope and outcome only. Historical exposure alone does not establish unauthorized access.
2. **A02 and E01.** Push the verified M6 candidate only after the private credential review. Verify both dashboard and booking-site Vercel Previews show READY and the full candidate SHA. Publish new versioned isolated Apps Script deployments for the dashboard and intake. Check the dashboard API points to the dashboard deployment, the test Supabase function to the intake deployment and the Sandbox webhook to the matching Preview. Confirm the synthetic workbook, distinct lead and Jobs calendars, Toronto timezone, Sandbox location, controlled messaging destinations and unauthenticated jobs 401.
3. **E06.** In Manage deployments identify each active version and match its versioned source in Project History or a private version-specific export. Compare dashboard `apps-script/{Code.gs,Billing.gs,appsscript.json}` and intake `test-fixtures/booking-intake/{Code.gs,appsscript.json}` against that commit. Check the manifest scopes, timezone, runtime and enabled services. Check for extra active source files. An editor draft or version number alone is insufficient.
4. **Targeted smoke checks.** Use two synthetic intake records with the same display Job ID and distinct Request IDs. Edit one, refresh and verify the selected record, other row, history and financial cells. On disposable copies verify missing and duplicate IDs block writes. Submit and edit benign text such as `=1+2`, `+15550100`, `00123` and a leading apostrophe. Compare `getValues()` and `getFormulas()` on both Sheets. Expect exact text, empty formula metadata for text, unchanged sentinel formulas and unowned columns, numeric amounts and correct date/time types. Confirm Y, Z and AD are Request ID, Booking Calendar Event ID and Lead Source.
5. **Calendar and recovery.** Include marker-like lines in synthetic notes. Verify lead rescheduling, transfer, retry, Jobs rescheduling and cancellation only affect the intended event. Verify ambiguous headers stop the action. Repeat the prior lost-response UI check for a saved job and communication outcome. Only matching readback should clear errors. Recheck the linked Sandbox payment and refund. Stale and equal-time conflicts are exercised locally without altering provider timestamps.
6. **Record results.** Return the full SHA, both Preview deployment IDs, both active Apps Script versions, source and manifest match per project, endpoint match, isolation, A28 disposition and individual smoke results. Stop on mismatches. Do not merge main.

## Batch 1 follow-up on the isolated candidate

1. **Missing Request ID.** After deploying matching dashboard Preview and Apps Script revisions, use two disposable synthetic bookings. Save the original Request ID for one, clear that cell on the intake Sheet, and refresh. The other booking should remain visible and the dashboard should show the skipped-row warning and disable write controls. Restore the exact original ID and refresh. The warning should clear and write controls should return. Repeat for a Jobs row if exercising both paths externally. The automated regression covers both tabs.
2. **Actual Sheet types.** Use the existing synthetic intake and Jobs rows containing the literal samples from Batch 0. From the isolated Apps Script editor read the relevant ranges with `getValues()` and `getFormulas()`. Compare the values privately with the submitted strings. For each text sample require strict equality and an empty formula string. For quote, deposit and balance cells require `typeof value === "number"` and the expected amounts. Compare preferred date/time with the exact expected wall time using `normalizeSpreadsheetDateCell_` and the workbook timezone. Record the raw type as well. Intake cells formatted for dates and times can return valid Date objects, while dashboard-written schedule values can be date/time strings. For Jobs, compare the saved schedule and timestamp strings to the expected values for the synthetic row. Record pass/fail and types only.

## Batch 6 · Historical targeted sign-off checklist

The [December 16 ledger](m6-acceptance-ledger.md#december-16-2026--release-closeout) records the operator's Batch 6 report and the new local results. Reuse any existing evidence that shows the exact observation. Keep all checks on isolated synthetic resources. Record pass/fail and omit private identifiers, URLs and credentials from shared evidence.

1. **Match the release candidate (A02, E01, E06).** Record the M6 SHA, both READY Preview IDs and both active Apps Script versions. Follow the [Batch 0 source and routing checks](#batch-0-release-candidate) against all five script/manifest files. Reuse byte-equivalent booking-site/intake deployments with the equivalence recorded. Verify a signed-out Jobs request returns 401. The operator completed A28's private review; no need to repeat it.
2. **Resolve Square evidence (A09, A10, A18, A22, A30).** Use Square's existing delivery log first. For one genuine linked Sandbox payment, confirm successful delivery and one stored event with expected funds and outcomes after reload, before pressing manual Reconcile. Use the stored event to distinguish automatic and manual reconciliation if both happened. If an earlier 504 is available, compare its ID to the successful retry. For M6-D or an equivalent isolated fixture, open Closed → booking → Square Sandbox billing → Reconcile Square payments after the Square refund. Confirm CANCELLED, the same Request ID, refunded amount, net card funds and `REFUND_REVIEW` after reload. A linked non-card payment, if Sandbox exposes one, should leave card funds unchanged and require review. Use the [billing workflow](m6-billing-verification.md#batch-6-refunds-and-cash) for manual exceptions. For a DONE booking beyond the list retention period, inspect its synthetic Jobs billing cell after the signed refund event; Closed does not retrieve archived rows.
3. **Smoke the changed paths (R1–R2, A10, A12–A15, A20/A24/A26).** Reuse recorded results for unchanged cases. With the matching candidate, open one French mail draft and confirm its localized subject. For the changed readback success path, approve one synthetic draft and reload its pending status, record the manual outcome, then reload again. Verify one terminal result and its reason through the corrected readback. Use the [Batch 1 follow-up](#batch-1-follow-up-on-the-isolated-candidate) for any remaining deployed R1/R2 evidence, and use the same quote-frozen booking to confirm an allowed notes edit. On a disposable isolated booking, check Toronto spring-gap 02:30 and fall-repeat 01:30 return their specific errors before either Sheet or Calendar changes, then save an ordinary time. For inherited-colour rollback, use a disposable copy only. After confirmation, place a temporary status formula `="CONFIRMED"` in the copied intake Status cell, attempt completion, and confirm the original Calendar title/colour and both statuses survive. Restore the literal and confirm a retry reaches DONE on the same event. Local fault evidence covers explicit colour, denied dependencies and lock contention.
4. **Close the exceptions and approve (A25, A29–A31).** Record whether you accept deterministic evidence for Sandbox-declined/partial checkout, exact replay, older delivery, forced retry or provider permissions where unsupported. Keep unsupported cases labelled accordingly. Confirm owner/disposition for outstanding invoices, refund or cash exceptions, unresolved terminal operations and pending or ambiguous communications. Approve the M6.5 deferral of the known narrow-screen and keyboard limitations if desktop is adequate for this release. Record your final approval after the evidence matches the candidate.

## Historical environment acceptance — December 8, 2026


On December 8, 2026, the operator confirmed PASS for all environment checks below. Unrestricted public-link access is explicitly accepted for this synthetic-only workbook. No sharing change is required.

Verified candidate Previews:
- Booking form: https://dwap-operator-dashboard-h1qsjj9vs-p-hlo.vercel.app
- Dashboard: https://dwap-operator-dashboard-mgxp-inuq6ddyc-p-hlo.vercel.app
- Test Apps Script: https://script.google.com/home/projects/1CvWW1rT3Ak_Vc3wPQHr2OvgbbgjlDFe7h-o7PDAUcbY8pRPMVw4XskCK/settings
- Test workbook: https://docs.google.com/spreadsheets/d/1pgFbZDT0StJYN0jz87NY3Pzh5nUTSN9C/edit

Confirmed: both Previews' deployed commit; active isolated Apps Script Version 13 and endpoint; isolated workbook, lead/Jobs calendars and permissions; synthetic-only workbook contents and accepted sharing; Toronto timezone; Square Sandbox merchant/location and isolated webhook with paired credentials; controlled email/Quo destinations, approved sender/contact, communication preferences and required wording; and baseline synthetic rows/events/provider resources/communication history. Workbook UI's Excel-format label is not by itself a failure. Existing authenticated deployed Jobs read succeeded. No resource conversion or repointing is required absent a demonstrated runtime failure.

Independent source-equivalence gap: Vercel API confirms the two Preview deployments are READY at candidate `c69a75d27f9212f534cc4e46fdb7d2921f76e59d`. Version 13 and its endpoint are operator-confirmed, but available direct tools do not expose the active Apps Script source or the masked Vercel endpoint value. Compare deployed `Code.gs`, `Billing.gs`, `appsscript.json` and endpoint to the candidate when a source export/API is available. Do not share token or URL credential values.

## Evidence reuse decision

Keep M4–M5 historical user-reported passes; no need to repeat their normal quote, identity, reschedule, completion or sign-in scenarios independently. Include them once in the new full lifecycle because the backend deployment and workbook correspondence have not been certified. Failure/DST/default-colour/permission tests never had deployed passes and remain outstanding. Comparing `9f0515a` to `c69a75d` shows unchanged Square webhook gateway but changed billing eligibility for terminal status and pending-terminal guards. Preserve reported normal billing/refund/remittance/NOT_REQUIRED results as historical revision-unmatched evidence; newly test terminal reconciliation and pending-terminal exclusion. Exact historical Square deployment identity is still unknown; do not label those current-candidate passes. Communication and terminal workflows have no prior live acceptance.

The following coverage inventory remains pending. It is not an instruction to execute all items manually: agent verifies available state after each batch, and prepares subsequent exact clicks only after the environment gate passes. No production resources may be accessed.

## Batch 1 supported lifecycle sequence and message inventory

Use separate fresh synthetic Request IDs for each branch. The normal path is `NEW` → `DEPOSIT_SENT` → `CONFIRMED` → `DONE`. From `NEW` or `DEPOSIT_SENT`, the supported terminal branch is `LOST`; from `CONFIRMED`, the supported terminal branch is `CANCELLED`. `LOST` and `CANCELLED` are terminal; only a reason correction is allowed at the same terminal status. A returning customer must enter through intake with a new Request ID. Square reconciliation can continue for an associated invoice after terminal status; it does not reopen the job. Payments/refunds remain manual Sandbox actions, and neither terminal action automatically refunds, cancels an invoice, or messages a customer.

The confirmation path transfers the booking from its lead-calendar event to one Jobs-calendar event; retain distinct event identities. Completion changes the existing Jobs event. LOST releases lead-calendar capacity; CANCELLED releases Jobs-calendar capacity. At each transition, refresh and compare dashboard, intake row, Jobs row, Calendar and Square by Request ID.

The six supported manual message types and status gates are:

| Message type | Allowed status | Preview fields to inspect |
| --- | --- | --- |
| `QUOTE_DEPOSIT` | `DEPOSIT_SENT`, `CONFIRMED` | Quote, deposit, expected balance, payment link |
| `CONFIRMATION` | `CONFIRMED` | Toronto appointment date/time, Request ID |
| `RESCHEDULE` | `CONFIRMED` | Updated Toronto appointment date/time, Request ID |
| `COMPLETION_BALANCE` | `DONE` | Recorded balance and payment link if present |
| `CANCELLATION` | `CANCELLED` | Request ID and separate refund follow-up wording |
| `LOST_CLOSURE` | `LOST` | Request ID and recontact wording |

Each type supports English and French, via controlled test email or Quo manual copy. Check recipient, facts, contact preference/permission, approved business contact details and required unsubscribe/footer wording before external send. Approval persists as `PENDING_EXTERNAL`; no message is sent automatically. `SENT` records operator attestation, not provider-verified delivery. Check and record actual external delivery separately where available.

## Batch 1 results — operator reported

The operator reports the M6-TEST-A lifecycle through DONE passed, including intake row/lead event creation, permitted edit persistence, $200 quote/$50 deposit, one durable invoice and payment link, $50/$150 invoice schedule, actual $50 deposit and $150 balance evidence, one approved and manually sent email, confirmation/calendar transfer, reschedule/duration update, completion, and refreshed cross-system comparison. The Request ID is retained privately. Detailed criterion mapping and limits are in the [acceptance ledger](m6-acceptance-ledger.md).

The two-tab operations were manual close-together attempts; they do not prove simultaneous server execution. Reported errors occurred after state persisted. One communication error explicitly says the outcome was already recorded or missing, consistent with the Apps Script duplicate outcome guard. The job-cycle error was reported with a blank message, so its specific server response and exact action are unknown. Local UI recovery now reloads persisted state after errors and clears the error only when the requested outcome is verified; it otherwise keeps a readable error and refreshed state. No deployed behavior is claimed for this local fix.

Batch 1 does not supply observations for declined/partial payments, webhook replay/recovery, quote locking after invoice intent, terminal LOST/CANCELLED paths and their messages, Quo handoff, failed-message retry, invalid/denied boundary requests, or responsive/accessibility checks. Two-tab technical contention remains Batch 5.

Use isolated Vercel Preview, Apps Script, workbook, lead/Jobs calendars, Square Sandbox and test-controlled email/Quo destinations. Use synthetic customer data only. Record PASS, FAIL or BLOCKED, test date, Request ID privately, and deployed Vercel/Apps Script revisions. Never put credentials, real contact/payment details or raw provider payloads into shared evidence. **Do not repeat checks marked already reported below** unless the deployed revision changed or the original result is contradicted.

## Already reported; do not repeat

- **M4–M5 baseline:** operator reported the final five focused acceptance checks PASS on revision `4afbd47`, and the accepted baseline merged to main at `2e21819`. The final verification also records reported live passes for quote/deposit edits, persistence, confirmation/completion, calendar identities, rescheduling/duration, conflicts, two-tab confirmation, contact links and authentication. See [historical evidence](milestones-4-5-final-verification.md).
- **M6 3.1 subset:** operator reported Square Sandbox invoice creation and expired-attempt recovery; refund/net outstanding behavior; Square cancellation state; external remittance reconciliation semantics; and zero/full-deposit `NOT_REQUIRED` boundaries. Match these to deployed revisions before relying on them. Exact revision/scenario records were not supplied.

## Setup and revision record

- [x] Identify isolated Preview URL, Apps Script deployment and test workbook/calendar IDs privately. Confirm no production integration is connected. — operator confirmed in environment acceptance.
- [ ] Deploy one matching reviewed source revision (`api`, `Code.gs`, `Billing.gs`, manifest and frontend); record Vercel deployment and Apps Script version IDs. — Vercel candidate SHA is confirmed; active Apps Script Version 13 source equivalence is still blocked at E06.
- [x] Confirm Sandbox merchant/location and webhook URL/token pairing. Confirm test-controlled email and Quo destinations, consent/preference source, approved sender/contact and any required unsubscribe wording before a test send. — operator confirmed in environment acceptance.
- [x] Capture baseline synthetic row/status, lead and Jobs event IDs, Square resource counts, communication history and both calendars before exercising writes. — operator confirmed in environment acceptance.

## M0–M3 intake and protection — outstanding only

- [x] From the isolated synthetic booking form, submit one booking. Compare returned Request ID, one intake row, one lead event and dashboard `NEW` state. Verify the complete deployed form → configured intake service → Sheet → dashboard path. — Batch 1 operator report; Request ID is retained privately.
- [ ] Confirm the demo route makes no jobs/session calls and all mutation controls remain disabled. No real customer/employee data or secrets appear in repository changes, shared logs or screenshots. Historical credential rotation/revocation and deployment retirement remain an M0 owner check only if still applicable.

## M6 3.1 billing and payment verification — reported subset excluded

- [x] On a fresh synthetic `DEPOSIT_SENT` request, approve invoice creation; repeat from two tabs. Verify one Square customer/order/invoice/link per Request ID, durable IDs after refresh and no lifecycle/Calendar/operator-flag changes. — Batch 1 observed one durable resource set; manual tab attempts do not prove server concurrency.
- [ ] Verify invoice schedule and card evidence through deposit-only then balance paid. Attempt a declined card and partial payment if supported; neither may overstate verified funds. Any supported state lacking prior evidence stays untested. — deposit and balance path PASS in Batch 1; only declined/partial cases remain if supported.
- [ ] Confirm one genuine Sandbox event for a linked payment returns `200` and reconciles evidence automatically. Invoice delivery `200` is operator-reported. For a payment that returned `504`, look for a `200` on the same event ID and check the saved evidence after reload. If manual reconciliation already ran, verify the saved webhook event ID as evidence of webhook processing. Signed duplicate, older-event and retry recovery cases pass locally. If Square replay is unavailable, skip the live replay and record **BLOCKED / unsupported** with the local result.
- [ ] On the deployed dashboard verify frozen quote/deposit controls and an allowed notes edit. Authenticated quote/deposit denials and notes persistence pass locally both with intent only and with a published invoice. For an archived DONE request, verify the linked refund webhook against the saved Jobs billing cell if prior evidence is missing.
- [ ] Compare Square, Jobs evidence, intake row, dashboard and Calendar after refresh. Confirm provider failures, uncertain saves and invalid/denied requests show no false success or unintended side effects. — normal path comparison PASS in Batch 1; failure/denied cases remain.

## M6 3.2 manually approved communication — no live result reported

- [ ] For each supported status-appropriate message type, preview English and French content. Check recipient/destination, date/time, amounts and payment link. Check approved sender/contact and any legally required content under the owner-approved policy. — Batch 1 PASS for types eligible on the DONE path; cancellation and lost closure remain for their terminal paths.
- [ ] Approve one test-controlled email and one Quo message; verify approval persists as pending before opening/copying, and neither sends automatically. Send manually and mark the outcome. Compare external conversation/delivery evidence to dashboard history without recording private content in shared notes. — email PASS; one Quo observation remains.
- [ ] Repeat approval in two tabs; confirm duplicate is blocked. Reload a pending item and inspect external account before resolving. Exercise a confirmed failed delivery, record FAILED, retry once, and record the final outcome. Confirm sent or pending entries cannot be resent as duplicates. — Batch 1 observed duplicate outcome rejection, not duplicate approval; reload/pending and FAILED retry observations remain. Server contention is Batch 5.
- [ ] Check cancellation and lost-lead closure messages only after their respective terminal state. Confirm `SENT` is an operator attestation; record actual provider delivery separately if the provider exposes it.

## M6 3.3 LOST/CANCELLED terminal workflow — no live result reported

- [ ] Close a fresh `NEW` lead and a `DEPOSIT_SENT` lead as LOST with allowed reasons. Verify lead-calendar capacity is released, first intake Status and Jobs status converge, and Request ID, event identity, reason/timestamp, financial evidence and reportable row remain after refresh.
- [ ] On a separate confirmed request, cancel it. Verify Jobs event is removed and the slot becomes available, both Sheet statuses converge, event IDs and billing/payment evidence remain, and no refund or message is initiated automatically.
- [ ] Confirm existing Square invoices and payments remain reconcilable after terminal status. Perform any required provider cancellation/refund only in Sandbox, then reconcile by Request ID and verify resulting evidence.
- [ ] Correct a terminal reason and verify an appended history item without reactivation. Try confirm/edit/completion or a different terminal transition after LOST/CANCELLED; all invalid reactivation must be rejected. A returning customer requires a fresh intake Request ID.
- [ ] With isolated fault injection, fail Calendar deletion, tombstone lookup, Jobs save/readback and intake status write at supported stages. Verify pending intent remains; retry the identical transition and confirm convergence without duplicate/missing events or lost history. Include a staged Jobs event left by interrupted confirmation before marking LOST.

## M6 3.4 full-path regression and recovery

- [x] Trace one new synthetic Request ID through intake, editing, quote/deposit, manual message approval, Square verification, confirmation, calendar transfer, reschedule/duration change, completion, balance reconciliation and communication history. Refresh between stages and compare all systems by Request ID. — Batch 1 operator report; separate terminal paths remain below.
- [ ] Trace separate synthetic requests through LOST and CANCELLED, including applicable provider refund/payment reconciliation and optional manual customer communication.
- [ ] Exercise unauthenticated, expired-session, foreign-origin, malformed and extra-field requests at the Vercel boundary; exercise invalid token/fields directly at Apps Script. Confirm no provider, Sheet, Calendar or messaging side effects.
- [ ] Exercise repeated actions and two-tab contention for confirmation, billing, reconciliation, communication approval and terminal transition. Verify one external action per idempotency boundary and clear recovery after ambiguous responses. — Batch 1 captured manual close-together tab attempts only; true server contention and ambiguous-response coverage remain Batch 5.
- [ ] Check desktop, approximately 375px mobile, keyboard/focus/dialog behavior, loading/error/retry, reload persistence, filter/metrics, and no false success on failed operation. Demo remains synthetic/read-only.

## Previous milestones still open

- [ ] Exercise M4–M5 live fault injection for a Sheet/Calendar failure and recovery, DST gap/repeated-hour behavior, default event-colour rollback, missing/denied service permissions and any mobile/UI cases not covered by reported acceptance. These were explicitly mock-only or unreported in the accepted baseline; do not redo the reported normal flows.
- [ ] Confirm M1 production workbook/Time Ticket field mapping and Request ID allocation behavior if that integration is in scope for M6 release. M6 implementation does not certify Time Ticket dispatch behavior.
- [ ] Review applicable M0 full-history exposure/credential rotation and old deployment retirement only where the repository owner still has unresolved exposure. Do not infer that historical secrets are safe from current-file scans alone.

## Closeout record

- [ ] Enter a PASS/FAIL/BLOCKED result for each applicable unchecked item, with test date and exact deployed revisions. Mark unsupported provider states BLOCKED/unsupported rather than passed.
- [ ] Confirm no unresolved failure, ambiguous partial state or unreviewed financial obligation. Record any approved exception and owner.
- [ ] Consolidate results in [handoff](HANDOFF.md). Only after M6 acceptance, proceed to M6.5 hardening; main merge remains subject to the repository's required operator acceptance gate.
