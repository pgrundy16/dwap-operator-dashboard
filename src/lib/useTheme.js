import { useCallback, useState } from "react";

const KEY = "dashboard-theme"; // also read by public/theme.js before the first paint
const BAR = { light: "#0f2a31", dark: "#16191c" }; // --board in each look, for the browser's own toolbar

/** @returns {"light" | "dark"} */
const current = () => typeof document !== "undefined" && document.documentElement.dataset.theme === "dark" ? "dark" : "light";

// The look is a preference of this browser, not booking data: it is kept in localStorage and never sent anywhere.
/** @returns {["light" | "dark", () => void]} */
export function useTheme() {
  const [theme, setTheme] = useState(current);
  const toggle = useCallback(() => {
    const next = current() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR[next]);
    try { window.localStorage.setItem(KEY, next); } catch { /* the choice still holds until the page closes */ }
    setTheme(next);
  }, []);
  return [theme, toggle];
}
