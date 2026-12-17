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
  for (const name of ["doGet", "doPost", "handleRequest_"]) assert.equal(globals.get(name), "Code.gs");
  for (const name of ["handleBilling_", "handleSquareWebhook_"]) assert.equal(globals.get(name), "Billing.gs");
  return scripts.map(([, source]) => source).join("\n");
}
