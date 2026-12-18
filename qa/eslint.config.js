import globals from "globals";
import hooks from "eslint-plugin-react-hooks";
import react from "eslint-plugin-react";
import ts from "typescript-eslint";
import { dashboardSource } from "../tests/helpers/gas.js";

const scriptNames = Object.fromEntries([...dashboardSource().matchAll(/^(?:function|var) (\w+)/gm)].map(match => [match[1], "readonly"]));
const services = Object.fromEntries("ScriptApp CacheService LockService ContentService Calendar CalendarApp SpreadsheetApp PropertiesService UrlFetchApp Utilities Session Logger".split(" ").map(name => [name, "readonly"]));
export default [
  { ignores: ["**/dist/**", "**/node_modules/**", "outputs/**", "test-fixtures/supabase-booking/**"] },
  { files: ["**/*.{js,mjs,jsx,gs,ts}"], rules: {
    "no-undef": "error", "no-unused-vars": ["error", { args: "after-used", caughtErrors: "none", argsIgnorePattern: "^_" }],
    "no-dupe-keys": "error", "no-unreachable": "error",
  } },
  { files: ["**/*.{js,mjs}"], languageOptions: { globals: globals.node } },
  { files: ["qa/*.jsx", "src/**/*.{js,jsx}", "test-fixtures/booking-site/src/**/*.{js,jsx}"],
    languageOptions: { globals: globals.browser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { react, "react-hooks": hooks },
    rules: { "react/jsx-uses-vars": "error", "react/jsx-uses-react": "error", "react-hooks/rules-of-hooks": "error", "react-hooks/exhaustive-deps": "error" } },
  { files: ["apps-script/*.gs"], languageOptions: { sourceType: "script", globals: { ...services, ...scriptNames } },
    rules: { "no-unused-vars": ["error", { vars: "local", args: "none", caughtErrors: "none" }] } },
  { files: ["**/*.ts"], languageOptions: { parser: ts.parser }, plugins: { "@typescript-eslint": ts.plugin },
    rules: { "no-undef": "off", "no-unused-vars": "off", "@typescript-eslint/no-unused-vars": "error",
      "@typescript-eslint/no-explicit-any": "error", "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }] } },
];
