# M6.5.10 · Deployment automation and release recovery

Original §4.6. Shared with [observability](OBSERVABILITY.md). Design only, December 11, 2026. Application 80cdb7d, planning base fcc2db9. No implementation SHA, protection change, deployment or rollback result. Automation prepares checks and artifacts. The operator owns account settings, credentials, deployment, external verification and promotion.

## Branch and build controls

Keep the current separate M6 acceptance and hardening branches. Resolve [all five M6 gates](M6-SECURITY.md), complete the M6 ledger and separate main merge, then reconcile accepted main using [.11](ACCEPTANCE.md). Do not merge a stale hardening tip. After reconciliation use small reviewed changes against hardening, then a separate release PR to main. Preserve the accepted M6 correction inventory through conflict resolution.

1. Implement [.2 Actions](TEST-INFRA.md) once. On clean pinned runners install both locks, lint, check formatting and types, run Node, handler, Script, UI and browser suites, scan dependencies/secrets and build both production bundles. Generate a reviewed Script file list and digest manifest. Record source SHA and toolchain. Keep deploy secrets out of PR jobs.
2. Operator checks repository permissions and protects main and the integration branch. Require PRs, current successful required checks on the merge candidate, resolved discussions and recorded review. Prevent force pushes, deletion and routine bypass. Require independent review for sensitive changes where a second reviewer is available. Record any platform or staffing gap and a signed manual hold without claiming enforcement. Prove a deliberately failing disposable PR cannot merge.
3. Pin the tested candidate. Rebuild and compare on a different merge SHA, explain source/configuration differences and repeat affected checks before promotion. Verify Vercel Git integration cannot auto-promote unapproved commits. Record who can approve, deploy, change variables and roll back. Hold promotion if approval cannot be enforced.

## Configuration matrix

| Target | Operator preflight | Isolation proof |
| --- | --- | --- |
| Local and PR | Synthetic UI, handler and VM doubles, fake secrets, blocked unapproved egress. Build booking fixture independently. | Demo issues no protected requests. No external accounts, production secrets or provider writes. Scan both bundles. |
| Isolated Preview | Verify booking project root test-fixtures/booking-site and dashboard root with same-origin api routes independently. Check build/output directories, runtime, preview protection, stable webhook destination and actual deployed SHA for each. | Isolated intake endpoint and Supabase configuration, private test Script and workbook, distinct lead/Jobs calendars, Toronto zones, Sandbox merchant/location and controlled contacts. Prove no production target before exercising writes. |
| Production | Separately approved dashboard project/domain mapping, access rules, variables, account principals and active Script version. Inventory the actual intake owner and endpoint. Never promote the test booking fixture as the public site. | No preview credentials, test faults, shared test resources or implicit switch to live Square. Block unsupported payment modes. Production enablement needs separate operator approval. |

Maintain a value-free matrix by environment, component, variable name, owner, classification, version alias and rotation date. Start from .env.example for gateway Script URL/token, session settings and Square webhook environment, merchant, signing, notification URL and relay token. Reconcile replacements under [.7](IDENTITY.md). Inventory Script properties from actual readers, including Sheet/calendar targets and provider credentials. Keep provider secrets server-only and review every public build variable. Reject missing, mixed or stale configuration without printing values. Verify rollback versions still reject retired credentials and endpoints.

## Script packaging and release procedure

Prefer deterministic local packaging plus operator-controlled version deployment initially. Compare manual upload with pinned clasp on a disposable isolated project only if approved. Evaluate exact file round-trip, manifest preservation, wrong-project protection, version creation, existing endpoint continuity, permissions, auditability and rollback. Keep project bindings and credentials outside Git. Adopt tooling only on verified parity and reduced drift. No unattended push or deploy from CI.

- **Prepare** a versioned release record with proposed tag vMAJOR.MINOR.PATCH and prerelease suffix for candidates. Document compatibility breaks, features or fixes, configuration/schema changes, migrations, user-visible behavior, known risks, approvals and rollback target in the changelog. Record full Git SHA, both build identities, generated artifact digests, Script version and manifest, contract readers/writers, configuration aliases and last compatible bundle. Keep account identifiers private.
- **Compare** every deployed dashboard .gs file and appsscript.json against the reviewed inventory, including generated validators. Reject missing or extra code. Check V8, Calendar v3, scopes, execute-as, callers, timezone and active endpoint. Compare intake separately. Version 13 correspondence remains M6 evidence to obtain. A READY build alone cannot establish parity.
- **Stage** a restricted backup and test restore. Pin X01–X04, then deploy compatible Script readers first, gateway translation second and UI writers last. Keep prior readers for pending commands, old clients and delayed webhooks. Enable new writes only when adjacent versions pass. For incompatible changes fence writes and migrate explicitly. Never loosen authorization to support an older caller.
- **Verify** operator-run D01–D06 and M01–M05 on the isolated tuple. Include mixed versions, failure and restore drills. Remove fault controls, reconcile fixtures, verify alerts and record evidence. Obtain dated operator sign-off before separate merge review. For any later authorized production release, verify actual artifact identity and read-only health, watch error, latency and pending-age budgets, and hold further rollout on regression.

## Rollback decision

On unexpected denial, elevated errors, missed alerts, wrong target, ambiguous side effects or incompatible state, stop promotion and fence affected writes. Preserve receipts, revocations and pending operations. Compare the previous readers against current stored data and delayed events. If compatible, disable new writers first, restore the approved UI/gateway pair and only then revert Script if necessary and safe. Verify endpoint pairing after each step. Otherwise retain compatible readers and roll forward under review.

Never replay invoices, messages or Calendar changes as part of a code rollback. Restore data to a disposable copy first, compare by Request ID with current provider truth, retain newer evidence and reconcile explicitly. Verify grants, disabled identities, audit continuity, neighboring rows, counts, alert clearance and recovery time/data loss against approved limits before authorized reopening.

**Exit** · Record [L01/L10/L14, X01–X04, D05/D06 and M05](ACCEPTANCE.md), blocked-merge demonstration, prior/current tuples, changelog, approval and rollback timeline. Neither half of .10 closes alone. Next after .2 define the value-free release manifest and test missing-file, mixed-environment and incompatible-reader failures locally.
