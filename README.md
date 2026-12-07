# Dude With a Pickup Operator Dashboard

React/Vite dashboard for reviewing booking requests and recording job updates. The browser calls same-origin server endpoints in `api/`. Those endpoints check a signed, HTTP-only session cookie and call the Google Apps Script backend. Customer records and server credentials are never embedded in the browser build.

See the [architecture](docs/architecture.md) for system design, [roadmap](docs/ROADMAP.md) for milestone scope, [handoff](docs/HANDOFF.md) for the next work package, and [testing](docs/TESTING.md) for verification. [Synthetic fixtures](test-fixtures/README.md) support isolated testing. Milestones 4–5 are accepted and merged for the single-operator baseline. See the [acceptance evidence](docs/milestones-4-5-final-verification.md).

## What currently works

- List jobs from the booking and operator sheets through Apps Script.
- Record quote, deposit amount, balance, and a payment link that was prepared outside this app.
- Mark a booking confirmed and create a Jobs calendar event.
- Mark a job done and hide completed jobs after 30 days.
- Edit booking date/time, quote, deposit, operator notes, actual duration, and operator-verified balance collection.
- Use customer phone and email links, confirm sensitive actions, and reject invalid lifecycle transitions.
- Reload bookings after an edit and verify submitted values persisted.

The quote button records operator details. [M6 billing](docs/m6-billing-verification.md) adds operator-approved Square Sandbox invoice creation/resume, existing-invoice recovery, deposit/balance reconciliation and signed webhook processing by immutable Request ID. Square evidence stays separate from operator attestations. Production payment access is disabled, customer communications remain manual, and real Sandbox acceptance is pending. The linked billing specification owns setup, recovery and the manual acceptance checklist; broader communications remain in the [M6 plan](docs/milestone-6-plan.md).

## Server configuration

The Vercel API routes are the only path from the browser to Apps Script. They require a valid signed session before reading customer records or writing job updates. The Apps Script URL must be an HTTPS deployment URL in the `script.google.com/macros/s/<deployment-id>/exec` form; the gateway rejects other hosts, query strings, and URL credentials.

Set these values in Vercel **server** environment settings. For local full-stack development, create an ignored `.env.local` from [the template](.env.example) and use `vercel dev`. `npm run dev` serves the Vite frontend.

| Name | Purpose |
| --- | --- |
| `DASHBOARD_APPS_SCRIPT_URL` | HTTPS Apps Script `/exec` URL, with no query string |
| `DASHBOARD_API_TOKEN` | Random bearer token of at least 32 characters, stored only in the Apps Script `DASHBOARD_API_TOKEN` property and Vercel server settings |
| `DASHBOARD_PASSPHRASE` | High-entropy operator passphrase, at least 16 characters |
| `DASHBOARD_SESSION_SECRET` | Independent random session-signing secret, at least 32 characters |

Generate the API token, passphrase, and session secret independently. Use a password manager or a trusted local random generator; never reuse the Apps Script token as the login passphrase or session secret. Set production values only in the Vercel Production environment. Use separate test-only values for Preview or Development, and point those environments only at synthetic data. Do not use `VITE_` variables for secrets; Vite includes them in the browser bundle. Never commit a populated `.env` file.

For session, request validation and credential boundaries, see the [architecture](docs/architecture.md#trust-time-and-consistency).

## Apps Script

Create a **standalone Apps Script project**, add [Code.gs](apps-script/Code.gs), [Billing.gs](apps-script/Billing.gs) and [appsscript.json](apps-script/appsscript.json), and deploy it as a Web App. Set the workbook, calendars and token in **Project Settings → Script Properties**. Square’s separate Apps Script and Vercel webhook settings are documented in the [billing setup](docs/m6-billing-verification.md#configuration-and-recovery). External setup, credential changes, deployments and testing are performed manually by the operator.

The manifest enables the Google Calendar advanced service as `Calendar` (v3). In an existing editor-managed test project, add it under **Services → Add a service → Google Calendar API**. If the project uses a standard Google Cloud project, enable the Calendar API there too. Deploy a new web-app version and authorize the required scopes. Confirmation checks the lead event's Calendar status before and after removal, including cancelled events.

| Script Property | Purpose |
| --- | --- |
| `DASHBOARD_SPREADSHEET_ID` | ID from the test booking Sheet URL |
| `LEAD_CALENDAR_ID` | ID of the test service lead calendar. Confirmation removes the intake event after persisting the Jobs event ID. |
| `JOBS_CALENDAR_ID` | ID of the test service booking calendar |
| `DASHBOARD_API_TOKEN` | Random token of at least 32 characters that matches Vercel's server-only setting |

Set the Web App to execute as its deploying owner and make it callable by the Vercel gateway. Keep its URL and token server-only. Confirm the [Sheet1 and Jobs headers](docs/data-contract.md) in the target workbook. For a wider rollout, see the [multi-operator and abuse-control gates](docs/hardening-plan.md#security-audit-remediation).

## Credential rotation

If an earlier token or passphrase was exposed, replace the Apps Script token property and matching Vercel server value with a new random token, choose a new passphrase, and set a new independent session secret. Redeploy after changing Vercel values. The session secret change invalidates prior cookies. Revoke/remove old values. If a credential was ever committed, distributed, or deployed, treat it as exposed even after removing it from the current source.

## Verification

Run `npm ci`, `npm test`, and `npm run build`. See [testing](docs/TESTING.md) for targeted suites and isolated acceptance. Use synthetic records for portfolio screenshots.

Append `?demo=1` to the dashboard URL for a public portfolio view containing only synthetic records. Demo mode bypasses sign-in, does not call the jobs API, and disables write controls. The default route remains live mode and uses only authenticated backend data.
