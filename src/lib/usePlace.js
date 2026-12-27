import { useCallback, useEffect, useRef } from "react";

// Records the place in the browser history. Steps back when the operator returned to where they came from.
function write(here, spot, stepping) {
  const state = window.history.state || {};
  if (!state.place) { window.history.replaceState({ ...state, place: here }, ""); return; }
  if (state.place === here) return;
  if (state.before === here) { stepping.current = true; window.history.back(); return; }
  const url = new URL(window.location.href);
  url.searchParams.set("view", spot.view);
  // The booking kept for a reload belongs to the newest entry only.
  window.history.replaceState({ ...state, dwapSelection: null }, "");
  window.history.pushState({ dwapSelection: state.dwapSelection ?? null, place: here, before: state.place }, "", url.pathname + url.search + url.hash);
}

// The browser's Back and Forward buttons move between places in the dashboard: a workspace, a booking opened on a phone,
// a day in the week, an open pipeline booking. `place` is a small plain object naming where the operator is. Moving to a
// new place adds one history entry; leaving through the page's own back button steps back over that entry instead of
// adding another. Only the place is recorded, never which booking, so nothing about a customer stays in the history.
export function usePlace(enabled, place, restore) {
  const key = JSON.stringify(place);
  const now = useRef({});
  now.current = { enabled, key, place, restore };
  const stepping = useRef(false);

  const record = useCallback(() => {
    const { enabled: on, key: here, place: spot } = now.current;
    if (!on || stepping.current) return;
    // A browser may refuse a history change (an embedded page, or many changes in a few seconds). Moving around the
    // dashboard still works then; only Back is less precise.
    try { write(here, spot, stepping); } catch { stepping.current = false; }
  }, []);

  useEffect(record, [record, enabled, key]);

  useEffect(() => {
    const onPop = (event) => {
      const own = stepping.current;
      stepping.current = false;
      const { enabled: on, key: here, restore: apply } = now.current;
      if (!on) return;
      const target = event.state?.place;
      if (own || !target || target === here) { record(); return; }
      // A question on screen belongs to the place being left. Leaving it is the same as Cancel.
      document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.dispatchEvent(new Event("cancel", { cancelable: true })));
      apply(JSON.parse(target));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [record]);
}
