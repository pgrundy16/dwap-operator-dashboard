# DWAP dashboard handoff · December 17, 2026

Continue on `codex/m6.5-hardening`. Foundation code e46e3be follows redesign 221b6d4. The local worktree index was outside the permitted write root, so commits were made on the same branch in an isolated repository. The checkout contains the same file edits. Import the verified incremental bundle before starting another workstream if HEAD is still 221b6d4.

**Verified locally** — Clean installs, 252/252 Node tests, strict targets, Script parity, both marker-scanned production builds and diff checks passed. [Evidence, versions and QA limits](m6.5/TEST-INFRA.md#local-foundation-checkpoint) · [contract decisions and operator checks](m6.5/VALIDATION.md#local-implementation).

**Next** — Finish the QA lock and run [foundation checks](TESTING.md#foundation-checks-on-hardening) with registry access. Resolve findings before claiming .2. The [tracker](m6.5/PROGRESS.md) keeps .2–.4 open. No main merge or deployment. Use the generated four-file Script set for any later isolated comparison.

## Prior redesign evidence

**Browser smoke** — In the local demo, Jump opened a completed job from Active, cancelling a switch preserved notes, and discarding changed the selection. Week and Pipeline returned focus to the opener. Dispatch arrow keys changed dates. Demo confirmation and reset restored the original record and cleared stale feedback. Reviewed sign-in without submitting credentials. Sampled 320, 375, 390, 1024, 1100 and 1280 CSS pixels. These checks cover selected interactions, not the entire browser matrix.

**Booking navigation** — A deep Jump to booking 1,000 mounted 40 cards. At 390px the synthetic flow focused the booking heading and returned focus to the correct card with normal motion, reduced motion and the View Transition API disabled. Test the floating dock on physical devices before release.

These browser observations predate the foundation changes. Repeat them with this candidate. Operator device, privacy, provider, recovery and release sign-off remain open.


## M6.5.5 and M6.5.6 increment · December 17, 2026

Branch `claude/project-thread-uokzxv` on top of `codex/m6.5-hardening` 86af879. **Implemented locally:** Code.gs and Billing.gs split into 13 modules with no body changes (.5 slice placement), and App state extracted into `useSession`, `useJobs`, `useJobSelection`, `useBookingDraft` and `useJobActions` with race, account-change, duplicate-ID and ambiguous-outcome tests (.6 F1–F5 partly). Details and gaps: [BACKEND](m6.5/BACKEND.md#implemented-module-map), [FRONTEND](m6.5/FRONTEND.md#implementation-status-december-17-2026).

**Operator action before any Script deploy:** the Script project must contain exactly the 15 generated files and no old `Code.gs`. **External acceptance still open:** isolated Script deployment and rollback, real-workbook timings, Firefox/WebKit and device browser runs, assistive technology, provider and identity gates. Astra: pull before pushing; the next backend slices need the .3/.4 gates.
