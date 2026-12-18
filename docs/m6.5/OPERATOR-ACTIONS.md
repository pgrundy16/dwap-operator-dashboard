# M6.5.7–6.5.9 operator guide and account-level actions

**December 18, 2026.** Nothing here has been done for you. This session did not provision a provider, change a production setting, deploy, or touch a real transaction. Each step below is the operator's, in the order shown. Record evidence by reference only (owner, date, environment, result), never by value.

## 1. Decision needed: approve the provider and its small recurring cost

**Recommendation: Auth0 hosted sign-in plus one isolated managed Postgres.** Why this over isolated Supabase Auth, for a team of two to five:

| | Auth0 + private Postgres | Isolated Supabase (Auth + Postgres) |
| --- | --- | --- |
| Credential, MFA and recovery screens | Provider-hosted and maintained by the provider | Built and maintained here (TOTP enrollment, challenge, reset, email delivery, tests) |
| Fresh-factor proof for overrides | `max_age=0`, `prompt=login`, `auth_time` and `amr` in the ID token (implemented and tested) | Possible with AAL2, but sessions and refresh handling must be built server-side |
| Access-token lifetime vs revocation | No provider token is kept; our opaque session is revoked in one statement | JWTs can outlive logout unless extra checks are added |
| Vendors and bills | Two (identity, database) | One |
| Free-tier fit (verify at purchase) | Free tier covers a handful of staff, MFA and attack protection | Free projects pause when idle, which would lock staff out |

The code is provider-neutral OpenID Connect, so choosing Supabase later changes only setup, not the gateway. **Cost** is expected to be $0 to low tens of dollars a month: Auth0 free tier (confirm MFA, custom SMTP and tenant region at signup) and Neon, Supabase or similar Postgres free or entry tier. Verify current plans before approving. **Please approve, or name the alternative.** Until you do, no sign-in works against a real tenant; everything is verified against a mock issuer and in-memory Postgres.

## 2. One-time setup after approval

1. **Identity database.** Create a dedicated project (not the intake project, no public Data API). Connection string with TLS goes to `IDENTITY_DATABASE_URL` in Vercel Production. Run `IDENTITY_DATABASE_URL=… node scripts/identity-admin.mjs migrate`, then `scope dwap "DWAP operating workbook"`. For defence in depth, create a restricted application role with INSERT and SELECT only on `audit_events`.
2. **Auth0 tenant.** Regular Web Application, authorization-code flow. Callback `https://<dashboard-origin>/api/auth/callback`, no wildcard. Database connection with **sign-ups disabled**, **MFA policy "Always"** (authenticator app plus recovery code), brute-force and breached-password protection on, custom email provider for resets. Confirm the ID token includes `amr` containing `mfa` and `auth_time` after login; if your plan omits `amr`, add it with a post-login Action. Put issuer, client ID and secret in `OIDC_*`. **Disable every other connection on the application** (social, enterprise, passwordless) and set `OIDC_SUBJECT_PREFIX=auth0|` so only the database connection can claim an invitation.
3. **Secrets.** Generate `DASHBOARD_RELAY_KEY` and `DASHBOARD_SESSION_SECRET` independently (32+ random bytes each). Put the relay key and `DASHBOARD_SCOPE_ID` in the Script Properties as well. Set `DASHBOARD_ORIGINS` to the exact production origin.
4. **Deploy the Script first.** The Script now refuses every dashboard action that lacks a valid assertion, so deploy the generated 15-file set (`npm run check:gas`) to the isolated test Script, then the gateway. The old shared-passphrase gateway cannot talk to the new Script, and the reverse.
5. **Bootstrap two admins.** `node scripts/identity-admin.mjs invite you@… admin` twice (two people so one lost device cannot lock everyone out). Create the matching Auth0 users yourself (no emails are sent by this app), enroll the factor, sign in within 7 days. Each invitation binds to the verified provider subject on first sign-in and cannot be reused.
6. Remove `DASHBOARD_PASSPHRASE` from Vercel. The app no longer reads it.

## 3. Day-to-day team operations

Admins use the team API (`POST /api/admin`, six actions: list, invite, setRole, suspend, reinstate, revokeSessions; fresh factor required for changes) or the CLI. **Lost factor:** suspend the person, reset their factor in Auth0, then reinstate; the next sign-in needs fresh MFA. Removing someone is final: invite them again if they return. With both admins locked out, `scripts/identity-admin.mjs reinstate <id>` is the break-glass path (needs `IDENTITY_DATABASE_URL`). A UI for it is not built. **Removing someone: suspend or remove in the app (immediate), then block the user in Auth0.** Blocking only in Auth0 leaves an existing session alive until it idles out (30 minutes) or reaches 8 hours. See accepted limitation L1.

## 4. Account-level actions (not done, not visible from code)

Do these before real customer data, and record each privately.

| # | Action | Why |
| --- | --- | --- |
| 1 | **Confirm the GitHub repository should be public.** GitHub reports `public`. If unintended, set it private now. Even so, treat everything ever committed as already copied. | Roadmap text disagreed about visibility; code, tests and docs (no secret values found) are world-readable. |
| 2 | **Review CI artifacts.** Actions has six retained `dashboard` build artifacts on a public repository. They contain only the marker-scanned production bundle. Set retention to the minimum or stop uploading. | Public repositories expose artifacts to anyone who can read Actions. |
| 3 | **Rotate by class if any doubt:** dashboard bearer, Apps Script token, `DASHBOARD_RELAY_KEY` (new), session secret, Square access token and webhook signature key. Replace in both consumers, redeploy a matched pair, verify one minimal action, then revoke the old. | A28 closed H1 on operator attestation. A pattern scan cannot prove an old credential is dead. |
| 4 | **Retire obsolete Apps Script deployments and old Vercel previews/aliases.** Account for every `/exec` URL and confirm each old one denies a synthetic read. | An old deployment still accepting the bearer is a bypass of everything in this change. |
| 5 | **Google:** list who can edit the Script project, the workbook and both calendars; remove link-sharing and unneeded delegates; check the deployment's execute-as account and OAuth scopes. | Platform editors can bypass every application rule. |
| 6 | **Vercel:** MFA for every member, Preview Protection on, production secrets absent from Preview, log-drain and analytics reviewed, protected-branch rules on `main` and `codex/m6.5-hardening`. | Environment separation is not visible to the repository. |
| 7 | **Square:** confirm Sandbox merchant and location, reduce scopes to the invoice, order, customer, payment and refund calls the app makes, confirm webhook URL, event types and signature key version. | Least privilege at the provider. |
| 8 | **Supabase intake project:** keep it separate from the identity database. Verify the service-role key is server-only, RLS or denial on exposed tables, and that its forwarder does not follow redirects (finding G1 for the fixture). | Out of this repository's reach. |
| 9 | **Privacy lead and retention table** (SECURITY.md, Privacy decisions) before real data. | P1 is a decision, not code. |

## 5. Evidence still needed from you

Run A1–A12 ([IDENTITY.md](IDENTITY.md#acceptance-suite)) on an isolated pair, especially: A3 (real cookie attributes and callback through Vercel, confirms `x-vercel-forwarded-for` is present), A4 (time a disable or removal against your approved delay), A5 (forgotten password, lost factor, provider block), A9 (calibrate the per-minute budgets), and the Auth0 ID-token claim check in step 2.2. Sign-off on the accepted limitations in the status section of IDENTITY.md is also yours.

## 6. Recorded sign-offs

Operator, December 18, 2026: provider decision (Auth0 hosted sign-in plus isolated private Postgres) approved; accepted limitations L1–L6 accepted; the repository is intended to be public. Still yours: provider tenant, database and secrets setup, the account-level actions in section 4, and the real-environment evidence rows. Run the real-Postgres race test in CI (service container is configured in the workflow).
