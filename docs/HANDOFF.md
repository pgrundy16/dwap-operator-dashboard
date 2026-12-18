# DWAP dashboard handoff · December 18, 2026

**Revision.** `codex/m6.5-hardening` @ `486d2b9` contains accepted M6 (`main` @ `902b1ae` is an ancestor) and M6.5.0–6.5.10, merged through PRs #1–#3. PR #4 (merge `fb4f76a`) added the final-review records and F1–F6 fixes. Nothing is merged to `main` and nothing is deployed. The December 18 [independent audit](AUDIT-M0-M6.5.md) found all automated gates green, M6.5 not yet accepted, and reconciled the M7–M11 and Post-M11 roadmap.

**Verified on 486d2b9.** The independent final review reran every automated gate locally and in GitHub Foundation run 50196506112. [L-layer record](m6.5/ACCEPTANCE.md#execution-record--independent-final-review-december-18-2026).

**Fixed in PR #4, with regression tests.**
- **F1:** Script telemetry now carries `env` (from the `DASHBOARD_ENV` Script Property) and `build`. `ops:summary` reads it, so a Script `CORRELATION_MISMATCH` pages `integrity`. The vacuous assertion is replaced.
- **F2:** the identity database requires `sslmode=verify-full` (`require` is normalised) everywhere except a local non-production database. This applies in both the gateway and `identity-admin.mjs`.
- **F3:** `/api/report` has an environment ceiling, checked before the per-address counter.
- **F4:** the sign-in button spans its column, and a browser check runs in every engine and width.
- **F5:** `/api/health` answers `HEAD`, and `ops:summary` has a new `--expect-probe` option.
- **F6:** a gateway/Script policy parity test.

Locally: Node 317/317 (real Postgres), contracts 184/184, UI 29/29, hooks 31/31, lint, format, types, GAS parity, both builds, audits 0 and Chromium e2e.

**Open, operator.** [OPERATOR-ACTIONS §8](m6.5/OPERATOR-ACTIONS.md#8-final-consolidated-acceptance-checklist), in order. Step 0 (merging PR #4) is done. Work through the decisions, repository protection, account reviews, the isolated pair, candidate and Script parity, rotation and retirement, A1–A12, observability, D01–D06, M01–M05 with rollback, and sign-off.

**Next step.** Start §8 step 1, and decide finding R-1 in the audit. `codex/m6.5-hardening` → `main` stays blocked until §8 is signed.
