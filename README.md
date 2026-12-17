# DWAP Operator Dashboard

A dispatch and billing dashboard for a moving business. Operators can take a booking from intake through scheduling, payment reconciliation and completion. One immutable Request ID connects the booking, calendar events and financial records.

## Try the demo

Run these commands with a Node version supported by Vite 8.

```sh
npm ci
npm run dev
```

Open the local URL with `?demo=1`. Pick a new request, record a quote, then use **Reset demo** to return to the original records. All demo changes stay in memory. No account or provider credentials are required. The default route requires an authenticated gateway.

| Workspace | Purpose |
| --- | --- |
| Operations | Review requests, edit bookings, approve messages and confirm lifecycle changes. |
| Week | Inspect the schedule in Toronto time. Crew and travel estimates are illustrative. |
| Dispatch | Explore a day's stops using sample coordinates and estimated travel times. |
| Pipeline | Find bookings by stage and open their details. |
| Finances | Review quoted value, collections and outstanding balances. Payout, tax, capacity and margin examples appear only in the demo. |

## Architecture and release status

React and Vite serve the interface. A same-origin Vercel API validates the operator session and calls Google Apps Script for Sheets and Calendar operations. Square Sandbox supplies payment evidence. Operator payment records remain distinct from provider verification. An operator approves and sends customer messages manually.

M6 is accepted on the isolated stack. M6.5 is in progress. Individual operator identities, CI, cross-browser acceptance and production readiness remain open.

[Architecture](docs/architecture.md) · [Testing](docs/TESTING.md) · [Roadmap](docs/ROADMAP.md) · [Design system](DESIGN.md) · [Synthetic fixtures](test-fixtures/README.md)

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

Run `npm run check:gas` and verify the generated 15-file inventory (13 modules from `apps-script/`, `Contracts.gs` and the manifest; see [the module map](docs/m6.5/BACKEND.md#implemented-module-map)). For an approved isolated Web App, copy **all** files from `outputs/gas/` into a standalone Apps Script project, including generated `Contracts.gs`. **Remove any older `Code.gs` from that project first.** It was split into the modules and would redeclare every global. Set the workbook, calendars and token in **Project Settings → Script Properties**. Configure Square Sandbox separately before using billing. External setup, credential changes, deployments and testing are performed manually by the operator.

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
