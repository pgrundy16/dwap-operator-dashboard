import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

async function load(t, path) {
  const vite = await createServer({ server: { middlewareMode: true, ws: false } });
  t.after(() => vite.close());
  return vite.ssrLoadModule(path);
}

const tag = (html, name, marker) =>
  [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "g"))].map(([match]) => match).find((match) => match.includes(marker));

test("login form keeps a labelled, masked current-password field and a submit button", async (t) => {
  const { LoginGate } = await load(t, "/src/components/LoginGate.jsx");
  const html = renderToStaticMarkup(createElement(LoginGate, { onUnlock() {}, errorMessage: "" }));
  const input = tag(html, "input", 'id="passphrase"');
  assert.ok(input);
  assert.match(input, /type="password"/);
  assert.match(input, /autoComplete="current-password"/i);
  assert.match(input, /value=""/);
  assert.ok(tag(html, "label", 'for="passphrase"'));
  assert.ok(tag(html, "button", 'type="submit"'));
});

test("sign-in screen names no particular company or city", async (t) => {
  const { LoginGate } = await load(t, "/src/components/LoginGate.jsx");
  for (const isCheckingSession of [false, true]) {
    const html = renderToStaticMarkup(createElement(LoginGate, { onUnlock() {}, errorMessage: "", isCheckingSession }));
    assert.doesNotMatch(html, /dude|pickup|montr[eé]al|DWAP/i);
  }
});

test("login form shows the message it is given, including session expiry", async (t) => {
  const { LoginGate } = await load(t, "/src/components/LoginGate.jsx");
  for (const errorMessage of ["Your session expired. Sign in again.", "Dashboard authentication is not configured."]) {
    const html = renderToStaticMarkup(createElement(LoginGate, { onUnlock() {}, errorMessage }));
    assert.ok(html.includes(errorMessage));
  }
});

test("client sign-in posts only the entered passphrase, same-origin and uncached", async (t) => {
  const { login } = await load(t, "/src/lib/api.js");
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, status: 200, json: async () => ({ ok: true, expiresAt: Math.floor(Date.now() / 1000) + 3600 }) };
  };
  await login("  synthetic value  ");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/session");
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.credentials, "same-origin");
  assert.equal(calls[0].options.cache, "no-store");
  assert.deepEqual(JSON.parse(calls[0].options.body), { passphrase: "  synthetic value  " });
});
