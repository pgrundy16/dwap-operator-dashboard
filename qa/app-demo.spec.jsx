// @vitest-environment jsdom
import { StrictMode } from "react";
import { expect, test, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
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
