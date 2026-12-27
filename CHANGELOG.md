# Changelog

Versioning follows semantic versioning with release candidates (`0.2.0-rc.1`, then `0.2.0`). Every entry records **Compatibility**, **Configuration** and **Rollback**
(enforced by `node scripts/release.mjs dry-run <version>`). Tags are `vMAJOR.MINOR.PATCH[-rc.N]` on the verified commit. `package.json` is bumped in the release PR.
Procedure: [DEPLOYMENT.md](docs/m6.5/DEPLOYMENT.md#release-procedure). Nothing here has been deployed; see [the operator checklist](docs/m6.5/OPERATOR-ACTIONS.md#7-m6510-consolidated-external-configuration-and-operator-actions).

## [0.2.0-rc.1] - candidate, not released

Milestone 6.5 hardening: individual sign-in (Auth0 + private Postgres), security remediation, reliability contract, observability and release operations.

- **Compatibility.** Breaking against the M6 shared-passphrase deployment: the Script now refuses every dashboard action without a signed gateway assertion, and the gateway no longer reads `DASHBOARD_PASSPHRASE`.
  Deploy order is Script first, then gateway/UI as a matched pair. The Script now has 16 files (new `Telemetry.gs`); remove `Code.gs` if it still exists. The gateway adds a `correlationId` field to Script requests; an older Script that predates this
  release rejects it as an unsupported field, so the Script must be updated before the gateway. Responses gain an `X-Correlation-Id` header; bodies are unchanged except where documented in RELIABILITY.md.
- **Configuration.** New server variables: `DASHBOARD_ORIGINS`, `DASHBOARD_SCOPE_ID`, `DASHBOARD_RELAY_KEY`, `DASHBOARD_SESSION_SECRET`, `IDENTITY_DATABASE_URL`, `OIDC_*`, `HEALTH_PROBE_TOKEN`, optional `TELEMETRY_KEY`.
  New Script properties: `DASHBOARD_RELAY_KEY`, `DASHBOARD_SCOPE_ID`, optional `DASHBOARD_ENV` (`production`, `preview`, `development` or `test`; labels Script telemetry). Removed: `DASHBOARD_PASSPHRASE`. Validate with `node scripts/release.mjs env <preview|production> --file <env file>` (names only).
- **Second factor optional.** `OIDC_REQUIRE_MFA` (new, optional) is off when empty, so password-only sign-in works on Auth0's free plan. Set it to `true` to require a second factor.
- **Rollback.** Previous Script version and previous gateway/UI deployment must be recorded before promotion. Because the Script and gateway are a matched pair, roll both back together; never loosen authorization to accommodate an
  older caller. Identity tables are additive (no destructive migration). Procedure: [RUNBOOK.md](docs/m6.5/RUNBOOK.md#rollback-and-recovery).
- **Final review fixes (M6.5.11).** Script telemetry now carries the same envelope as the gateway and is read by `ops:summary`; the identity database requires verified TLS (`sslmode=verify-full`, `require` is normalised); `/api/report` has an environment-wide ceiling; `/api/health` answers `HEAD`; `ops:summary --expect-probe`; sign-in button layout.
- **Added (M6.5.10).** Structured redacted telemetry with cross-service correlation, `/api/health`, `/api/report`, `scripts/ops-summary.mjs`, release manifest/env/Script-parity tooling, release workflow with production approval, and the runbook.
