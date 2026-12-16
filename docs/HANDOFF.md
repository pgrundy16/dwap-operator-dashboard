# [PLACEHOLDER COMPANY] Dashboard handoff · December 16, 2026

**Resume on `codex/m6.5-hardening`.** Verify the worktree and fast-forward a clean stale checkout from origin before editing. [Accepted M6](m6-acceptance-ledger.md) is integrated via main `902b1ae` at `3b4924a5d0a143728fd918bc04ab47dd51478481`. Only documentation differs from main. Earlier handoffs are preserved in Git at `902b1ae` and `c357419`.

**M6.5.0 redesign.** Login and operator workspace are implemented and locally verified ([record](m6.5/FRONTEND.md)). They await operator review; browser and acceptance gaps are listed there.

**Then · M6.5.2.** In a clean isolated directory, generate and review the booking-site lockfile against its own manifest. Verify a supported Node/npm pair for both projects, pin it and demonstrate two independent clean installs, the full local suite (180 tests) and both builds without relying on parent modules. Follow [test infrastructure](m6.5/TEST-INFRA.md) for CI. Capture UI behavior before changing the login and operator screens under [.0](m6.5/FRONTEND.md). Leave hook extraction to .6.

**Evidence.** [Baseline and correction map](m6.5/BASELINE.md) records the passing local suite and builds. R1–R4 and A28 closed in M6. Preserve operator-reported evidence, including unsupported Sandbox and real concurrency limits. No deployments or new external tests. GitHub is public. [Privacy verification](m6.5/SECURITY.md#public-repository-review), provider and role approval, CI and isolated M6.5 acceptance remain open.

Use [ROADMAP](ROADMAP.md) for scope, [PROGRESS](m6.5/PROGRESS.md) for package status, [ACCEPTANCE](m6.5/ACCEPTANCE.md) for release criteria and [TESTING](TESTING.md) for commands. Keep M7 and the main merge gated.
