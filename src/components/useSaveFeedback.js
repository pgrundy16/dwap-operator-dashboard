import { useEffect, useRef, useState } from "react";

// Every saving handler in App finishes either verified by readback or with an action error,
// so the end of `isSaving` can be reported as one or the other. The result stays tied to the
// booking that was being saved, even if the list moves the selection on. Presentation only.
export function useSaveFeedback(isSaving, actionError, isUnlocked, job) {
  const [feedback, setFeedback] = useState({ state: "idle" });
  const target = useRef(null);
  useEffect(() => {
    if (!isUnlocked) {
      target.current = null;
      setFeedback({ state: "idle" });
    } else if (isSaving) {
      if (!target.current && job) {
        target.current = { requestId: job.requestId, name: job.customerName };
        setFeedback({ state: "saving", ...target.current });
      }
    } else if (target.current) {
      setFeedback({ state: actionError ? "error" : "success", ...target.current });
      target.current = null;
    }
  }, [isSaving, actionError, isUnlocked, job]);
  useEffect(() => {
    if (feedback.state !== "success" && feedback.state !== "error") return undefined;
    const timer = window.setTimeout(() => setFeedback({ state: "idle" }), 3200);
    return () => window.clearTimeout(timer);
  }, [feedback]);
  return feedback;
}
