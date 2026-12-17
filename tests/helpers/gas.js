import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import ts from "typescript";

const root = new URL("../../apps-script/", import.meta.url);
export const files = ["Billing.gs", "Code.gs", "appsscript.json"];
assert.deepEqual(readdirSync(root).filter(name => /\.(gs|json)$/.test(name)).sort(), files);
export const inventory = Object.fromEntries(files.map(name => [name, readFileSync(new URL(name, root), "utf8")]));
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
