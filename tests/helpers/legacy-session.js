import { identityHarness } from "./identity.js";
import { readJson } from "../../server/json.js";
import { setRuntime } from "../../server/identity/runtime.js";
import { after } from "node:test";

after(async () => { if (harness) { await harness.close(); harness = undefined; } });

// Gateway suites written for the single shared passphrase still exercise the job gateway. This shim signs in a synthetic administrator
// through the real OIDC/session code and answers the old login shape, so those suites now run against individual sessions.
let harness;
let counter = 0;

export async function legacyHarness() {
  if (!harness) {
    harness = await identityHarness({ live: true });
    await harness.invite("alice@example.test", "admin");
    harness.config.secure = false;
    harness.config.budgets = { read: 10000, write: 10000, billing: 10000, billingEnv: 10000 };
  }
  setRuntime(harness.rt);
  return harness;
}

export default async function sessionHandler(req, res) {
  const h = await legacyHarness();
  if (req.method !== "POST") {
    const real = (await import("../../api/session.js")).default;
    return real(req, res);
  }
  if (req.headers?.origin !== "https://dashboard.example") { res.status(403).json({ ok: false, error: "Request origin was rejected." }); return res; }
  const parsed = await readJson(req, 8192);
  if (parsed.status !== 200) { res.status(parsed.status).json({ ok: false, error: "Invalid login request." }); return res; }
  const body = parsed.value;
  if (!body || typeof body !== "object" || Object.keys(body).length !== 1 || typeof body.passphrase !== "string") { res.status(400).json({ ok: false, error: "Invalid login request." }); return res; }
  req = { ...req, body };
  const origin = req.headers?.origin;
  if (origin !== "https://dashboard.example") { res.status(403).json({ ok: false, error: "Request origin was rejected." }); return res; }
  if (req.body.passphrase !== process.env.DASHBOARD_PASSPHRASE) { res.status(401).json({ ok: false, error: "Incorrect passphrase." }); return res; }
  counter += 1;
  const result = await h.login({ network: `198.51.100.${counter % 250}`, claims: { sub: "auth0|alice" } });
  if (!result.session) { res.status(401).json({ ok: false, error: "Incorrect passphrase." }); return res; }
  res.setHeader("set-cookie", result.session + "; HttpOnly; SameSite=Strict; Path=/api");
  res.status(200).json({ ok: true, expiresAt: Math.floor(Date.now() / 1000) + 28800 });
  return res;
}
