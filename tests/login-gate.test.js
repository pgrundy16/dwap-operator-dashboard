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

test("sign-in screen starts hosted sign-in and never collects a password itself", async (t) => {
  const { LoginGate } = await load(t, "/src/components/LoginGate.jsx");
  const html = renderToStaticMarkup(createElement(LoginGate, { onUnlock() {}, errorMessage: "" }));
  assert.equal(tag(html, "input", ""), undefined, "no input fields on the dashboard's own page");
  assert.doesNotMatch(html, /type="password"/);
  assert.ok(tag(html, "button", 'type="button"'));
  assert.doesNotMatch(html, /second factor/i, "the second factor is optional, so the screen must not promise one");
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

test("client sign-in asks the server to start hosted sign-in and follows only an HTTPS provider address", async (t) => {
  const { startSignIn } = await load(t, "/src/lib/api.js");
  const originalFetch = globalThis.fetch, originalWindow = globalThis.window;
  t.after(() => { globalThis.fetch = originalFetch; globalThis.window = originalWindow; });
  const calls = [], visited = [];
  globalThis.window = { location: { search: "", assign: (url) => visited.push(url) } };
  let redirect = "https://login.example/authorize?state=abc";
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, status: 200, json: async () => ({ ok: true, redirect }) };
  };
  await startSignIn();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/session");
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.credentials, "same-origin");
  assert.equal(calls[0].options.cache, "no-store");
  assert.deepEqual(JSON.parse(calls[0].options.body), { action: "start" });
  assert.deepEqual(visited, ["https://login.example/authorize?state=abc"]);
  for (redirect of ["http://login.example/authorize", "javascript:alert(1)", "https://user:pw@login.example/", "not a url"]) {
    await assert.rejects(startSignIn(), /Invalid sign-in response/);
  }
  assert.equal(visited.length, 1);
});

test("browser errors keep the server's code, effect and reference, and a timeout is an unknown outcome", async (t) => {
  const { getSession, logout } = await load(t, "/src/lib/api.js");
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => ({ ok: false, status: 502, json: async () => ({ ok: false, error: "The job service is unavailable.", code: "UPSTREAM_UNAVAILABLE", effect: "unknown", correlationId: "3f2c1a9e-0000-4000-8000-000000000000", next: "inspect" }) });
  await assert.rejects(logout(), (error) => error.status === 502 && error.code === "UPSTREAM_UNAVAILABLE" && error.effect === "unknown" && /Reference 3f2c1a9e/.test(error.message));
  globalThis.fetch = async () => { throw Object.assign(new Error("aborted"), { name: "TimeoutError" }); };
  await assert.rejects(getSession(), (error) => error.status === 0 && error.code === "DEADLINE_EXCEEDED" && !/aborted/.test(error.message));
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, authenticated: true, expiresAt: Math.floor(Date.now() / 1000) + 60, operator: { name: "A", role: "owner" }, stepUpUntil: 1 }) });
  await assert.rejects(getSession(), /Invalid session response/);
});
