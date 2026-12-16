# Milestones 4–5 final verification

> Historical procedure and evidence. The [M6 release closeout](m6-acceptance-ledger.md) supersedes earlier pending statuses, unchecked items and next steps. Reuse affected procedures under [M6.5 acceptance](m6.5/ACCEPTANCE.md).

**Accepted source revision:** `4afbd47` on `feat/milestone-5-calendar-synchronization`
**Acceptance recorded:** December 7, 2026
**Recorded recommendation:** **READY TO MERGE** for the single-operator dashboard baseline. The accepted source was subsequently merged into `main` at `2e21819`. See the [roadmap](ROADMAP.md) for current status.

## Evidence and scope

The user reported the earlier isolated Google Sheets, Calendar, and Vercel tests passed, with discrepancies that were subsequently corrected. After deploying the final revision, the user reported **all five final focused acceptance checks PASS**. These are user-performed live results, not agent-performed live tests. The agent independently reran the local automated suite and production build before merge.

The five final checks cover duration and required-field validation; saving draft edits with quote recording; saving edits with confirmation and verifying current/historical calendar identity; saving edits with completion and verifying the existing DONE/green event; and rejecting a conflicting edit/transition then retrying at a free time. Earlier live passes are retained rather than requiring a full repeat.

## Milestone 4 — Operator booking management

| Requirement | Result | Evidence and limits |
| --- | --- | --- |
| Proposed date/time edits | **PASS — user live + local** | NEW and DEPOSIT_SENT edits passed; confirmed reschedules update the existing Jobs event and both Sheet rows. Past dates remain allowed with a Toronto-date warning. |
| Quote, deposit, notes, and derived balance | **PASS — user live + local** | Amounts and notes persist; deposit cannot exceed quote; balance is calculated. HTTPS link validation runs before quote-related saves. |
| Estimated and actual duration | **PASS — user live + local** | Editable estimate updates Sheet and event duration with conflict checking; zero/negative values are rejected. Positive actual duration is required for completion. Blank actual duration is permitted before completion. |
| Balance collected before/after completion | **PASS — user live + local** | Manual operator attestation persists without requiring DONE. No Square payment verification is implied. |
| Save current drafts before lifecycle actions | **PASS — user live** | Quote, confirmation, and completion save and read back current edits before attempting the transition. Save and transition are separate requests; a transition failure can leave verified edits saved. |
| Persistence across refresh | **PASS — user live + local** | Jobs and intake values were checked in focused acceptance; server/frontend readback detects unsuccessful persistence. |
| Contact links, sign-out/sign-in, validation, dialogs | **PASS — user report + local** | User reported contacts, dialogs, refresh and authentication working. Local tests cover malformed contacts, unauthorized requests, session expiry, and validation. No automated native-dialog or full mobile browser suite exists. |
| Lifecycle enforcement | **PASS — local + user live paths** | NEW → DEPOSIT_SENT → CONFIRMED → DONE. Server rejects invalid source states. Quote recording repeated after DEPOSIT_SENT is rejected; confirmed retries safely reuse the Jobs event. |
| Intake lifecycle status | **PASS — user focused acceptance + local** | First intake Status column is synchronized; duplicate automation Status remains separate. |
| Financial integrity | **PASS — scoped manual workflow** | Quote/deposit calculations and attested collection are tested. Square requests, delivery, payment verification, and reconciliation remain manual. |

## Milestone 5 — Calendar synchronization

| Requirement | Result | Evidence and limits |
| --- | --- | --- |
| Separate event identities and stable Request ID | **PASS — user live + local** | Intake current event pointer becomes Jobs event ID after confirmation. A dedicated historical lead field and Jobs.leadCalendarEventId preserve the source identity; fresh intake rows still fall back correctly. |
| Create/persist one Jobs event | **PASS — user live + local** | Correct date/time/duration and stored event ID survive reload. Lead event is no longer active after successful confirmation. |
| Cancelled lead event recovery | **PASS — user live + local** | Calendar API status distinguishes cancelled records from active events; stuck confirmation recovery passed. Ambiguous or failed API lookups fail closed. |
| Repeated/near-simultaneous confirmation | **PASS — user two-tab test + local retries** | One matching Jobs event remains. Two-tab success is a practical concurrency check, not a proof of every Google execution interleaving or a load test. |
| Partial Sheet-write recovery and duplicate markers | **PASS — mocked; NOT TESTED live fault injection** | Deterministic mocks cover failed/lost writes, foreign/missing IDs, duplicate Request ID markers, and recovery without duplicate creation. |
| Confirmed rescheduling and duration extensions | **PASS — user live + local** | Same Jobs event ID; intake and Jobs rows are synchronized; conflicts preserve the prior saved schedule/event. DONE jobs cannot be rescheduled. |
| Conflict alternatives | **PASS — user live + local** | Overlap rejected; suggested times checked for availability and selected manually. No suggestion is automatically booked. |
| Completed event appearance | **PASS — user focused acceptance + local** | Existing event ID retained; title begins DONE and color becomes green. Mock covers rollback of title/color after failed persistence. |
| Calendar/Sheet failures and rollback | **PASS — mocked; NOT TESTED live fault injection** | Simulated API/configuration/persistence failures fail visibly; rollback failures request manual reconciliation. Real service outages, permission revocation and network timeout experiments were not performed. |
| Toronto dates and DST boundaries | **PASS — local; NOT TESTED live DST boundaries** | Nonexistent/repeated local times rejected in mocks; actual deployment DST-boundary tests were not reported. |

## Final automated results

- `npm test`: **PASS — 58 passed, 0 failed**.
- `npm run build`: **PASS — Vite production build**.
- `git diff --check`: **PASS**.
- Dedicated lint/type-check: **NOT CONFIGURED**.
- Current working source includes the previous authentication, demo/live separation, validation, safe upstream error handling, and booking retrieval regressions in the test suite.

## Corrections completed during verification

- Corrected validation expressions and strengthened API/Apps Script trust boundaries.
- Fixed Pacific Sheet/Toronto wall-time conversion and date formatting.
- Persisted schedule, quote, notes, durations, and intake lifecycle fields with readback and compensation paths.
- Implemented Request ID event reconciliation, distinct historical/current IDs, cancelled-lead recovery, and confirmation retry behavior.
- Added conflict alternatives, safe rescheduling, estimated-duration conflict checks, and explicit rollback warnings.
- Added draft saves before transitions, inline validation/required hints, positive-duration checks, and past-date warnings.
- Added manual pre-completion balance collection and DONE event title/color changes.

## Accepted limits and follow-up

- Capacity is one non-overlapping event on the configured Jobs calendar. Crew/vehicle capacity, travel and business-hour policies are not modeled.
- Authentication is the accepted single-operator shared-passphrase setup; individual identities, roles and durable rate limiting remain future hardening.
- Google services and Sheet writes are not a single atomic transaction. Locks, identity reconciliation, readback and compensation reduce risk; service interruptions can still require manual reconciliation.
- Fault injection, live DST boundaries, exhaustive concurrency/load testing, and automated mobile/browser coverage remain unverified as noted above. They must not be described as live passes.
- Completion appearance rollback with Google's default event color still depends on real service behavior; only the normal completion appearance path was user-verified.
- No live-business Sheets, calendars, credentials or Apps Script deployment was promoted by this acceptance. Vercel's main deployment uses its own environment settings; merging source does not configure the business backend.

## Release decision

**READY TO MERGE** the milestone branch into main based on the user-reported isolated acceptance and passing local checks. No known discrepancy from the five final focused checks remains. This accepts the tested portfolio/single-operator baseline with the limitations above; it is not a certification of every production failure mode.
