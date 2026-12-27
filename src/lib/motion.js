import { useLayoutEffect, useRef } from "react";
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

// When a booking changes stage, its card travels from where it was to where it now belongs and the cards around it close
// up, so the move is seen rather than inferred. Any other change (a filter, a search, a refresh with no move) is instant.
// Positions are measured against `root`, so scrolling between two measurements does not count as movement.
export function useStageGlide(root, jobs) {
  const before = useRef(new Map());
  useLayoutEffect(() => {
    const area = document.querySelector(root);
    if (!area || typeof area.animate !== "function") return;
    const origin = area.getBoundingClientRect();
    const cards = [...area.querySelectorAll("[data-id][data-stage]")];
    const now = new Map(cards.map((card) => {
      const box = card.getBoundingClientRect();
      return [card.dataset.id, { card, stage: card.dataset.stage, x: box.left - origin.left, y: box.top - origin.top, width: box.width, page: origin.width }];
    }));
    const was = before.current;
    before.current = now;
    const moved = [...now].filter(([id, to]) => was.get(id) && was.get(id).stage !== to.stage);
    if (!moved.length || moved.length > 3 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const [id, to] of now) {
      const from = was.get(id);
      if (!from?.width || !to.width || from.page !== to.page) continue;
      const x = from.x - to.x; const y = from.y - to.y;
      if (Math.abs(x) < 1 && Math.abs(y) < 1) continue;
      const isMover = from.stage !== to.stage;
      if (isMover) to.card.dataset.gliding = "";
      const glide = to.card.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }],
        { duration: isMover ? 520 : 320, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
      if (isMover) glide.finished.catch(() => {}).then(() => { delete to.card.dataset.gliding; });
    }
  }, [root, jobs]);
}

// The stops in a route list trade places when the order changes, so the operator sees which customer moved where.
export function useOrderGlide(root, order) {
  const before = useRef(new Map());
  useLayoutEffect(() => {
    const area = document.querySelector(root);
    if (!area || typeof area.animate !== "function") return;
    const top = area.getBoundingClientRect().top;
    const now = new Map([...area.querySelectorAll("[data-stop]")].map((stop) => [stop.dataset.stop, { stop, y: stop.getBoundingClientRect().top - top }]));
    const was = before.current;
    before.current = now;
    if (now.size !== was.size || [...now.keys()].some((id) => !was.has(id)) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const [id, { stop, y }] of now) {
      const from = was.get(id).y - y;
      if (Math.abs(from) >= 1) stop.animate([{ transform: `translateY(${from}px)` }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    }
  }, [root, order]);
}

// A new week arrives from the side it lies on: later weeks from the right, earlier ones from the left.
export function useSlideIn(selector, value) {
  const last = useRef(value);
  useLayoutEffect(() => {
    if (last.current === value) return;
    const from = value > last.current ? 28 : -28;
    last.current = value;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const el of document.querySelectorAll(selector)) {
      el.animate?.([{ transform: `translateX(${from}px)`, opacity: 0.4 }, { transform: "none", opacity: 1 }], { duration: 220, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    }
  }, [selector, value]);
}

// Names the pieces on screen, runs the change, then gives the same names to the pieces that took their place, so the
// browser carries each one across. `pieces()` lists [name, element] and is asked once before and once after.
// Names are borrowed for the length of the move. Without support, or with reduced motion, the change just happens.
function carry(kind, pieces, apply) {
  const usable = typeof document !== "undefined" && document.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!usable) { apply(); return; }
  let named = [];
  const release = () => { named.forEach((el) => el.style.removeProperty("view-transition-name")); named = []; };
  const name = () => {
    for (const [key, el] of pieces()) {
      const box = el?.getBoundingClientRect?.();
      if (!box?.width || box.bottom < 0 || box.top > window.innerHeight) continue;
      el.style.setProperty("view-transition-name", key);
      named.push(el);
    }
  };
  name();
  document.documentElement.dataset.carry = kind;
  const move = document.startViewTransition(() => { release(); flushSync(apply); name(); });
  move.ready.catch(() => {});
  move.finished.catch(() => {}).then(() => { release(); if (document.documentElement.dataset.carry === kind) delete document.documentElement.dataset.carry; });
}

// A day in the week grows into its own page: the column becomes the page and each job flies to its place on the
// timeline. Going back runs the same move the other way.
export function openDayFrom(date, apply) {
  carry(document.querySelector(".day") ? "day-close" : "day-open", () => {
    const shown = (el) => el.getClientRects().length > 0;
    const root = [...document.querySelectorAll(`[data-day-open="${date}"]`)].find(shown);
    if (!root) return [];
    const jobs = [...root.querySelectorAll("[data-day-job]")].filter(shown);
    return [["day-open", root], ...jobs.map((el) => [`day-job-${el.dataset.dayJob.replace(/[^\w-]/g, "_")}`, el])];
  }, apply);
}

// A confirmation grows out of the button that asked for it and folds back into it.
export function growFrom(button, dialog, apply) {
  let opened = Boolean(dialog?.open);
  carry(opened ? "sheet-close" : "sheet-open", () => { const el = opened ? dialog : button; opened = !opened; return el?.isConnected ? [["sheet", el]] : []; }, apply);
}
