import { flushSync } from "react-dom";

// Runs a state change inside a view transition when the browser supports it and the operator has not asked for
// reduced motion. Otherwise it simply runs. The change always happens; the transition only explains it.
export function withTransition(apply) {
  if (typeof document === "undefined" || !document.startViewTransition ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    apply();
    return;
  }
  document.startViewTransition(() => flushSync(apply));
}
