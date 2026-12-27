// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { usePlace } from "../src/lib/usePlace";
import { ConfirmProvider, useConfirm } from "../src/components/ConfirmSheet";
import { TerminalPanel } from "../src/components/TerminalPanel";

HTMLDialogElement.prototype.showModal ??= function showModal() { this.open = true; };
HTMLDialogElement.prototype.close ??= function close() { this.open = false; };
afterEach(() => { cleanup(); delete document.startViewTransition; });

const pop = () => new Promise((resolve) => window.addEventListener("popstate", () => window.setTimeout(resolve, 0), { once: true }));

it("Back returns to the last place, and leaving through the page adds no entry", async () => {
  window.history.replaceState({ dwapSelection: { requestId: "REQ-1" } }, "", "/?demo=1");
  const restore = vi.fn();
  const hook = renderHook(({ place, on }) => usePlace(on, place, restore), { initialProps: { place: { view: "operations" }, on: true } });
  const start = window.history.length;
  hook.rerender({ place: { view: "week" }, on: true });
  hook.rerender({ place: { view: "week", day: "2026-12-26" }, on: true });
  expect(window.history.length).toBe(start + 2);
  expect(window.location.search).toBe("?demo=1&view=week");
  expect(window.history.state.dwapSelection.requestId).toBe("REQ-1");

  // The page's own back button: the place has already changed, so nothing needs restoring.
  let popped = pop();
  hook.rerender({ place: { view: "week" }, on: true });
  await popped;
  expect(restore).not.toHaveBeenCalled();
  expect(window.history.length).toBe(start + 2);
  expect(window.history.state.dwapSelection).toBeNull();

  popped = pop();
  window.history.back();
  await popped;
  expect(restore).toHaveBeenCalledWith({ view: "operations" });

  // Signed out: moving through the history restores nothing.
  hook.rerender({ place: { view: "operations" }, on: false });
  restore.mockClear();
  popped = pop();
  window.history.forward();
  await popped;
  expect(restore).not.toHaveBeenCalled();
});

it("a second question asked right after the first answer is still shown", async () => {
  // The browser runs the closing move a moment after the answer has gone out.
  document.startViewTransition = (update) => {
    const done = Promise.resolve().then(() => new Promise((resolve) => window.setTimeout(resolve, 5))).then(update);
    return { ready: done, finished: done, updateCallbackDone: done };
  };
  window.matchMedia = () => ({ matches: false });
  const answers = [];
  function Asker() {
    const confirm = useConfirm();
    return <button type="button" onClick={async () => { answers.push(await confirm({ title: "First" })); answers.push(await confirm({ title: "Second" })); }}>Ask</button>;
  }
  render(<ConfirmProvider><Asker /></ConfirmProvider>);
  fireEvent.click(screen.getByText("Ask"));
  await screen.findByText("First");
  fireEvent.click(screen.getByText("Confirm"));
  await screen.findByText("Second");
  await act(() => new Promise((resolve) => window.setTimeout(resolve, 30)));
  expect(screen.getByText("Second")).toBeTruthy();
  fireEvent.click(screen.getByText("Confirm"));
  await waitFor(() => expect(answers).toEqual([true, true]));
});

it("a booking cannot be closed without a chosen reason, and unsaved edits are settled first", async () => {
  delete document.startViewTransition;
  const onAction = vi.fn();
  const onDiscard = vi.fn(async () => false);
  const job = { requestId: "REQ-1", jobId: "J-1", customerName: "Synthetic", status: "NEW" };
  render(<ConfirmProvider><TerminalPanel job={job} onAction={onAction} isDirty onDiscard={onDiscard} /></ConfirmProvider>);
  const close = screen.getByRole("button", { name: "Mark lead lost" });
  fireEvent.change(screen.getByLabelText(/Details/), { target: { value: "Went elsewhere" } });
  expect(close.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "SCHEDULE" } });
  expect(close.disabled).toBe(false);
  fireEvent.click(close);
  await waitFor(() => expect(onDiscard).toHaveBeenCalled());
  expect(document.querySelector("dialog[open]")).toBeNull();
  expect(onAction).not.toHaveBeenCalled();
});

it("moving around still works where the browser refuses history changes", () => {
  window.history.replaceState(null, "", "/?demo=1");
  const hook = renderHook(({ place }) => usePlace(true, place, () => {}), { initialProps: { place: { view: "operations" } } });
  const push = vi.spyOn(window.history, "pushState").mockImplementation(() => { throw new DOMException("refused", "SecurityError"); });
  expect(() => hook.rerender({ place: { view: "week" } })).not.toThrow();
  push.mockRestore();
});
