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
  assert.throws(() => dashboardSource([["Router.gs", inventory["Router.gs"]]]));
  assert.throws(() => dashboardSource([...entries, ["Duplicate.gs", "function doPost() {}"]]), /Duplicate/);
});

test("the generated Script scalar API agrees with the portable runtime", async () => {
  const portable = await import("../contracts/scalars.js");
  const context = vm.createContext({});
  vm.runInContext(dashboardSource(), context);
  for (const key of Object.keys(portable)) {
    for (const value of ["2028-02-29", "2026-02-29", "REQ", " REQ", null, 0, 0.001, 0.29, 3, 25, Infinity]) {
      assert.equal(context.DashboardContracts[key](value, 24), portable[key](value, 24));
    }
  }
});
