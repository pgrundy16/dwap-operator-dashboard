import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Regression: React hooks must run in the same order on every render. A hook placed
// after the sign-in early returns crashed the app with a blank screen once signed in.
test("App declares every hook before the first early return", () => {
  const src = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = src.indexOf("export default function App");
  assert.ok(start > -1, "App component not found");
  const body = src.slice(start);
  const early = body.indexOf("if (isCheckingSession)");
  assert.ok(early > -1, "early return not found");
  const hooks = body.slice(early).match(/\buse(State|Effect|Memo|Callback|Ref|Reducer|LayoutEffect)\(/g);
  assert.equal(hooks, null, `hooks after early return: ${hooks}`);
});
