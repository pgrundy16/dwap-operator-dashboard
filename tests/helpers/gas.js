import { gasFiles } from "../../scripts/gas-build.mjs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import ts from "typescript";

export const inventory = gasFiles();
export const digest = createHash("sha256").update(JSON.stringify(inventory)).digest("hex");

export function dashboardSource(entries = Object.entries(inventory)) {
  const globals = new Map();
  const scripts = entries.filter(([file]) => file.endsWith(".gs"));
  for (const [file, source] of scripts) {
    const ast = ts.createSourceFile(file + ".js", source, ts.ScriptTarget.ES2020, true);
    for (const statement of ast.statements) {
      const declarations = ts.isVariableStatement(statement) ? statement.declarationList.declarations : [statement];
      for (const declaration of declarations) {
        const name = declaration.name?.getText();
        if (!name) continue;
        assert(!globals.has(name), "Duplicate Script global " + name);
        globals.set(name, file);
      }
    }
  }
  const owners = {
    "Router.gs": ["doGet", "doPost", "handleRequest_", "jsonResponse_"],
    "Auth.gs": ["assertAuthorized_"], "Validation.gs": ["validateDashboardPayload_"], "Config.gs": ["CONFIG", "getConfig_"],
    "JobRepository.gs": ["listJobs_", "saveJobRecord_", "CANONICAL_HEADERS"], "BookingRepository.gs": ["writeBookingStatus_"],
    "CalendarService.gs": ["findJobsEvent_"], "JobLifecycle.gs": ["confirmBooking_", "completeJob_", "updateTerminalState_"],
    "CommunicationService.gs": ["updateCommunication_"], "PaymentService.gs": ["verifySquareDeposit_"],
    "SquareService.gs": ["squareRead_", "diagnoseSquareSandboxConnection"], "Telemetry.gs": ["telemetryBegin_", "telemetryLog_"], "Billing.gs": ["handleBilling_", "handleSquareWebhook_"],
  };
  for (const [file, names] of Object.entries(owners)) for (const name of names) assert.equal(globals.get(name), file, name + " belongs in " + file);
  return scripts.map(([, source]) => source).join("\n");
}
