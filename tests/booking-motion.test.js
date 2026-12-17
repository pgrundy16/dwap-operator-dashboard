import { test } from "node:test";
import assert from "node:assert/strict";
import { openBooking } from "../src/lib/motion.js";

for (const mode of ["normal", "reduced", "unsupported", "skipped"]) {
  test("mobile booking commits once and focuses the new heading when motion is " + mode, async (t) => {
    const events = [];
    const name = { isConnected: true, style: {
      removeProperty(key) {
        assert.equal(key, "view-transition-name");
        delete this.viewTransitionName;
      },
    } };
    const card = { querySelector: () => name };
    const heading = { focus: () => events.push("focus") };
    t.after(() => {
      delete globalThis.window;
      delete globalThis.document;
    });
    globalThis.window = {
      matchMedia: () => ({ matches: mode === "reduced" }),
      scrollTo: () => events.push("top"),
    };
    globalThis.document = {
      querySelector: () => heading,
      startViewTransition: mode === "unsupported" ? undefined : (update) => {
        events.push("snapshot");
        assert.equal(name.style.viewTransitionName, "booking-name");
        return {
          ready: mode === "skipped" ? Promise.reject(new Error("Tab hidden")) : Promise.resolve(),
          updateCallbackDone: Promise.resolve().then(update),
        };
      },
    };
    await openBooking(card, () => events.push("commit"));
    const expected = ["commit", "top", "focus"];
    if (mode === "normal" || mode === "skipped") expected.unshift("snapshot");
    assert.deepEqual(events, expected);
    assert.equal(name.style.viewTransitionName, undefined);
  });
}
