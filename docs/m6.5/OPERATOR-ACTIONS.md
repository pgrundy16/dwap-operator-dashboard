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
| Free-tier fit (verify at purchase) | Free tier covers a handful of staff but not MFA (checked December 27, 2026) | Free projects pause when idle, which would lock staff out |

The code is provider-neutral OpenID Connect, so choosing Supabase later changes only setup, not the gateway. **Cost** is expected to be $0 to low tens of dollars a month: Auth0 free tier (no MFA; confirm custom SMTP and tenant region at signup) and Neon, Supabase or similar Postgres free or entry tier. Verify current plans before approving. **Please approve, or name the alternative.** Until you do, no sign-in works against a real tenant; everything is verified against a mock issuer and in-memory Postgres.

## 2. One-time setup after approval

1. **Identity database.** Create a dedicated project (not the intake project, no public Data API). Connection string with TLS goes to `IDENTITY_DATABASE_URL` in Vercel Production. Run `IDENTITY_DATABASE_URL=… node scripts/identity-admin.mjs migrate`, then `scope dwap "DWAP operating workbook"`. For defence in depth, create a restricted application role with INSERT and SELECT only on `audit_events`.
2. **Auth0 tenant.** Regular Web Application, authorization-code flow. Callback `https://<dashboard-origin>/api/auth/callback`, no wildcard. Database connection with **sign-ups disabled**, brute-force protection on, breached-password protection on if your plan has it, and a strong unique password for each person. The free plan has no MFA, so leave `OIDC_REQUIRE_MFA` empty. Auth0's built-in email sender is for testing only, so add an email provider before relying on password-reset emails. Confirm sign-in works, which proves `auth_time` is present. **On a plan with MFA:** set the MFA policy to "Always", set `OIDC_REQUIRE_MFA=true` and confirm `amr` contains `mfa`, adding it with a post-login Action if needed. Put issuer, client ID and secret in `OIDC_*`. **Disable every other connection on the application** (social, enterprise, passwordless) and set `OIDC_SUBJECT_PREFIX=auth0|` so only the database connection can claim an invitation.
3. **Secrets.** Generate `DASHBOARD_RELAY_KEY` and `DASHBOARD_SESSION_SECRET` independently (32+ random bytes each). Put the relay key and `DASHBOARD_SCOPE_ID` in the Script Properties as well. Set `DASHBOARD_ORIGINS` to the exact production origin.
4. **Deploy the Script first.** The Script now refuses every dashboard action that lacks a valid assertion, so deploy the generated 16-file set (`npm run check:gas`) to the isolated test Script, then the gateway. The old shared-passphrase gateway cannot talk to the new Script, and the reverse.
5. **Bootstrap two admins.** `node scripts/identity-admin.mjs invite you@… admin` twice (two people so one lost device cannot lock everyone out). Create the matching Auth0 users yourself (no emails are sent by this app), sign in within 7 days. Each invitation binds to the verified provider subject on first sign-in and cannot be reused.
6. Remove `DASHBOARD_PASSPHRASE` from Vercel. The app no longer reads it.

## 3. Day-to-day team operations

Admins use the team API (`POST /api/admin`, six actions: list, invite, setRole, suspend, reinstate, revokeSessions; a sign-in from the last five minutes required for changes) or the CLI. **Lost password or device:** suspend the person, reset their password (and factor, if used) in Auth0, then reinstate. Removing someone is final: invite them again if they return. With both admins locked out, `scripts/identity-admin.mjs reinstate <id>` is the break-glass path (needs `IDENTITY_DATABASE_URL`). A UI for it is not built. **Removing someone: suspend or remove in the app (immediate), then block the user in Auth0.** Blocking only in Auth0 leaves an existing session alive until it idles out (30 minutes) or reaches 8 hours. See accepted limitation L1.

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

## 7. M6.5.10 consolidated external configuration and operator actions

**December 18, 2026.** One list for everything outside the repository that observability and release operations need. Nothing below has been done. Record evidence by reference only. **Status legend:** *Local* = verified in this repository by tests or dry runs; *Deployed* = needs your environment; no row is Deployed-verified today.

### 7.1 What is locally verified (and what that does not prove)

| Area | Local evidence (this repository) | Not proven until you do the action below |
| --- | --- | --- |
| Redacted structured logging, correlation, effect-honest events | `tests/observability.test.js` (sentinel redaction through every sink, ID continuity gateway → Script, no replay on timeout, sink outage isolation) | That Vercel and Apps Script actually collect, search and expire the lines (O-1, O-5) |
| Alert rules and latency/error summary | Threshold tests incl. sparse traffic; `npm run ops:summary` | That an alert reaches a human in time (O-3, O-4) |
| Health probe, browser fault collector | Handler tests; collector abuse tests | Real routing, rate limits behind Vercel's network, probe scheduling (O-2) |
| Release manifest, env validation, Script parity, changelog gate | `tests/release-ops.test.js`, `npm run release:dry-run`, CI runs the tooling on every change | A real release candidate and a real Script export (R5, R6) |
| Release workflow with approval gate, no deploy path | YAML structure and policy tests only. **The workflow has never run on GitHub.** | That the gate really blocks (R2, R3) |
| Rollback and recovery procedure | Written in [RUNBOOK §5](RUNBOOK.md#5-rollback-and-recovery); compatibility rules tested elsewhere | A rehearsal on an isolated pair (R7, O-6) |

### 7.2 Release operations checklist (R)

| # | Action | Evidence to record |
| --- | --- | --- |
| R1 | **Protect `main` and `codex/m6.5-hardening`** (GitHub → Settings → Branches/Rulesets): require PRs, the `Foundation / required` check on the merge candidate, resolved conversations and one review; block force pushes and deletion; no routine bypass. If you are the only reviewer, record that gap and a signed manual hold. | Screenshot or ruleset export reference, date |
| R2 | **Blocked-merge demonstration:** open a disposable PR with a deliberately failing test; confirm it cannot merge; close it. | PR reference, date |
| R3 | **Create the `production-release` environment** (Settings → Environments) with required reviewers and deployment-branch restriction; confirm the release workflow's `tag` job waits for approval. | Environment settings reference, date |
| R4 | **Vercel:** confirm the dashboard project root and the booking-fixture project are separate, Git auto-promotion to Production is off (promotion by explicit action only), Preview Protection is on, production secrets are absent from Preview, and name who may promote, change variables and roll back. | Settings review reference, named roles |
| R5 | **Run the candidate:** Actions → *Release candidate* → version `0.2.0-rc.1`, dry run ticked. Download the `release-manifest` artifact. Later, with dry run unticked, approve the `tag` job. | Run URL, manifest digest |
| R6 | **Script release and parity:** create an isolated test Script project, copy all 16 files from `outputs/gas/` (`npm run build:gas`), set Script Properties, deploy a version, export the project, then `node scripts/release.mjs gas-plan --deployed <export dir>` must report no missing, extra or changed file. Optional: trial `clasp` on the isolated project only ([DEPLOYMENT.md](DEPLOYMENT.md#implementation-status-december-18-2026)). Obtain the Script version 13 correspondence. | Script version number, parity output |
| R7 | **Rollback and restore rehearsal** on the isolated pair following [RUNBOOK §5](RUNBOOK.md#5-rollback-and-recovery), then a restore to a disposable copy; record time taken and data loss against the limits you approve (O-6). | Timeline, measured recovery time |
| R8 | **Configuration per environment:** fill Vercel variables and Script Properties per the value-free matrix (`.env.example`, `scripts/lib/release.mjs`), including the new `HEALTH_PROBE_TOKEN` (and optional `TELEMETRY_KEY`). Check each environment before promotion with `node scripts/release.mjs env <preview\|production> --file <local env file>` and compare the two files with `node scripts/release.mjs compare <preview> <production>` (names only; delete the files afterwards). | Both commands' output, date |
| R9 | **Account actions that stay in §4** (rotation by class, retire old Script deployments and previews, Google/Vercel/Square account reviews) remain open and must precede real customer data. | §4 evidence |
| R10 | **Mixed-version and failure drills (D01–D06, M01–M05)** on the isolated pair, with the Script deployed before the gateway as a matched pair; remove fault controls; reconcile fixtures; sign off with a date. | Evidence per ACCEPTANCE.md |

### 7.3 Observability operations checklist (O)

| # | Action | Evidence to record |
| --- | --- | --- |
| O-1 | **Confirm logs are collected:** make one authenticated request in the isolated environment, copy its `X-Correlation-Id`, and find that ID in both Vercel runtime logs and the Apps Script executions log. | The two search results (no screenshots of customer data) |
| O-2 | **Schedule the readiness probe:** pick any free scheduler (a GitHub Actions cron or an uptime checker you already use) to call `GET /api/health` (shell, no database) every 5 minutes and the bearer form **at most hourly**. The bearer form wakes the identity database. Every 5 minutes would keep a free Neon database awake and use up its monthly compute in about 17 days. | Probe config reference |
| O-3 | **Choose the alert destination and test it:** a private channel or email that you read; send one synthetic alert (run `ops:summary` against a replayed log that trips a rule, or ask the scheduler to alert on a failing probe); measure delivery time. | Delivery timestamp |
| O-4 | **Approve the trial thresholds** in [RUNBOOK §2](RUNBOOK.md#2-signals-and-alert-conditions) or replace them; name primary and backup responders, acknowledgement deadline and coverage hours. | Decision record |
| O-5 | **Decide retention and access** ([RUNBOOK §3](RUNBOOK.md#3-access-and-retention-proposal-operator-approves)): check Vercel's current native log retention for your plan against the 7-day target and decide between accepting a shorter window and a daily export; confirm Production logs are readable only by assigned responders, with no log drain enabled. | Decision record, plan limits seen |
| O-6 | **Approve recovery targets** (maximum recovery time and tolerated data loss) for the workbook and the identity database; enable and test backups on the identity database. | Decision record, one restore test |
| O-7 | **Privacy review of the telemetry schema** with the privacy lead (SECURITY.md P1): the schema contains no identifiers, only keyed one-way references; confirm that is acceptable before any log leaves Vercel or Google. | Sign-off |
| O-8 | Run the **incident drill** from [RUNBOOK §4](RUNBOOK.md#4-incident-response) once on the isolated pair (fence, inspect, resume or escalate). | Drill notes |

### 7.4 Costs and approvals needed

No paid monitoring service is assumed or provisioned. Possible costs you decide on: a plan with longer Vercel log retention (O-5), a managed Postgres backup tier (O-6), an optional external uptime checker. **Approval needed before production:** deployment itself, the `production-release` reviewers (R3), and every item above marked R4, R8 and O-3 to O-7.

## 8. Final consolidated acceptance checklist

Use one clean candidate throughout. Sections above and ACCEPTANCE D/M/X provide the procedures. Keep dated, redacted evidence with revision, environment, expected and actual outcome. Reopen affected checks after changes. PR #4, provider selection, public visibility, L1–L6 decisions and unchanged accepted M6 cases need no repeat.

| Step | ID | Check | Evidence | Depends on |
| --- | --- | --- | --- | --- |
| 0 | Candidate | Keep the 139 staged local additions outside the candidate. Integrate only the reviewed changes. Review author metadata and staged settings privately. Before any push check both Preview targets for isolation. Run Foundation on the clean revision with all three locked installs, Postgres, full history scan and all browser engines. Set the Script environment label for telemetry. | Green required run and SHA, scan report, metadata decision | — |
| 1 | Decisions | Confirm production header mapping and any labour allocation dependency before real data use. Review applicable Quebec and Canadian privacy obligations, deletion, backups and retention (P1, §4.9, O-7); alert thresholds and responders (O-4); log retention and access (O-5); recovery targets and backups (O-6); X04 latency/quota/error budgets; sign the deferral table in the final review (W1, .9 journal, G2, G3, D1, fixture controls, deposit-link host, .3/.5/.6 slices) and the coverage-threshold decision (L01). Fix any high-impact gaps before sign-off. | Dated decision records | — |
| 2 | R1, R2, R3 | Protect `main` and `codex/m6.5-hardening`; prove that a failing PR cannot merge; create `production-release` with required reviewers and a branch restriction. | Ruleset reference, disposable PR, environment reference | 0 |
| 3 | §4.2, R4, §4.5–4.8 | Actions artifact retention; Vercel separation, Preview Protection and promotion roles. The second Vercel project (`dwap-operator-dashboard-mgxp`) is the intentional booking-intake fixture deployment (operator, December 18). Both projects build a Preview for every pushed branch: confirm the fixture project builds `test-fixtures/booking-site` (its Root Directory or build settings), and that neither project's Previews hold production secrets; Google editor, sharing and OAuth review; Square scopes and webhook; intake Supabase separation. | Settings references | — |
| 4 | §2.1–2.6, R8, X01–X03 | Build the isolated pair: identity database (TLS `sslmode=verify-full`, migrate, scope, append-only audit role), Auth0 tenant (sign-ups off, other connections off, `auth_time` present; MFA only if `OIDC_REQUIRE_MFA=true`), independent secrets, **Script before gateway**, two admins, `DASHBOARD_PASSPHRASE` removed. Run `release.mjs env` and `compare` on both environment files. | Command output, version tuple, owner confirmation | 0, 1 |
| 5 | R5, R6 | Release candidate run (dry run), manifest digest; Script export parity reports no missing, extra or changed file. | Run URL, digest, parity output | 2, 4 |
| 6 | §4.3, §4.4 | Rotate credentials by class and retire old `/exec` deployments and previews. Each old URL denies a synthetic read. | Revocation dates, denial results | 4 |
| 7 | A1–A12 | Identity suite on the isolated pair. In particular: A3 (cookie flags, `x-vercel-forwarded-for`), A4 (timed revocation), A5 (lost factor, provider block), A9 (budget calibration). | Per-row results | 4 |
| 8 | O-1, O-2, O-3, O-8 | Find one correlation ID in both logs; schedule the probe (GET or HEAD) and run `ops:summary --expect-probe`; deliver one synthetic alert including a Script-leg `integrity` event; run the incident drill. | Search results, probe config, delivery time, drill notes | 0, 1, 4 |
| 9 | D01–D06 | Deployed automation on the isolated pair: entry points, Google contention with overlap evidence, Square Sandbox contracts, perimeter and identity, reliability against budgets, compatibility and restore. | Per ACCEPTANCE §2 | 5, 7, 8 |
| 10 | M01–M05, R7, R10 | Affected M6 ledger cases; communications; usability on desktop, tablet and phone with keyboard and screen reader (including the F4 fix); account and provider reality; incident, rollback and restore rehearsal. Remove fault switches and reconcile fixtures. | Per ACCEPTANCE §3, timeline, recovery time | 9 |
| 11 | Sign-off | Dated evidence index, residual risks, tested revisions and release decision; then a separate merge review. | Signed record | 1–10 |
