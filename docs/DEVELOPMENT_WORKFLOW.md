# Developer workflow

Use this guide when planning Codex sessions, choosing effort, or preparing a handoff. [AGENTS.md](../AGENTS.md) supplies the standing repository instructions.

## Manage sessions and context

| Situation | Action |
| --- | --- |
| Same work package with relevant decisions, debugging or acceptance in progress | Continue the session. Batch related requests and keep boundaries and acceptance criteria explicit. |
| The same task is unfinished and the session is getting large | Compact the session. Preserve the goal, changes, evidence, unresolved decisions and exact next step. |
| A milestone or cohesive work package is complete, or work is moving to an independent slice | Start a fresh session. For a large milestone, divide it into independently verifiable slices and use a session for each. |

Keep an entire project out of a single conversation. Before closing substantial work, update the [handoff](HANDOFF.md), [roadmap](ROADMAP.md) status and any affected references. Use reviewable feature branches and descriptive commits. Commit verified changes before starting unrelated work. Open the next session with a focused outcome and the relevant documents. Mention specific files, functions or modules when the app supports file mentions. Point to available history, logs and source instead of pasting them. Request a full-project review only when the scope or evidence calls for it.

## Choose model and reasoning effort

Choose the most efficient capable coding model you have for routine tasks. Use stronger reasoning for architecture, security, Square, difficult debugging and costly decisions. Start with the table, then increase effort when uncertainty, complexity or failed attempts justify it. Reserve maximum effort for tasks whose risk or complexity warrants it. Saving usage is worthwhile when it avoids rework and preserves verification.

| Task | Recommended reasoning effort |
| --- | --- |
| CSS and straightforward UI adjustments | Low |
| Documentation and routine housekeeping | Low |
| Simple, well-defined code changes | Low–Medium |
| Routine test implementation | Medium |
| Standard feature implementation | Medium |
| Custom hooks and modular refactoring | Medium–High |
| Complex third-party integrations | High |
| Square payment integration | High |
| Authentication and security | High |
| Database and backend architecture | High–Extra High |
| Difficult unresolved bugs | High–Extra High |
| Complex cross-system reliability issues | High–Extra High |

## ChatGPT and Codex

- **ChatGPT** for feature brainstorming, learning concepts, requirements, high-level planning, repo-independent architecture discussion, acceptance criteria, focused prompts, general research/comparisons, and product or business decisions.
- **Codex** for repository investigation and design decisions, implementation, refactoring, integration, debugging, testing, deployment work, security remediation, and maintaining project references.

Keep general discussion outside the implementation session. Transfer the resulting requirements and decisions. Use Codex when answering accurately depends on the code, configuration or test evidence.

## Development cycle

1. Define requirements and acceptance criteria outside Codex when repository access is unnecessary.
2. Select the model and reasoning effort.
3. Start or continue a focused Codex session.
4. Load only the relevant authoritative docs and implementation context.
5. Implement using the repository's conventions.
6. Run targeted tests during development.
7. Finish acceptance checks and relevant regression, security, build and type checks.
8. Record remaining manual checks and unresolved issues.
9. Update affected docs and the handoff.
10. Commit verified changes.
11. Start a fresh session for the next cohesive package when appropriate.

## Reusable prompts

| Task | Prompt |
| --- | --- |
| Start implementation | Implement [work package] from `docs/ROADMAP.md`. Scope is [paths]. Acceptance is [criteria]. Use `docs/TESTING.md` for relevant checks. |
| Continue from handoff | Read `docs/HANDOFF.md` and resume [work package] from its next action. Verify the baseline revision and report open acceptance items. |
| Investigate a bug | Reproduce [actual vs expected] using [steps]. Start at [file/symbol]. Identify the cause and report the smallest verified fix. |
| Make a narrow change | Update [file/symbol] to [behavior]. Preserve [caller behavior]. Verify with [scenario]. |
| Verify milestone | Verify [M#] against `docs/ROADMAP.md` and its linked acceptance plan. Use `docs/TESTING.md` and record pass, failure, and pending manual evidence. |
| Close and hand off | Finish relevant checks, update `docs/HANDOFF.md`, roadmap status and affected docs. Record revision, evidence, open items and next action. Prepare a commit for the verified work. |
