# DWAP Dashboard architecture

## Systems and ownership

```text
Customer booking site → Supabase booking function → intake Apps Script
                                                    ├─ Sheet1 (booking and Request ID)
                                                    └─ Lead calendar
Dashboard React/Vite → Vercel /api/session and /api/jobs → dashboard Apps Script
                                                          ├─ Sheet1 + Jobs (operator state)
                                                          └─ Lead and Jobs calendars
Employee Time Ticket → its own Vercel API and Apps Script → read booking data
                                                           → write labour workbook
Operator → Square (payments)
```

- The customer website owns intake. Its booking client calls Supabase, which forwards accepted submissions to the intake Apps Script. This repository contains [isolated site, Edge Function, intake script, and workbook fixtures](../test-fixtures/README.md). They represent the test path. One synthetic intake-to-lead request was previously observed. The [isolated form](../test-fixtures/booking-site/src/App.jsx), [Edge Function](../test-fixtures/supabase-booking/index.ts) and [intake Apps Script](../test-fixtures/booking-intake/Code.gs) are the local entry points. The test Edge Function was source-checked only. The production website-to-dashboard path remains unverified.
- The dashboard owns the operator workflow. It joins `Sheet1` and `Jobs` by immutable Request ID, with a legacy display Job ID fallback in the Apps Script. Jobs stores operator data. Lifecycle and relevant schedule changes write back to the matching intake row. Job ID is for display. Use the [data contract](data-contract.md) for mappings and the [lifecycle spec](job-lifecycle.md) for transitions and payment semantics.
- [Time Ticket](https://github.com/pgrundy16/dwap-time-ticket) runs independently. Its Apps Script reads booking data and writes raw employee time and rounded allocations into a separate labour workbook. Request ID is the cross-system join key. Current lookups are date-based, with confirmation and employee assignment filtering planned. Time Ticket has its own employee identity release blocker and does not write dashboard status or payment data.
- Square remains the payment authority. Sandbox billing across `Billing.gs`, `SquareService.gs` and `PaymentService.gs` creates/resumes a customer/order/invoice with stable Request ID keys and persisted frozen intent, then reconciles invoice/order/actual card payments into a separate Jobs JSON cell. `api/square-webhook.js` verifies raw-byte signatures and merchant before forwarding lookup IDs with a distinct webhook token. Apps Script authenticates again and re-reads Square; successful readback precedes acknowledgement/deduplication. No billing action writes lifecycle or Calendar state. The legacy standalone deposit snapshot remains separate. Production payment access is disabled; real Sandbox acceptance and all external configuration/deployment/testing belong to the operator.
- Manual customer communication uses the same authenticated gateway and Apps Script validation. A locked, read-back Jobs JSON ledger stores approval/outcome metadata under Request ID. The browser previews English/French text and only exposes copy/email draft controls after approval. The operator sends through existing email or Quo; neither provider is called by the dashboard. `SENT` is an operator attestation, not delivery evidence.
- Lost/cancelled transitions stage a read-back Jobs intent under the script lock, remove matching Calendar events and verify tombstones, then persist terminal status in intake and Jobs. Retries finish partial transitions; historical IDs, reasons and financial evidence remain. Square reconciliation continues for existing payments/invoices while new billing creation is blocked.

## Planned M6.5 boundaries

The [source assessment](m6.5/INVENTORY.md#architecture-and-preservation-rules) defines the proposed React, gateway, Apps Script and provider responsibilities, migration sequence and regression gates. The deployed topology remains separately versioned.

## Entry points

| Path | Responsibility and symbols |
| --- | --- |
| [`src/main.jsx`](../src/main.jsx), [`src/App.jsx`](../src/App.jsx) | React entry and orchestration for session, job loading, selection, draft edits, refresh, and lifecycle actions. `reloadAndVerifyJob` reads back persisted values. `?demo=1` uses synthetic records and simulates changes in memory. |
| [`src/components/`](../src/components/) | `LoginGate`, `JobDetail`, cards and status presentation. `JobDetail` owns field-level feedback and delegates saves and transitions to `App`. |
| [`src/lib/`](../src/lib/) | `api.js` wraps same-origin requests and normalizes jobs. `jobMetrics.js`, `formatters.js`, `contactLinks.js`, and `demoJobs.js` own metrics, Toronto/CAD display, safe contact links, and synthetic data. |
| [`api/session.js`](../api/session.js), [`server/auth.js`](../server/auth.js) | Login, session status, logout, origin checks, cookie signing and verification, and private response headers. |
| [`api/jobs.js`](../api/jobs.js) | Authenticated reads and allowlisted writes, `validateActionPayload`, Apps Script URL validation, timeout, and sanitized upstream errors. |
| [`apps-script/*.gs`](../apps-script/), [manifest](../apps-script/appsscript.json) | Standalone Apps Script V8, one global scope. Router (`doGet`, `doPost`), Auth, Validation and Config sit at the edge. JobRepository and BookingRepository own Sheet reads and writes. CalendarService owns provider calls. JobLifecycle owns `updateBooking_`, `confirmBooking_`, `completeJob_`, `updateJobForDeposit_` and terminal transitions under the script lock. CommunicationService, PaymentService, SquareService and Billing own message approval, standalone deposit evidence, Square transport and invoice workflow. See the [module map](m6.5/BACKEND.md#implemented-module-map). |

## Trust, time, and consistency

- The browser sends an HTTP-only, SameSite Strict, HMAC-signed cookie scoped to `/api`, valid for 12 hours and Secure in production. Mutations require an origin-host check. The gateway sends its independent token in POST JSON to the allowlisted Apps Script deployment. Apps Script rejects GET and validates its token and action payload. See [setup](../README.md) and the [hardening plan](hardening-plan.md#security-audit-remediation).
- Sheets are the dashboard's persistence layer. The Apps Script interprets native date/time cells in the Sheet's timezone and applies `America/Toronto` for scheduling. Confirmation serializes with a script lock, stages a matching Jobs event ID, removes the verified lead event, then persists confirmation. The Calendar advanced service distinguishes active lead events from cancelled entries. Retries reconcile by Request ID, and schedule and completion writes use readback and compensation. Sheet and Calendar writes can still require manual reconciliation.
- Any overlapping event on the configured Jobs calendar blocks the slot. Alternatives are nearby calendar-free slots. Advanced resource scheduling, booking intake deduplication, identity and abuse controls, modularity, typing, observability, and release automation are tracked in the [roadmap](ROADMAP.md) and [hardening plan](hardening-plan.md).


**Individual identity (M6.5.7, local).** `api/session.js` and `api/auth/callback.js` run an OIDC authorization-code + PKCE login against the hosted provider and create an opaque, hashed, revocable session in a private Postgres (`server/identity/`). `api/jobs.js` authorizes each action from a pure policy table, applies shared rate limits, writes an audit intent, and sends the Script a 30 second HMAC assertion binding actor, role, scope, action, Request ID and a digest of the exact command; `apps-script/Auth.gs` re-verifies all of it, enforces its own role and recent-factor rules and clamps lock waits to the request deadline. The webhook path keeps its separate token and signature checks. Responses use a closed error catalogue (`server/errors.js`) and writes are dispatched once. See [IDENTITY](m6.5/IDENTITY.md#implementation-status-december-18-2026).
