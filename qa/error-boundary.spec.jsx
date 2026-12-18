// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ErrorBoundary } from "../src/components/ErrorBoundary.jsx";

function Boom() { throw new Error("customer jane@example.invalid at 12 Private Street"); }

test("a render fault shows a plain alert with a reference and leaks no message, stack or record text", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const { container } = render(<ErrorBoundary><Boom /></ErrorBoundary>);
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
  expect(container.textContent).toMatch(/Reference [0-9a-f-]{4,8}/i);
  expect(container.textContent).not.toMatch(/jane@|Private Street/);
  const logged = log.mock.calls.flat().map(String).join(" ");
  expect(logged).not.toMatch(/jane@|Private Street/);
  log.mockRestore();
});

test("healthy children render untouched", () => {
  render(<ErrorBoundary><p>fine</p></ErrorBoundary>);
  expect(screen.getByText("fine")).toBeTruthy();
});
