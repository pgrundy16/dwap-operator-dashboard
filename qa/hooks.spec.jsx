// @vitest-environment jsdom
import React, { StrictMode } from "react";
import { expect, test } from "vitest";
import { render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useJumpShortcut, useDocumentTitle } from "../src/lib/hooks.js";
import { useStableCallback } from "../src/lib/useStable.js";

test("the callback keeps its identity but reads the newest selection", () => {
  const view = renderHook(id => useStableCallback(() => id), { initialProps: "A", wrapper: StrictMode });
  const initial = view.result.current;
  view.rerender("B");
  expect(view.result.current).toBe(initial);
  expect(initial()).toBe("B");
  view.unmount();
});

test("a locked or unmounted workspace removes keyboard access", async () => {
  const user = userEvent.setup();
  let calls = 0;
  function Workspace({ unlocked }) {
    useJumpShortcut(unlocked, () => calls++);
    useDocumentTitle("Dashboard", unlocked ? 2 : 0);
    return <button disabled={!unlocked}>Jump</button>;
  }
  const view = render(<Workspace unlocked />, { wrapper: StrictMode });
  await user.click(screen.getByRole("button", { name: "Jump" }));
  await user.keyboard("{Control>}k{/Control}");
  expect(document.title).toBe("(2) Dashboard");
  expect(calls).toBe(1);
  view.rerender(<Workspace unlocked={false} />);
  expect(document.title).toBe("Dashboard");
  await user.keyboard("{Control>}k{/Control}");
  view.unmount();
  await user.keyboard("{Control>}k{/Control}");
  expect(calls).toBe(1);
});
