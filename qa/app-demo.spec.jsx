// @vitest-environment jsdom
import { StrictMode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// The demo flag is read when the module loads, so set the address first.
window.history.replaceState({}, "", "/?demo=1");
window.scrollTo = () => {};
window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
HTMLDialogElement.prototype.showModal ??= function showModal() { this.open = true; };
HTMLDialogElement.prototype.close ??= function close() { this.open = false; };

const { default: App } = await import("../src/App.jsx");
const { ConfirmProvider } = await import("../src/components/ConfirmSheet.jsx");

test("demo mode lists synthetic bookings without any network request and keeps typed edits per booking", async () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  const user = userEvent.setup();
  render(<StrictMode><ConfirmProvider><App /></ConfirmProvider></StrictMode>);
  const list = await screen.findByRole("heading", { name: "Bookings" }, { timeout: 4000 });
  expect(list).toBeTruthy();
  await waitFor(() => expect(screen.getAllByText(/Alex Example/).length).toBeGreaterThan(0), { timeout: 4000 });
  expect(fetchSpy).not.toHaveBeenCalled();
  const notes = await screen.findAllByLabelText(/notes/i);
  await user.type(notes[0], " typed edit");
  expect(notes[0].value).toMatch(/typed edit/);
  // A reload of the same booking must not discard what was typed.
  await user.keyboard("{Escape}");
  expect(screen.getAllByLabelText(/notes/i)[0].value).toMatch(/typed edit/);
  expect(fetchSpy).not.toHaveBeenCalled();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test("each workspace explains its own sample data and upcoming features without fetching", async () => {
  const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected network"));
  const user = userEvent.setup();
  render(<ConfirmProvider><App /></ConfirmProvider>);
  await screen.findByRole("heading", { name: "Bookings" });
  const dock = within(screen.getByRole("navigation", { name: "Workspaces" }));
  for (const [name, topics] of [
    ["Week", [/Crew availability/, /Live drive times/]],
    ["Dispatch", [/Real addresses/, /customer time windows/, /route to the crew/]],
    ["Finances", [/payouts and fees/, /Revenue history/, /labour and fuel/, /Tax reports/]],
    ["Pipeline", []],
    ["Operations", []],
  ]) {
    const tab = dock.getByRole("button", { name });
    await user.click(tab);
    expect(tab.getAttribute("aria-current")).toBe("page");
    const chip = screen.getByRole("button", { name: /^Demo data$/ });
    await user.click(chip);
    const panel = within(screen.getByRole("group", { name: "About this data" }));
    expect(panel.queryAllByRole("listitem")).toHaveLength(topics.length);
    for (const topic of topics) expect(panel.getByText(topic)).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(document.activeElement).toBe(chip);
  }
  expect(network).not.toHaveBeenCalled();
});
