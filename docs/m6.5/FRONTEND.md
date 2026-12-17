# M6.5 frontend

## Current workspace

The five workspaces share a dock, status indicators and a command palette. [DESIGN.md](../../DESIGN.md) defines layout, tokens and interactions. Sign-in stays company-neutral. The authenticated header and message templates use `src/lib/brand.js`. Replace the fictional business name before using real customer communications.

- Demo actions run against in-memory synthetic records. Reset and reload restore the seed. No live calls or persistent changes are allowed.
- Explicit selection uses Request ID. Hidden or unavailable targets must never resolve to another row. Booking edits require confirmation before switching targets.
- Incomplete reads suppress overview totals and secondary workspace conclusions. Operations shows valid rows with edits disabled until the source is corrected.
- Operations opens the 40-card page containing the selection. Adjacent pages can be expanded in either direction. Pipeline pages each lane independently. Estimates for tax, margin, capacity and payouts are demo-only.
- Local checks cover rendering and synthetic workflows. See the [handoff](../HANDOFF.md) for browser smoke coverage. Full browser, device, screen reader, isolated API and provider acceptance remain open under [ACCEPTANCE.md](ACCEPTANCE.md).

## M6.5.6 · React architecture and custom hooks

Original §4.8. Design only, December 11, 2026. Application 80cdb7d, planning base fcc2db9. Implementation SHA, local results and deployed evidence pending. Start after reconciliation, [.2 harness](TEST-INFRA.md) and [.3/.4 contracts](VALIDATION.md). Preserve the existing workflow during extraction. Integrate the later [.7 identity](IDENTITY.md) and [.9 recovery](RELIABILITY.md) contracts as they become available.

## Source review and ownership

App.jsx owns session checks, expiry listeners, list retrieval, filtering, draft replacement and action-specific recovery. Accepted M6 already uses Request ID for selection and keys. Preserve this fix. Deriving a fallback first row and rebuilding the draft whenever the selected object changes risks switching targets or erasing edits. JobDetail stores touched fields and payment input. BillingPanel holds invoice input. CommunicationPanel resets approval on Request ID change, while TerminalPanel derives reason state from several job fields. Review these together before extracting a hook.

Keep App responsible for composition, mode and screen layout. Reuse LoginGate, JobCard, JobDetail, existing panels, StatCard, StatusPill and lib helpers. Keep transport/decoding in lib/api, receipt checks in actionRecovery and formatting/metrics pure. Presentational children receive typed views and explicit callbacks. Server policy owns eligibility. Treat the following as dependency-ordered review units.

| ID | Single owner and transition rules | Regression proof before moving on |
| --- | --- | --- |
| F1 | Split demo and authenticated roots before mounting live hooks. useSession owns checking, locked, authenticated and expiring state, expiry timer and return-to-tab check. Abort reads, advance session generation and unmount private state on logout, expiry, scope change or revocation. | Remount, focus, failed logout and late login/list responses cannot restore old data. Remove every timer/listener. Demo imports synthetic data without live requests or durable mutations. |
| F2 | useJobs owns one memory-only snapshot per session/scope, explicit refresh, request sequence and invalidation. Discard late reads including reads started before a newer mutation. Derive filtered rows and metrics. useJobSelection stores immutable Request ID only. Use it for keys, active state, detail and targets. | Two equal display labels stay distinct through reorder, filtering and readback. Quarantine missing/ambiguous IDs. Never silently retarget a dirty, hidden or removed selection. Clear detail and require explicit reselection where unsafe. |
| F3 | useBookingForm owns baseline revision, editable values, touched fields, errors and dirty comparison. Derive validity from shared rules. Initialize on explicit selection, discard or verified save. Preserve dirty same-row edits on refresh and show conflicting revisions for review. | Reject invalid CAD, missing fields and Toronto time edge cases inline. Cancel leaves draft intact and sends nothing. Confirm discard before navigation. Never persist private drafts across sessions. |
| F4 | useJobMutations captures session, Request ID, revision, action and approved payload at invocation. Centralize busy state, receipt verification, invalidation and readback. Keep separate command adapters for quote, deposit, confirm, complete, billing, communication and terminal actions. | Double click, row switch, lost response and stale receipts never update the wrong detail. Save and transition require separate proof. Block dependent actions on unknown outcomes. Reconcile before retry and preserve the original operation identity. |
| F5 | Keep scheduling conflicts scoped to target and proposed Toronto slot/duration. Invalidate old suggestions on change. Extract useCalendarConflicts only if asynchronous alternatives require independent cancellation. Keep payment and message inputs panel-local, keyed by Request ID. | A stale slot cannot authorize confirmation. Reset invoice/payment input, terminal reasons and approval on target change. Invalidate message approval on changed facts, recipient, language or revision. Preserve pending history and server readback. No automatic dispatch or attestation as payment. |
| F6 | Consolidate repeated field feedback, pending controls and confirmation semantics where shared. Keep boundaries around shell and detail, provide safe retry of reads and explicit recovery of writes. | Failed render displays safe recovery without replay. Keyboard, touch and screen reader users can inspect, cancel and recover on all target sizes. |

Use effects only to synchronize external resources. Declare full dependencies, stable callbacks where needed and symmetric cleanup. Keep writes in intentional event handlers. Recheck every await against captured identity and sequence, including finally blocks. Abort does not establish that a write failed. Never use a refresh of an unrelated row to clear an error.

## Interaction and library decisions

- Distinguish initial load, refreshing valid data, empty source, empty filter, partial/malformed list, offline/stale, denied and failed read. Give each a visible next step. Show incomplete totals as partial. Disable actions needing fresh proof. Clear private content immediately on authorization loss.
- Label fields with linked error text, focus the first invalid field, announce pending/results without repeated alerts and preserve visible focus. Test existing native confirmations for cancellation. Any custom dialog needs an accessible name, focus containment, Escape and return to the trigger or a safe successor. Test reflow, zoom, contrast and long bilingual messages without hiding financial or terminal controls.
- Start with React state/reducers and typed pure selectors. A single scoped list and bounded draft do not yet justify TanStack Query or React Hook Form. Reconsider after measuring duplicate fetches across independent consumers or repeated dynamic field logic. Require a small comparison of bundle cost, invalidation, focus and failure tests. Keep payment/notification hooks deferred until a second consumer shares an actual lifecycle.

**Exit** · Run F1–F6 with controlled promises and real component interactions, then [L04–L08, L12–L14, D01, D04 and M02–M03](ACCEPTANCE.md). Compare commands and saved states before/after each extraction. Record accessibility and bundle deltas, remaining browser gaps and revisions. Revert an individual extraction on parity loss. Next write characterization tests for collisions, draft refresh, account change and ambiguous saves before moving session code.
