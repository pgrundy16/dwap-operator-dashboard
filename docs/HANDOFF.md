# DWAP dashboard handoff · December 17, 2026

Continue on `codex/m6.5-hardening`. M6 is integrated. The current redesign includes five workspaces and an interactive synthetic demo. Keep main and deployments gated.

**Local evidence** — 232 Node tests passed on Node 25.8.1 and npm 11.11.0 with existing dependencies. The six backend suites passed 163 tests. Both production builds passed. See [frontend](m6.5/FRONTEND.md) and [acceptance](m6.5/ACCEPTANCE.md).

**Browser smoke** — In the local demo, Jump opened a completed job from Active, cancelling a switch preserved notes, and discarding changed the selection. Week and Pipeline returned focus to the opener. Dispatch arrow keys changed dates. Demo confirmation and reset restored the original record and cleared stale feedback. Reviewed sign-in without submitting credentials. Sampled 320, 375, 390, 1024, 1100 and 1280 CSS pixels. These checks cover selected interactions, not the entire browser matrix.

**Booking navigation** — A deep Jump to booking 1,000 mounted 40 cards. At 390px the synthetic flow focused the booking heading and returned focus to the correct card with normal motion, reduced motion and the View Transition API disabled. Test the floating dock on physical devices before release.

**Next** — Complete M6.5.2 with independent locked installs, CI and browser coverage. Check [progress](m6.5/PROGRESS.md) before extraction.

**Open** — Operator device review, privacy review, identity decisions, isolated provider checks, release evidence and sign-off. No new deployments or external tests.
