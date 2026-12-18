import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const config = JSON.parse(readFileSync("vercel.json", "utf8"));
const all = Object.fromEntries(config.headers.find(entry => entry.source === "/(.*)").headers.map(h => [h.key, h.value]));

test("every response carries an enforcing CSP that allows only same-origin resources", () => {
  const csp = Object.fromEntries(all["Content-Security-Policy"].split(";").map(part => part.trim().split(/\s+/)).map(([name, ...values]) => [name, values]));
  assert.deepEqual(csp["default-src"], ["'none'"]);
  assert.deepEqual(csp["script-src"], ["'self'"], "no inline or eval script");
  assert.deepEqual(csp["connect-src"], ["'self'"]);
  assert.deepEqual(csp["frame-ancestors"], ["'none'"]);
  assert.deepEqual(csp["object-src"], ["'none'"]);
  assert.deepEqual(csp["base-uri"], ["'none'"]);
  assert.deepEqual(csp["form-action"], ["'self'"]);
  for (const [name, values] of Object.entries(csp)) assert.ok(!values.some(value => /^(https?:|\*)/.test(value)), `${name} allows a remote origin`);
});

test("browser hardening headers are present and API responses are never cached", () => {
  assert.match(all["Strict-Transport-Security"], /max-age=\d{8,}/);
  assert.equal(all["X-Content-Type-Options"], "nosniff");
  assert.equal(all["X-Frame-Options"], "DENY");
  assert.equal(all["Referrer-Policy"], "no-referrer");
  assert.match(all["Permissions-Policy"], /camera=\(\)/);
  assert.equal(all["Cross-Origin-Opener-Policy"], "same-origin");
  assert.match(config.headers.find(entry => entry.source === "/api/(.*)").headers[0].value, /no-store/);
});

test("the page loads nothing from third parties", () => {
  const html = readFileSync("index.html", "utf8");
  assert.equal(/(?:src|href)=["']https?:/i.test(html), false);
  assert.equal(/<script(?![^>]*\bsrc=)[^>]*>[^<]/i.test(html), false, "no inline script");
});

test("gateway functions have a duration that covers their own upstream deadline", () => {
  assert.ok(config.functions["api/jobs.js"].maxDuration >= 20);
  assert.ok(config.functions["api/square-webhook.js"].maxDuration >= 10);
});
