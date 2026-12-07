# M6 first slice: Square Sandbox deposit evidence

Defined before implementation, December 7, 2026. Scope: operator-triggered retrieval of one existing Sandbox payment by immutable Request ID. No payment/invoice creation, webhook endpoint, balance verification, customer messaging or lifecycle transition.

## Evidence contract

The browser supplies only `action: verifyDeposit`, `requestId`, and `paymentId`. Vercel authenticates the session, checks origin and allowlists fields. Apps Script independently authenticates its server token and validates the same fields, then retrieves Square `GET /v2/payments/{payment_id}` from the fixed Sandbox host. Credentials stay in Script Properties. No caller-supplied payment facts are accepted.

`squareDepositEvidence` is one JSON cell in Jobs: schema version, source/environment, Request ID, location/payment/customer/order IDs where returned, Square status and update timestamp, CAD amount/refunded amount in integer cents, expected deposit cents, verification outcome, and retrieval timestamp. Invoice ID is not inferred from an order; invoice association remains a later slice. Raw responses, card details, credentials and customer contact information are not persisted. `depositPaid` remains solely the legacy operator attestation.

Only a unique intake Request ID and exactly one existing Jobs row with that Request ID may receive evidence; conflicting Job IDs are rejected. Square `reference_id` must exactly equal that Request ID and location must match configuration. Only `source_type: CARD` is supported, excluding cash and externally recorded operator payments. A positive saved deposit and supported lifecycle (`DEPOSIT_SENT`, `CONFIRMED`, `DONE`) are required. A previously attached payment cannot silently be replaced by a different payment; recovery requires investigation rather than overwriting its identity.

Outcomes: `VERIFIED` requires COMPLETED, CAD amount exactly equal to saved deposit, and no refund amount or refund IDs. APPROVED/PENDING are `PENDING`; FAILED and CANCELED retain those outcomes; completed underpayment is `PARTIAL`, overpayment is `AMOUNT_MISMATCH`, and any refund signal is `REFUND_REVIEW`. Non-CAD, malformed or mismatched provider records are rejected. Evidence is an as-of snapshot, not continuous reconciliation; changes to the saved deposit make previous evidence stale in the UI. Recheck refreshes the same payment, including downgraded/refund outcomes.

## Acceptance criteria

1. Unauthenticated/foreign-origin dashboard requests and missing/incorrect Apps Script tokens cause no provider call or save. Both boundaries reject fabricated facts, job-ID-only requests and malformed identifiers.
2. Validate Sandbox configuration, unique Request ID, lifecycle, saved deposit, provider identity/reference/location/currency/status and integer money before saving. Fail closed without exposing provider response bodies or credentials.
3. Save one evidence cell without changing operator flags, financial fields, intake status, Calendar or booking lifecycle. Read back and compare before success. On uncertain persistence, return a recovery error; a retry retrieves Square again and converges without external writes or duplicate Jobs rows.
4. Reload retains the evidence. Repeated requests use the script lock, refresh one snapshot, and never create a charge/invoice or sum a payment twice. Reject payment reassignment and duplicate request identities.
5. UI labels Sandbox evidence separately from operator attestations, shows outcome/time/payment ID, and requires a recheck after deposit amount changes. Demo stays synthetic/read-only and issues no jobs requests.
6. Automated synthetic checks cover authorization, provider-state mapping, failed retrieval, persistence/readback failure and repeat recovery. Isolated deployed checks compare Square, Jobs and dashboard by Request ID; credentials, test IDs and provider access must be confirmed privately before deployment acceptance.

## Setup and pending deployed checks

Set `SQUARE_ENVIRONMENT=sandbox`, `SQUARE_SANDBOX_ACCESS_TOKEN`, `SQUARE_SANDBOX_LOCATION_ID` in the isolated Apps Script's Script Properties, alongside existing dashboard settings. Use a Sandbox token with Payments read access (OAuth `PAYMENTS_READ` where scoped). The integration pins Square version `2026-11-18`. Authorize Apps Script external requests as required. No Square credential belongs in Vercel's browser configuration.

Create synthetic payments outside this dashboard with `reference_id` exactly equal to the synthetic intake Request ID; an arbitrary Square payment link or invoice does not establish this mapping. Save/record a positive deposit first. Enter the payment ID and verify. Compare the saved JSON cell and refreshed UI with Square, recheck, simulate pending/failed/cancelled/partial/refunded states, and exercise wrong reference/location/currency and denied requests. Reconcile uncertain saves by reloading the Sheet and rechecking the same payment; investigate identity errors directly in the isolated workbook and provider before correction. Do not clear or replace evidence casually.

All real Square Sandbox access, fixture creation, matching deployed revisions, Google authorization, browser/mobile/keyboard checks, repeat/concurrent deployed requests and Sheet failure recovery remain pending until explicitly recorded. Local mocks are not Sandbox acceptance.

References: [GetPayment](https://developer.squareup.com/reference/square/payments/get-payment), [Payment fields](https://developer.squareup.com/reference/square/objects/Payment), [Sandbox credentials](https://developer.squareup.com/docs/build-basics/access-tokens).
