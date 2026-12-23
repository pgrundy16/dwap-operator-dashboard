# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
The operator: the business owner, or anyone at a service business whose work is quoting, scheduling, confirming, reconciling or completing jobs against the business's booking database. Today one operator signs in with a shared passphrase. Multi-operator individual identity is planned in M6.5. They work at a desk and on a phone, and need a booking's state and next action at a glance.

## Product Purpose
An operator dashboard, effectively a CRM tuned for appointment-based service businesses that need quotes and eventually routing. It reviews incoming booking requests, records quotes and deposits, confirms and schedules jobs on Google Calendar, reconciles Square payments, drafts English/French customer messages for manual sending, and closes jobs as done, lost or cancelled. It integrates with the tools a business already runs on (Google Sheets, Google Calendar, Square, email/Quo).

Success: the operator moves a request from intake to paid and completed without losing track of its state or its money.

Goal order (confirmed): first a public portfolio demo with synthetic data, then continued development toward a white-label product any service company can configure.

## Positioning
One immutable Request ID threads intake, calendar, billing and messaging. Every payment or delivery claim is labelled as an operator attestation or as provider-verified Square evidence, so the dashboard never claims more than it can prove. (Inferred from docs; not yet confirmed by the owner.)

## Operating Context
- Flow: customer booking site -> Supabase function -> intake Apps Script -> Sheet1 + lead calendar -> dashboard (Vercel gateway -> Apps Script -> Sheets + Calendar). Time Ticket is a separate app that consumes booking data. Square is the payment authority.
- Job states: NEW, DEPOSIT_SENT, CONFIRMED, DONE, LOST, CANCELLED.
- Scheduling is in Toronto wall time. Currency is CAD. Customers may be English- or French-speaking.
- External setup, deployment and Square/Apps Script changes are done manually by the operator.

## Capabilities and Constraints
- Same-origin authenticated gateway; secrets stay server-side and out of the browser bundle.
- Demo mode (`?demo=1`) is synthetic, interactive in memory and independent of the live API.
- Request ID is immutable; Job ID is display-only.
- Customer messages are previewed, approved and sent by the operator; the app never sends them. `SENT` is an operator attestation.
- Square production payment access is disabled; Sandbox only.
- Undecided: white-label configuration model (the sign-in and tab name already carry no company or city), routing/crew scheduling (post-M11), multi-operator identity provider.

## Brand Commitments
White-label by intent: no company or city name on sign-in or the browser tab; the mark is replaceable. The default fictional brand is Harbourline Moving & Delivery. Operator-directed design language already in code: transportation control systems feel, thin borders, monospace for timestamps and identifiers, gold for actionable controls, restrained motion, IBM Plex Sans and Mono. This is a recorded commitment, not new direction. The Impeccable redesign branch (2026-12-23) proposes a different look (light "route sheet", petrol shell, Barlow; gold stays for actions, monospace for identifiers only, see DESIGN.md). It replaces this commitment only if the operator picks it.

## Evidence on Hand
- Synthetic records: `src/lib/demoJobs.js`, `test-fixtures/`.
- Screenshots of login and operations views in the project files.
- Acceptance record: `docs/m6-acceptance-ledger.md`; hardening plan: `docs/hardening-plan.md`.
- No real customer data, testimonials or benchmarks exist; do not fabricate any.

## Product Principles
1. Show state and the next action first; the operator should never wonder what happens next.
2. Never claim more than the evidence supports: attestation and verified fact look different.
3. Recoverable by default: retries and partial failures resolve without duplicates or lost data.
4. Configurable for any service business; nothing company-specific is hard-wired.
5. Usable one-handed on a phone and fully by keyboard, with long bilingual content readable.

## Accessibility & Inclusion
Open M6 findings: long email/notes reflow and inaccessible content at ~375px, and keyboard/focus gaps at ~1024px and below. M6.5.0 addresses them. Required: keyboard and touch access to all actions, reduced motion and reduced transparency honoured. No formal standard recorded yet.
