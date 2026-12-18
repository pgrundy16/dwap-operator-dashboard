# DWAP dashboard handoff · December 18, 2026

**Revision.** `codex/m6.5-hardening` @ `486d2b9` contains accepted M6 (`main` @ `902b1ae` is an ancestor) and M6.5.0–6.5.10, merged through PRs #1–#3. Nothing is merged to `main` and nothing is deployed.

**Verified.** The independent final review reran every automated gate on this SHA: lint, format, strict types, GAS parity, Node 314/314 (including the real-Postgres race), contracts 184/184, UI 29/29, hooks 31/31, both marker-scanned builds, three lock audits, gitleaks on all refs, the Chromium browser smoke and the release dry run. GitHub Foundation run 50196506112 is green, including Firefox and WebKit. [L-layer record](m6.5/ACCEPTANCE.md#execution-record--independent-final-review-december-18-2026).

**Open, code (Sol, one branch).**
1. **F1 Medium:** Script telemetry lines are rejected by `ops:summary`, so the `integrity` page on `CORRELATION_MISMATCH` cannot fire. Fix `apps-script/Telemetry.gs`, `server/telemetry.js` and the vacuous assertion at `tests/observability.test.js:206`.
2. **F2:** enforce identity-database TLS.
3. **F3:** add an environment ceiling for `/api/report`.
4. **F4:** fix the sign-in button layout.
5. **F5:** allow `HEAD` on `/api/health`.
6. **F6:** add a gateway/Script policy parity test.

Exact files and regression tests are in the final review report (project files `m6.5-review/M6.5-final-review.md`). After CI is green, run an Opus re-check of F1 only.

**Open, operator.** Work through [OPERATOR-ACTIONS §8](m6.5/OPERATOR-ACTIONS.md#8-final-consolidated-acceptance-checklist) in order: decisions, repository protection, account reviews, the isolated pair, candidate and Script parity, rotation and retirement, A1–A12, observability, D01–D06, M01–M05 with rollback, then sign-off.

**Next step.** Remediate F1–F6. Then the operator starts §8 step 1. Do not merge until §8 is signed.
