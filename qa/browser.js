/* global document, innerWidth */
import assert from "node:assert/strict";
import { resolve, sep } from "node:path";
import { existsSync } from "node:fs";
import { chromium, firefox, webkit } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const engines = { chromium, firefox, webkit };
const origin = "https://synthetic.invalid";
const root = resolve("dist");
for (const engine of process.argv[2] ? [process.argv[2]] : Object.keys(engines)) {
  const browser = await engines[engine].launch();
  try {
    for (const width of [1440, 768, 375, 320]) {
      const context = await browser.newContext({ viewport: { width, height: 850 }, serviceWorkers: "block" });
      const page = await context.newPage();
      const violations = [];
      page.on("pageerror", () => violations.push("page error"));
      await context.route("**/*", route => {
        const url = new URL(route.request().url());
        const path = resolve(root, "." + (url.pathname === "/" ? "/index.html" : url.pathname));
        if (url.origin !== origin || url.pathname.startsWith("/api/") || !path.startsWith(root + sep) || !existsSync(path)) {
          violations.push("unexpected request");
          return route.abort();
        }
        return route.fulfill({ path });
      });
      await page.goto(origin + "/?demo=1");
      await page.waitForFunction(() => /^\(\d+\) Operator Dashboard/.test(document.title));
      await page.keyboard.press("Control+k");
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      assert(await dialog.evaluate(el => el.contains(document.activeElement)));
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.evaluate(async () => { await document.fonts.ready; });
      await page.locator("body").evaluate(async body => {
        await Promise.all(body.getAnimations({ subtree: true })
          .filter(animation => animation.effect?.getComputedTiming().endTime !== Infinity)
          .map(animation => animation.finished.catch(() => undefined)));
      });
      const audit = await new AxeBuilder({ page }).analyze();
      assert.deepEqual(audit.violations.filter(v => ["serious", "critical"].includes(v.impact)).map(v => ({ rule: v.id, selectors: v.nodes.map(node => node.target) })), [],
        `Accessibility violations in ${engine} at ${width}px`);
      await page.reload();
      await page.waitForFunction(() => /^\(\d+\) Operator Dashboard/.test(document.title));
      assert.deepEqual(violations, []);
      await context.close();

      // Hosted sign-in screen (no demo): the only /api request answered is the signed-out session probe; nothing is submitted.
      const signIn = await browser.newContext({ viewport: { width, height: 850 }, serviceWorkers: "block" });
      const login = await signIn.newPage();
      const loginViolations = [];
      login.on("pageerror", () => loginViolations.push("page error"));
      await signIn.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.origin === origin && url.pathname === "/api/session" && route.request().method() === "GET") {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, authenticated: false, expiresAt: null }) });
        }
        const path = resolve(root, "." + (url.pathname === "/" ? "/index.html" : url.pathname));
        if (url.origin !== origin || url.pathname.startsWith("/api/") || !path.startsWith(root + sep) || !existsSync(path)) {
          loginViolations.push("unexpected request");
          return route.abort();
        }
        return route.fulfill({ path });
      });
      await login.goto(origin + "/");
      const button = login.getByRole("button", { name: /continue to sign in/i });
      await button.waitFor();
      // The primary action spans the content column (finding F4) and nothing overflows.
      const [buttonWidth, columnWidth] = await button.evaluate(el => [el.getBoundingClientRect().width, el.parentElement?.getBoundingClientRect().width ?? 0]);
      assert(Math.abs(buttonWidth - columnWidth) <= 1, `sign-in button spans its column in ${engine} at ${width}px (${buttonWidth} vs ${columnWidth})`);
      assert(await login.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const loginAudit = await new AxeBuilder({ page: login }).analyze();
      assert.deepEqual(loginAudit.violations.filter(v => ["serious", "critical"].includes(v.impact)).map(v => v.id), [], `Sign-in accessibility violations in ${engine} at ${width}px`);
      assert.deepEqual(loginViolations, []);
      await signIn.close();
      console.log(engine, width, "demo, title, shortcut, focus, overflow, axe, reload passed; sign-in layout and axe passed");
    }
  } finally {
    await browser.close();
  }
}
