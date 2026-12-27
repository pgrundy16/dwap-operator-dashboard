import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { draftBalance } from "../../contracts/scalars.js";
import { buildQuoteDraft, mergeDraft } from "./draft";

export function isDraftDirty(saved, draft) {
  return Object.keys(saved).some((field) => String(draft[field]) !== String(saved[field]));
}

// The editable values of the selected booking. Picking a different booking starts from its saved values. A refreshed
// copy of the same booking is merged under what the operator typed, so a reload or a failed save never discards edits.
// A booking that is missing after a reload keeps its draft for recovery. Nothing here is stored outside memory.
export function useBookingDraft(selectedJob, selectedRequestId) {
  const [draft, setDraft] = useState(() => buildQuoteDraft(null));
  const baseline = useRef({ requestId: "", draft: buildQuoteDraft(null) });

  useLayoutEffect(() => {
    if (!selectedJob && selectedRequestId) return;
    const next = buildQuoteDraft(selectedJob);
    const previous = baseline.current;
    const requestId = selectedJob?.requestId || "";
    baseline.current = { requestId, draft: next };
    setDraft((current) => (requestId && previous.requestId === requestId ? mergeDraft(previous.draft, next, current) : next));
  }, [selectedJob, selectedRequestId]);

  const dirty = useMemo(
    () => isDraftDirty(selectedJob ? buildQuoteDraft(selectedJob) : baseline.current.draft, draft),
    [draft, selectedJob],
  );

  function change(key, value) {
    setDraft((current) => {
      const next = { ...current, [key]: value };
      if (key === "quoteTotal" || key === "depositAmount") next.balanceDue = draftBalance(next.quoteTotal, next.depositAmount);
      return next;
    });
  }

  // Back to what is saved.
  const reset = () => setDraft(buildQuoteDraft(selectedJob));

  return { draft, dirty, change, reset };
}
