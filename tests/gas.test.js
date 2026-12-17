import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { dashboardSource, inventory, digest } from "./helpers/gas.js";

test("deployment inventory and public handlers in both load orders " + digest, () => {
  const manifest = JSON.parse(inventory["appsscript.json"]);
  assert.equal(manifest.runtimeVersion, "V8");
  assert.equal(manifest.timeZone, "America/Toronto");
  assert(manifest.dependencies.enabledAdvancedServices.some(s => s.serviceId === "calendar" && s.version === "v3"));
  const entries = Object.entries(inventory);
  for (const order of [entries, [...entries].reverse()]) {
    const context = vm.createContext({});
    vm.runInContext(dashboardSource(order), context);
    for (const key of ["doGet", "doPost", "handleSquareWebhook_", "handleBilling_"]) assert.equal(typeof context[key], "function");
  }
  assert.throws(() => dashboardSource([["Code.gs", inventory["Code.gs"]]]));
  assert.throws(() => dashboardSource([...entries, ["Duplicate.gs", "function doPost() {}"]]), /Duplicate/);
});
