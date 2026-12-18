// @vitest-environment jsdom
import { expect, test, vi, beforeEach } from "vitest";
import { useRef } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";

vi.mock("../src/lib/api.js", () => ({
  getSession: vi.fn(), startSignIn: vi.fn(), startStepUp: vi.fn(), logout: vi.fn(), fetchJobs: vi.fn(),
  updateBooking: vi.fn(), sendDeposit: vi.fn(), verifyDeposit: vi.fn(), createBilling: vi.fn(), linkBilling: vi.fn(),
  reconcileBilling: vi.fn(), recordCommunication: vi.fn(), markLost: vi.fn(), cancelBooking: vi.fn(),
  correctTerminalReason: vi.fn(), confirmBooking: vi.fn(), completeJob: vi.fn(),
}));
import * as api from "../src/lib/api.js";
import { useSession } from "../src/lib/useSession.js";
import { useJobs, useJobSelection } from "../src/lib/useJobs.js";
import { useBookingDraft } from "../src/lib/useBookingDraft.js";
import { useJobActions } from "../src/lib/useJobActions.js";

const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const base = (requestId, extra = {}) => ({
  requestId, jobId: "DWAP-1", status: "CONFIRMED", customerName: requestId, quoteTotal: 500, depositAmount: 100, balanceDue: 400,
  preferredDate: "2026-12-21", preferredTime: "09:00", estimatedTimeHours: 2, operatorNotes: "", actualDurationHours: null,
  balanceCollected: false, depositLink: "", communications: { history: [] }, ...extra,
});
const list = (...jobs) => ({ jobs, rejectedCount: 0, identityIssueCount: 0 });
const future = () => Math.floor(Date.now() / 1000) + 3600;

beforeEach(() => { vi.resetAllMocks(); api.getSession.mockResolvedValue({ authenticated: true, expiresAt: future() }); });

// The same composition App uses, with the confirmation sheet answered by `answer`.
function useWorkspace({ answer = () => true, outcomes = [] } = {}) {
  const session = useSession();
  const store = useJobs({ enabled: session.isAuthenticated, generation: session.generation, isCurrent: session.isCurrent, onUnauthorized: () => session.lock("expired") });
  const selection = useJobSelection(store.jobs);
  const form = useBookingDraft(selection.selectedJob, selection.requestId);
  const latest = useRef(form.draft);
  latest.current = form.draft;
  const actions = useJobActions({
    session, store, selectedJob: selection.selectedJob, jobs: store.jobs, draft: form.draft, getDraft: () => latest.current,
    confirm: async (options) => answer(options), demo: false, onOutcome: (m) => outcomes.push(m),
  });
  return { session, store, selection, form, actions };
}

async function ready(...jobs) {
  api.fetchJobs.mockResolvedValue(list(...jobs));
  const outcomes = [];
  const view = renderHook(() => useWorkspace({ outcomes }));
  await waitFor(() => expect(view.result.current.store.jobs.length).toBe(jobs.length));
  return { view, outcomes };
}

test("a double click sends one write", async () => {
  const { view } = await ready(base("A"));
  act(() => view.result.current.selection.select("A"));
  const write = deferred();
  api.updateBooking.mockReturnValue(write.promise);
  api.fetchJobs.mockResolvedValue(list(base("A", { operatorNotes: "x" })));
  act(() => view.result.current.form.change("operatorNotes", "x"));
  let first, second;
  await act(async () => {
    first = view.result.current.actions.save();
    second = view.result.current.actions.save();
    await Promise.resolve();
  });
  write.resolve(base("A", { operatorNotes: "x" }));
  await act(async () => { await Promise.all([first, second]); });
  expect(api.updateBooking).toHaveBeenCalledTimes(1);
  expect(api.updateBooking.mock.calls[0][0]).toMatchObject({ requestId: "A", operatorNotes: "x" });
});

test("a command stays on its own Request ID even when two bookings share a display Job ID", async () => {
  const { view } = await ready(base("A"), base("B"));
  act(() => view.result.current.selection.select("B"));
  api.updateBooking.mockResolvedValue(base("B", { operatorNotes: "for B" }));
  api.fetchJobs.mockResolvedValue(list(base("A"), base("B", { operatorNotes: "for B" })));
  act(() => view.result.current.form.change("operatorNotes", "for B"));
  await act(async () => { await view.result.current.actions.save(); });
  expect(api.updateBooking).toHaveBeenCalledWith(expect.objectContaining({ requestId: "B", jobId: "DWAP-1" }));
  expect(view.result.current.selection.requestId).toBe("B");
  expect(view.result.current.form.dirty).toBe(false);
});

test("signing out during a save drops the late result: no error text, no readback, no second write", async () => {
  const { view } = await ready(base("A"));
  act(() => view.result.current.selection.select("A"));
  act(() => view.result.current.form.change("operatorNotes", "x"));
  const write = deferred();
  api.updateBooking.mockReturnValue(write.promise);
  let running;
  await act(async () => { running = view.result.current.actions.save(); await Promise.resolve(); });
  await waitFor(() => expect(api.updateBooking).toHaveBeenCalled());
  const reads = api.fetchJobs.mock.calls.length;
  act(() => view.result.current.session.lock("Signed out"));
  write.reject(new Error("The write failed late"));
  await act(async () => { await running; });
  expect(view.result.current.actions.actionError).toBe("");
  expect(view.result.current.store.jobs).toEqual([]);
  expect(api.fetchJobs.mock.calls.length).toBe(reads);
});

test("a confirmation answered after sign-out does not write", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const outcomes = [];
  api.fetchJobs.mockResolvedValue(list(base("A", { status: "DEPOSIT_SENT" })));
  const view = renderHook(() => useWorkspace({ answer: () => gate, outcomes }));
  await waitFor(() => expect(view.result.current.store.jobs.length).toBe(1));
  act(() => view.result.current.selection.select("A"));
  let running;
  await act(async () => { running = view.result.current.actions.confirmBooking(); await Promise.resolve(); });
  act(() => view.result.current.session.lock("Signed out"));
  release(true);
  await act(async () => { await running; });
  expect(api.updateBooking).not.toHaveBeenCalled();
  expect(api.confirmBooking).not.toHaveBeenCalled();
});

test("a lost response is recovered only when the saved booking proves the change", async () => {
  const { view } = await ready(base("A"));
  act(() => view.result.current.selection.select("A"));
  act(() => view.result.current.form.change("operatorNotes", "kept"));
  api.updateBooking.mockRejectedValue(new Error("Could not reach the server."));
  api.fetchJobs.mockResolvedValue(list(base("A", { operatorNotes: "kept" })));
  await act(async () => { await view.result.current.actions.save(); });
  expect(view.result.current.actions.actionError).toBe("");
  expect(view.result.current.form.dirty).toBe(false);
});

test("an unverified outcome blocks another change to that booking until a newer list read lands", async () => {
  const { view } = await ready(base("A"));
  act(() => view.result.current.selection.select("A"));
  act(() => view.result.current.form.change("operatorNotes", "first"));
  api.updateBooking.mockRejectedValue(new Error("Timed out"));
  api.fetchJobs.mockResolvedValue(list(base("A")));
  await act(async () => { await view.result.current.actions.save(); });
  expect(view.result.current.actions.actionError).toMatch(/Timed out/);
  api.updateBooking.mockClear();
  await act(async () => { await view.result.current.actions.save(); });
  expect(api.updateBooking).not.toHaveBeenCalled();
  expect(view.result.current.actions.actionError).toMatch(/could not be verified/);
  act(() => view.result.current.store.refresh());
  await waitFor(() => expect(view.result.current.store.isLoading).toBe(false));
  api.updateBooking.mockResolvedValue(base("A", { operatorNotes: "first" }));
  api.fetchJobs.mockResolvedValue(list(base("A", { operatorNotes: "first" })));
  await act(async () => { await view.result.current.actions.save(); });
  expect(api.updateBooking).toHaveBeenCalledTimes(1);
});

test("a validation failure before anything is sent never blocks the next attempt", async () => {
  const { view } = await ready(base("A"));
  act(() => view.result.current.selection.select("A"));
  act(() => view.result.current.form.change("quoteTotal", "-5"));
  await act(async () => { await view.result.current.actions.save(); });
  expect(api.updateBooking).not.toHaveBeenCalled();
  expect(view.result.current.actions.actionError).toMatch(/0 or more/);
  act(() => view.result.current.form.change("quoteTotal", "500"));
  api.updateBooking.mockResolvedValue(base("A", { operatorNotes: "n" }));
  api.fetchJobs.mockResolvedValue(list(base("A")));
  await act(async () => { await view.result.current.actions.save(); });
  expect(api.updateBooking).toHaveBeenCalledTimes(1);
});

test("cancelling the confirmation sends nothing and keeps the draft", async () => {
  let ask = () => false;
  const outcomes = [];
  api.fetchJobs.mockResolvedValue(list(base("A")));
  const view = renderHook(() => useWorkspace({ answer: () => ask(), outcomes }));
  await waitFor(() => expect(view.result.current.store.jobs.length).toBe(1));
  act(() => view.result.current.selection.select("A"));
  act(() => view.result.current.form.change("operatorNotes", "draft"));
  await act(async () => { await view.result.current.actions.save(); });
  expect(api.updateBooking).not.toHaveBeenCalled();
  expect(view.result.current.form.draft.operatorNotes).toBe("draft");
  expect(view.result.current.form.dirty).toBe(true);
});

test("a form that changes while the confirmation is open is not sent as approved", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const outcomes = [];
  api.fetchJobs.mockResolvedValue(list(base("A")));
  const view = renderHook(() => useWorkspace({ answer: () => gate, outcomes }));
  await waitFor(() => expect(view.result.current.store.jobs.length).toBe(1));
  act(() => view.result.current.selection.select("A"));
  act(() => view.result.current.form.change("preferredTime", "10:00"));
  let running;
  await act(async () => { running = view.result.current.actions.save(); await Promise.resolve(); });
  act(() => view.result.current.form.change("preferredTime", "13:30"));
  release(true);
  await act(async () => { await running; });
  expect(api.updateBooking).not.toHaveBeenCalled();
  expect(view.result.current.actions.actionError).toMatch(/changed while you were confirming/);
  expect(view.result.current.form.draft.preferredTime).toBe("13:30");
});

test("confirming sends the booking's own IDs and requires a matching readback", async () => {
  const { view, outcomes } = await ready(base("A", { status: "DEPOSIT_SENT" }));
  act(() => view.result.current.selection.select("A"));
  api.updateBooking.mockResolvedValue(base("A", { status: "DEPOSIT_SENT" }));
  api.confirmBooking.mockResolvedValue(base("A", { status: "CONFIRMED", calendarEventId: "evt-1" }));
  api.fetchJobs.mockResolvedValue(list(base("A", { status: "CONFIRMED", calendarEventId: "evt-1", leadCalendarEventId: "lead-1" })));
  await act(async () => { await view.result.current.actions.confirmBooking(); });
  expect(api.confirmBooking).toHaveBeenCalledWith({ jobId: "DWAP-1", requestId: "A" });
  expect(view.result.current.actions.actionError).toBe("");
  expect(outcomes.length).toBe(1);
});
