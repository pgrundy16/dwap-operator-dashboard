// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test } from "vitest";
import { cleanup, render, renderHook, act } from "@testing-library/react";
import { useTheme } from "../src/lib/useTheme.js";
import { JourneyLine } from "../src/components/JourneyLine.jsx";

beforeEach(() => { document.head.innerHTML = '<meta name="theme-color" content="">'; localStorage.clear(); delete document.documentElement.dataset.theme; });
afterEach(cleanup);

const job = (status) => ({ requestId: "R1", status, submittedAt: "2026-12-01T10:00:00Z", quoteTotal: 600, depositAmount: 150, balanceDue: 450 });
const steps = (container) => [...container.querySelectorAll("li")].map((li) => li.style.getPropertyValue("--step"));

test("the look button switches both ways, is remembered and colours the browser bar", () => {
  const { result } = renderHook(() => useTheme());
  expect(result.current[0]).toBe("light");
  act(() => result.current[1]());
  expect(result.current[0]).toBe("dark");
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(localStorage.getItem("dashboard-theme")).toBe("dark");
  expect(document.querySelector("meta").content).toBe("#16191c");
  act(() => result.current[1]());
  expect(document.documentElement.dataset.theme).toBe("light");
});

test("the journey draws from the start on open and only the new stretch on a move", () => {
  const { container, rerender } = render(<JourneyLine job={job("DEPOSIT_SENT")} />);
  const line = container.querySelector(".journey");
  expect(line.dataset.moved).toBeUndefined();
  expect(steps(container)).toEqual(["0", "1", "2", "3"]);
  rerender(<JourneyLine job={job("CONFIRMED")} />);
  expect(line.dataset.moved).toBe("true");
  expect(line.dataset.stage).toBe("CONFIRMED");
  expect(steps(container)).toEqual(["0", "0", "0", "1"]);
});
