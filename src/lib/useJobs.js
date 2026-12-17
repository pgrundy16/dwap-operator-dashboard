import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchJobs } from "./api";
import { selectBooking } from "./actionRecovery";
import { useStableCallback } from "./useStable";

const EMPTY = { jobs: [], rejectedCount: 0, identityIssueCount: 0 };

export class StaleSessionError extends Error {
  constructor() {
    super("The session changed before the booking could be reloaded.");
    this.name = "StaleSessionError";
    this.stale = true;
  }
}

// One memory-only snapshot of the job list per signed-in session. Every read takes a sequence number, and only the
// newest read for the current session may replace the snapshot. A late read can never undo a newer one, restore data
// after sign-out, or overwrite the state a save has just verified.
export function useJobs({ enabled, generation, isCurrent, onUnauthorized }) {
  const [snapshot, setSnapshot] = useState({ ...EMPTY, generation });
  const [phase, setPhase] = useState({ generation, loading: true, error: "" });
  const [reloadKey, setReloadKey] = useState(0);
  const sequence = useRef(0);
  const inFlight = useRef(0);
  const reads = useRef(0);
  const unauthorized = useStableCallback((error) => onUnauthorized?.(error));

  // Data and status that belong to an earlier session are never shown.
  const live = snapshot.generation === generation && enabled;
  const status = phase.generation === generation && enabled ? phase : { loading: enabled, error: "" };

  useEffect(() => {
    if (!enabled) { sequence.current += 1; return undefined; }
    const token = ++sequence.current;
    const mine = generation;
    inFlight.current += 1;
    setPhase({ generation: mine, loading: true, error: "" });
    fetchJobs().then((result) => {
      if (token !== sequence.current || !isCurrent(mine)) return;
      reads.current += 1;
      setSnapshot({ generation: mine, jobs: result.jobs, rejectedCount: result.rejectedCount, identityIssueCount: result.identityIssueCount });
      setPhase({ generation: mine, loading: false, error: "" });
    }, (error) => {
      if (token !== sequence.current || !isCurrent(mine)) return;
      setPhase({ generation: mine, loading: false, error: error.message });
      if (error.status === 401) unauthorized(error);
    }).finally(() => { inFlight.current -= 1; });
    return () => { sequence.current += 1; };
  }, [enabled, generation, reloadKey, isCurrent, unauthorized]);

  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);

  // Called as a save begins. A list read already on its way started before the save, so its answer may predate it.
  const invalidate = useCallback(() => {
    if (inFlight.current > 0) setReloadKey((key) => key + 1);
  }, []);

  // Reads the list again and returns the booking with this Request ID. The snapshot is replaced only if no newer read
  // has started. The caller still gets the persisted booking either way, because that is the proof it is checking.
  const readBack = useCallback(async (requestId, startedIn) => {
    if (!isCurrent(startedIn)) throw new StaleSessionError();
    const token = ++sequence.current;
    const displaced = inFlight.current > 0;
    let result;
    try {
      result = await fetchJobs();
    } catch (error) {
      // This read may have displaced a list load that was still on its way. Start it again so the page cannot stay loading.
      if (displaced && isCurrent(startedIn) && token === sequence.current) setReloadKey((key) => key + 1);
      throw error;
    }
    if (!isCurrent(startedIn)) throw new StaleSessionError();
    if (token === sequence.current) {
      reads.current += 1;
      setSnapshot({ generation: startedIn, jobs: result.jobs, rejectedCount: result.rejectedCount, identityIssueCount: result.identityIssueCount });
      setPhase({ generation: startedIn, loading: false, error: "" });
    }
    const persisted = selectBooking(result.jobs, requestId);
    if (!persisted) throw new Error("The update was sent, but the booking could not be found after reloading. Refresh and check its saved state.");
    return persisted;
  }, [isCurrent]);

  return {
    jobs: live ? snapshot.jobs : EMPTY.jobs,
    rejectedCount: live ? snapshot.rejectedCount : 0,
    identityIssueCount: live ? snapshot.identityIssueCount : 0,
    isLoading: status.loading, error: status.error,
    refresh, invalidate, readBack, readsApplied: () => reads.current,
  };
}

// The selection is an immutable Request ID. A different row, even one with the same display Job ID, is never chosen
// for the operator, and a row that disappears leaves an explicit "unavailable" state instead of another booking.
export function useJobSelection(jobs) {
  const [requestId, setRequestId] = useState("");
  const selectedJob = useMemo(() => requestId ? selectBooking(jobs, requestId) : undefined, [jobs, requestId]);
  const clear = useCallback(() => setRequestId(""), []);
  return useMemo(() => ({ requestId, selectedJob, select: setRequestId, clear }), [requestId, selectedJob, clear]);
}
