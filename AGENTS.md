# DWAP Operator Dashboard

React/Vite operator UI → same-origin Vercel API → Google Apps Script → Google Sheets and Calendar. The booking site creates requests. Time Ticket is a separate app that consumes booking data.

## Engineering boundaries

- Keep the demo synthetic and independent of the live API: `?demo=1` runs its actions against an in-memory copy of the synthetic records (`src/lib/demoBackend.js`), makes no network calls, and resets on reload. Use synthetic data and isolated credentials for integration tests and portfolio evidence. Keep secrets and customer/employee data out of Git, the browser bundle, and shared logs or screenshots.
- Validate writes independently at the Vercel and Apps Script boundaries. Enforce authorization, lifecycle and financial invariants on the server. Preserve the immutable Request ID, distinct lead and Jobs event identities, and Toronto wall time. Keep operator attestations distinct from Square-verified payments.
- Preserve correctness, maintainability, accessibility, type safety, and recovery from repeated requests or partial failure. Keep testing proportional to risk. Reuse existing components, utilities, hooks, and services where they fit.
- The operator performs external Vercel, Apps Script and Square account edits, configuration, credential setup, deployments and external tests manually. Prepare local code, checks and exact manual instructions; do not perform those external operations. Keep main merges pending required operator acceptance results.

## Context and verification

- Start with the requested outcome and acceptance criteria. Use targeted searches, paths, and symbols. Expand scope when correctness requires it. Read only references relevant to the task. Reuse established decisions and evidence, and resolve any conflict with current source. Trivial self-contained changes can proceed without the handoff or architecture.
- Batch related edits. Keep output focused and avoid large logs, generated files, repeated code excerpts, unnecessary subagents, and duplicate investigation or tests.
- Run targeted checks during implementation and relevant regression, security, build, and configured lint/type checks at completion boundaries. Record automated, deployed, and pending manual checks distinctly. Report changes, evidence, risks, blockers, and required manual actions concisely.
- Update the affected authority when behavior or plans change. Replace the handoff at meaningful checkpoints with the verified state, open criteria, relevant revision, and exact next step.

## M6.5 workstream

- Before M6.5 edits, verify the worktree and branch with `git status -sb` and `git worktree list`. Use only `codex/m6.5-hardening` for this work. Match future requests by subject to the [canonical package numbers](docs/m6.5/PROGRESS.md), briefly note any correction and preserve the requested scope.
- On `codex/m6.5-hardening`, follow the [M6.5 implementation guide](docs/m6.5/README.md), [progress tracker](docs/m6.5/PROGRESS.md), and [acceptance requirements](docs/m6.5/ACCEPTANCE.md). Accepted M6 is integrated. Keep main unchanged until approved. Report any new confirmed release blocker immediately.

## Read on demand

- [Audit](docs/AUDIT-M0-M6.5.md) for verified status, verdicts and the M6.5 numbering map. [Handoff](docs/HANDOFF.md) for resuming work. [Roadmap](docs/ROADMAP.md) for scope and gates.
- [Architecture](docs/architecture.md) for system boundaries and entry points. [Decisions](docs/DECISIONS.md) for design rationale.
- [Testing](docs/TESTING.md) for commands and acceptance. [README](README.md) for setup.
- [Developer workflow](docs/DEVELOPMENT_WORKFLOW.md) for the operator's session and model guide.
