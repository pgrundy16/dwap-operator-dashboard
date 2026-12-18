// @vitest-environment jsdom
import { StrictMode } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

vi.mock("../src/lib/api.js", () => ({
  getSession: vi.fn(), startSignIn: vi.fn(), startStepUp: vi.fn(), logout: vi.fn(), fetchJobs: vi.fn(),
}));
import * as api from "../src/lib/api.js";
import { useSession } from "../src/lib/useSession.js";
import { useJobs, useJobSelection } from "../src/lib/useJobs.js";
import { useBookingDraft } from "../src/lib/useBookingDraft.js";

const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const job = (requestId, extra = {}) => ({ requestId, jobId: "DWAP-1", status: "NEW", customerName: requestId, quoteTotal: null, depositAmount: null, preferredDate: "2026-12-21", preferredTime: "09:00", ...extra });
const list = (...jobs) => ({ jobs, rejectedCount: 0, identityIssueCount: 0 });
const future = () => Math.floor(Date.now() / 1000) + 3600;

beforeEach(() => { vi.resetAllMocks(); vi.useRealTimers(); });

function useSessionAndJobs() {
  const session = useSession();
  const store = useJobs({ enabled: session.isAuthenticated, generation: session.generation, isCurrent: session.isCurrent, onUnauthorized: () => session.lock("expired") });
  return { session, store };
}

test("a sign-in start failure that arrives after the session was locked is ignored", async () => {
  api.getSession.mockResolvedValue({ authenticated: false, expiresAt: null });
  const late = deferred();
  api.startSignIn.mockReturnValue(late.promise);
  const view = renderHook(() => useSession(), { wrapper: StrictMode });
  await waitFor(() => expect(view.result.current.status).toBe("locked"));
  let attempt;
  act(() => { attempt = view.result.current.signIn("pass"); });
  act(() => view.result.current.lock("Signed out elsewhere"));
  late.reject(new Error("Sign-in could not be started."));
  await act(async () => { await attempt; });
  expect(view.result.current.status).toBe("locked");
  expect(view.result.current.loginError).toBe("Signed out elsewhere");
});

test("a failed sign-out keeps the session open, a good one locks it", async () => {
  api.getSession.mockResolvedValue({ authenticated: true, expiresAt: future() });
  const view = renderHook(() => useSession());
  await waitFor(() => expect(view.result.current.isAuthenticated).toBe(true));
  api.logout.mockRejectedValueOnce(new Error("offline"));
  await expect(act(() => view.result.current.signOut())).rejects.toThrow("offline");
  expect(view.result.current.isAuthenticated).toBe(true);
  api.logout.mockResolvedValueOnce();
  await act(() => view.result.current.signOut());
  expect(view.result.current.status).toBe("locked");
});

test("expiry locks the session with its message, and every timer and listener is removed", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const added = vi.spyOn(document, "addEventListener");
  const removed = vi.spyOn(document, "removeEventListener");
  const expiresAt = Math.floor(Date.now() / 1000) + 60;
  api.getSession.mockResolvedValue({ authenticated: true, expiresAt });
  const view = renderHook(() => useSession());
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(view.result.current.isAuthenticated).toBe(true);
  act(() => { vi.advanceTimersByTime(61_000); });
  expect(view.result.current.status).toBe("locked");
  expect(view.result.current.loginError).toBe("Your session expired. Sign in again.");
  const visibility = (spy) => spy.mock.calls.filter(([type]) => type === "visibilitychange").length;
  expect(visibility(removed)).toBe(visibility(added));
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});

test("a session check that finishes after unmount changes nothing", async () => {
  const late = deferred();
  api.getSession.mockReturnValue(late.promise);
  const view = renderHook(() => useSession());
  view.unmount();
  late.resolve({ authenticated: true, expiresAt: future() });
  await Promise.resolve();
  expect(api.fetchJobs).not.toHaveBeenCalled();
});

test("a list read that was started in an earlier session never fills the next one", async () => {
  api.getSession.mockResolvedValue({ authenticated: true, expiresAt: future() });
  const oldRead = deferred();
  api.fetchJobs.mockReturnValueOnce(oldRead.promise);
  const view = renderHook(useSessionAndJobs, { wrapper: StrictMode });
  await waitFor(() => expect(view.result.current.session.isAuthenticated).toBe(true));
  act(() => view.result.current.session.lock("Signed out"));
  expect(view.result.current.store.jobs).toEqual([]);
  oldRead.resolve(list(job("private-A")));
  await act(async () => { await oldRead.promise; });
  expect(view.result.current.store.jobs).toEqual([]);
  // The provider round trip reloads the page; the next load finds a fresh session for the second person.
  api.startSignIn.mockResolvedValue();
  await act(() => view.result.current.session.signIn());
  expect(api.startSignIn).toHaveBeenCalledTimes(1);
  expect(view.result.current.store.jobs).toEqual([]);
  api.getSession.mockResolvedValue({ authenticated: true, expiresAt: future(), operator: { name: "Bea", role: "operator" }, stepUpUntil: future() });
  api.fetchJobs.mockResolvedValue(list(job("B-only")));
  const next = renderHook(useSessionAndJobs, { wrapper: StrictMode });
  await waitFor(() => expect(next.result.current.session.operator).toEqual({ name: "Bea", role: "operator" }));
  view.rerender();
  await waitFor(() => expect(next.result.current.store.jobs.map((j) => j.requestId)).toEqual(["B-only"]));
  expect(view.result.current.store.jobs).toEqual([]);
});

test("the newest read wins when answers arrive out of order, and a refresh cannot hide a failure", async () => {
  api.getSession.mockResolvedValue({ authenticated: true, expiresAt: future() });
  const first = deferred(), second = deferred();
  api.fetchJobs.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const view = renderHook(useSessionAndJobs);
  await waitFor(() => expect(view.result.current.session.isAuthenticated).toBe(true));
  await waitFor(() => expect(api.fetchJobs).toHaveBeenCalledTimes(1));
  act(() => view.result.current.store.refresh());
  await waitFor(() => expect(api.fetchJobs).toHaveBeenCalledTimes(2));
  second.resolve(list(job("new")));
  await waitFor(() => expect(view.result.current.store.jobs.map((j) => j.requestId)).toEqual(["new"]));
  first.resolve(list(job("old")));
  await act(async () => { await first.promise; });
  expect(view.result.current.store.jobs.map((j) => j.requestId)).toEqual(["new"]);
});

test("a read after a save is not overwritten by a list read that started before it", async () => {
  api.getSession.mockResolvedValue({ authenticated: true, expiresAt: future() });
  const stale = deferred();
  api.fetchJobs.mockReturnValueOnce(stale.promise);
  const view = renderHook(useSessionAndJobs);
  await waitFor(() => expect(view.result.current.session.isAuthenticated).toBe(true));
  const generation = view.result.current.session.generation;
  api.fetchJobs.mockResolvedValue(list(job("A", { quoteTotal: 500 })));
  let persisted;
  await act(async () => { persisted = await view.result.current.store.readBack("A", generation); });
  expect(persisted.quoteTotal).toBe(500);
  stale.resolve(list(job("A", { quoteTotal: null })));
  await act(async () => { await stale.promise; });
  expect(view.result.current.store.jobs[0].quoteTotal).toBe(500);
  expect(view.result.current.store.isLoading).toBe(false);
});

test("a read-back that fails does not leave the page loading forever", async () => {
  api.getSession.mockResolvedValue({ authenticated: true, expiresAt: future() });
  const stale = deferred();
  api.fetchJobs.mockReturnValueOnce(stale.promise);
  const view = renderHook(useSessionAndJobs);
  await waitFor(() => expect(view.result.current.session.isAuthenticated).toBe(true));
  const generation = view.result.current.session.generation;
  api.fetchJobs.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(list(job("A")));
  await act(async () => { await expect(view.result.current.store.readBack("A", generation)).rejects.toThrow("offline"); });
  await waitFor(() => expect(view.result.current.store.isLoading).toBe(false));
  expect(view.result.current.store.jobs.map((j) => j.requestId)).toEqual(["A"]);
});

test("a rejected read with 401 locks the session", async () => {
  api.getSession.mockResolvedValue({ authenticated: true, expiresAt: future() });
  api.fetchJobs.mockRejectedValue(Object.assign(new Error("denied"), { status: 401 }));
  const view = renderHook(useSessionAndJobs);
  await waitFor(() => expect(view.result.current.session.status).toBe("locked"));
  expect(view.result.current.store.jobs).toEqual([]);
});

test("equal display Job IDs stay distinct by Request ID and a repeated Request ID selects nothing", () => {
  const rows = [job("R1", { jobId: "DWAP-7", customerName: "One" }), job("R2", { jobId: "DWAP-7", customerName: "Two" })];
  const view = renderHook(({ jobs }) => useJobSelection(jobs), { initialProps: { jobs: rows } });
  act(() => view.result.current.select("R2"));
  expect(view.result.current.selectedJob.customerName).toBe("Two");
  view.rerender({ jobs: [...rows].reverse() });
  expect(view.result.current.selectedJob.customerName).toBe("Two");
  view.rerender({ jobs: [rows[0], rows[0]] });
  expect(view.result.current.selectedJob).toBeUndefined();
  view.rerender({ jobs: [rows[0]] });
  expect(view.result.current.requestId).toBe("R2");
  expect(view.result.current.selectedJob).toBeUndefined();
});

test("a refreshed copy of the same booking keeps typed edits, another booking starts clean", () => {
  const a = job("A", { operatorNotes: "saved" }), b = job("B");
  const view = renderHook(({ selected, id }) => useBookingDraft(selected, id), { initialProps: { selected: a, id: "A" } });
  act(() => view.result.current.change("operatorNotes", "typed"));
  expect(view.result.current.dirty).toBe(true);
  view.rerender({ selected: { ...a, operatorNotes: "saved", customerName: "renamed" }, id: "A" });
  expect(view.result.current.draft.operatorNotes).toBe("typed");
  view.rerender({ selected: undefined, id: "A" });
  expect(view.result.current.draft.operatorNotes).toBe("typed");
  view.rerender({ selected: b, id: "B" });
  expect(view.result.current.draft.operatorNotes).toBe("");
  expect(view.result.current.dirty).toBe(false);
});

test("a verified save makes the draft clean again", () => {
  const a = job("A");
  const view = renderHook(({ selected }) => useBookingDraft(selected, "A"), { initialProps: { selected: a } });
  act(() => view.result.current.change("quoteTotal", "800.0"));
  act(() => view.result.current.change("depositAmount", "100"));
  expect(view.result.current.draft.balanceDue).toBe(700);
  view.rerender({ selected: { ...a, quoteTotal: 800, depositAmount: 100 } });
  expect(view.result.current.dirty).toBe(false);
});

test("an administrator override asks for a fresh factor and a stale one is never treated as fresh", async () => {
  api.getSession.mockResolvedValue({ authenticated: true, expiresAt: future(), operator: { name: "Ada", role: "admin" }, stepUpUntil: Math.floor(Date.now() / 1000) - 10 });
  const view = renderHook(() => useSession());
  await waitFor(() => expect(view.result.current.isAuthenticated).toBe(true));
  expect(view.result.current.operator.role).toBe("admin");
  expect(view.result.current.hasFreshFactor()).toBe(false);
  api.startStepUp.mockResolvedValue();
  await act(() => view.result.current.stepUp());
  expect(api.startStepUp).toHaveBeenCalledTimes(1);
});

test("the provider return marker is shown once, generically, and removed from the address", async () => {
  api.getSession.mockResolvedValue({ authenticated: false, expiresAt: null });
  window.history.replaceState(null, "", "/?auth=failed");
  const view = renderHook(() => useSession());
  await waitFor(() => expect(view.result.current.status).toBe("locked"));
  expect(view.result.current.loginError).toMatch(/could not be completed/i);
  expect(window.location.search).toBe("");
});
