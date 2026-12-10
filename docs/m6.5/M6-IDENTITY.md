# M6 release finding — cross-booking row overwrite

**Open. High impact. Hold M6 release pending remediation.** Static review of M6 application revision 80cdb7d found a cross-record integrity defect. Deployment incidence and affected records are unknown.

Code.gs resolves an edit through getExistingJobRecord_ and matchesPayload_. Even when this selects the correct Request ID, saveJobRecord_ calls findRowIndex_, which accepts the first row matching either ID. It then writes a whole serialized row. A preexisting row with the same display ID can therefore receive another booking’s identity, contact fields and operational/financial history. buildJobId_ uses a date and only six normalized request characters. App.jsx independently keys and selects by this display ID. Billing’s stricter identity checks do not protect ordinary booking saves.

**Owner action.** Disposition this finding on the M6 release path. Use immutable Request ID for UI selection, mutation lookup and persistence. Require unambiguous raw input rows before any external side effect, permit first Jobs-row creation for a unique intake, and require any supplied secondary ID to agree. Preserve existing display labels. Review suspect records privately with the operator before any data repair.

**Closure evidence.** Synthetic ordinary edit and lifecycle tests must cover two distinct Request IDs sharing a display ID, duplicate/missing Request IDs, mismatched supplied IDs and first save. Assert the complete other row stays identical, ambiguous requests change neither Calendar nor Sheets, and UI selection survives refresh. Record the fix SHA and matching isolated operator acceptance. This planning branch records the finding only.
