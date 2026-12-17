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

// Only the chosen name travels from the queue to the heading. Never delay a
// write or a discard decision for a snapshot. The caller has already checked both.
export function openBooking(card, apply) {
  const show = () => {
    flushSync(apply);
    window.scrollTo({ top: 0, behavior: "instant" });
    document.querySelector(".dashboard-grid .detail-panel__who h2")?.focus({ preventScroll: true });
  };
  const name = card?.querySelector(".job-card__name");
  if (!name?.isConnected || !document.startViewTransition ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return show();
  }
  name.style.viewTransitionName = "booking-name";
  const transition = document.startViewTransition(() => {
    name.style.removeProperty("view-transition-name");
    show();
  });
  // Skipped snapshots (e.g. a hidden tab) still commit the selection.
  transition.ready.catch(() => {});
  return transition.updateCallbackDone;
}
