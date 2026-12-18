import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import ts from "typescript";

function standalone() {
  const source = readFileSync("contracts/scalars.js", "utf8");
  const ast = ts.createSourceFile("scalars.js", source, ts.ScriptTarget.ES2020, true);
  const names = ast.statements.map(statement => {
    assert(ts.isFunctionDeclaration(statement) && statement.name && statement.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword));
    return statement.name.text;
  });
  // Only exported, platform-independent functions are supported. No module loader at runtime.
  const body = source.replace(/^export function /gm, "function ").replaceAll('import("./domain.js").RequestId', "string").replaceAll('import("./domain.js").Command', "Record<string, unknown>");
  return "var DashboardContracts = (function () {\n" + body + "return { " + names.join(", ") + " };\n})();\n";
}

// The deployable dashboard Script inventory. Add a file here when adding it under apps-script/. The operator copies exactly this set.
export const DASHBOARD_SCRIPT_FILES = [
  "Auth.gs", "Billing.gs", "BookingRepository.gs", "CalendarService.gs", "CommunicationService.gs", "Config.gs", "JobLifecycle.gs",
  "JobRepository.gs", "PaymentService.gs", "Router.gs", "SquareService.gs", "Telemetry.gs", "Time.gs", "Validation.gs",
];

export function gasFiles() {
  const files = [...DASHBOARD_SCRIPT_FILES, "appsscript.json"].sort();
  assert.deepEqual(readdirSync("apps-script").filter(name => /\.(gs|json)$/.test(name)).sort(), files);
  return { ...Object.fromEntries(files.map(name => [name, readFileSync("apps-script/" + name, "utf8")])), "Contracts.gs": standalone() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = gasFiles();
  assert.deepEqual(files, gasFiles());
  rmSync("outputs/gas", { recursive: true, force: true });
  mkdirSync("outputs/gas", { recursive: true });
  const sums = [];
  for (const [name, content] of Object.entries(files)) {
    writeFileSync("outputs/gas/" + name, content);
    sums.push(createHash("sha256").update(content).digest("hex") + "  " + name);
  }
  assert.deepEqual(readdirSync("outputs/gas").sort(), Object.keys(files).sort());
  writeFileSync("outputs/gas.sha256", sums.join("\n") + "\n");
  writeFileSync("outputs/Contracts.js", files["Contracts.gs"]);
}
