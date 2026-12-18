// @ts-check
import { timingSafeEqual, createHash } from "node:crypto";
import { noStore } from "../server/auth.js";
import { getRuntime } from "../server/identity/runtime.js";
import { validAppsScriptUrl } from "../server/appsScript.js";
import { startTrace } from "../server/telemetry.js";

/** Liveness and readiness for external monitors (docs/m6.5/RUNBOOK.md). No rows, configuration values or provider calls with effects.
 * Public: build shell probe only. With `Authorization: Bearer $HEALTH_PROBE_TOKEN`: dependency readiness (configuration shape + identity database ping).
 * The Script, Sheets and Square are judged from recent request outcomes in the logs, never by an active call that could create an effect.
 * @param {import("../server/http.js").Request} req @param {import("../server/http.js").Response} res */
export default async function handler(req, res) {
  noStore(res);
  const trace = startTrace(res, "health", "health");
  // HEAD is the default of many uptime checkers: answer the public shell probe with headers only (finding F5).
  if (req.method === "HEAD") { trace.event("probe", "ok", "OK"); return res.status(200).end(); }
  if (req.method !== "GET") { res.setHeader("Allow", "GET, HEAD"); return res.status(405).json({ ok: false }); }
  const sha = String(process.env.VERCEL_GIT_COMMIT_SHA || "");
  const build = /^[0-9a-f]{40}$/.test(sha) ? sha.slice(0, 12) : "unknown";
  const supplied = String(req.headers.authorization || "");
  const expected = process.env.HEALTH_PROBE_TOKEN || "";
  const digest = (/** @type {string} */ v) => createHash("sha256").update(v).digest();
  const deep = expected.length >= 32 && supplied.startsWith("Bearer ") && timingSafeEqual(digest(supplied.slice(7)), digest(expected));
  if (!deep) { trace.event("probe", "ok", "OK"); return res.status(200).json({ ok: true, build }); }

  /** @type {Record<string, "ok" | "fail">} */
  const checks = {};
  /** @type {import("../server/identity/runtime.js").Runtime | null} */
  let rt = null;
  try { rt = getRuntime(); checks.configuration = "ok"; } catch { checks.configuration = "fail"; }
  checks.scriptTarget = validAppsScriptUrl(process.env.DASHBOARD_APPS_SCRIPT_URL || "") && (process.env.DASHBOARD_API_TOKEN || "").length >= 32 ? "ok" : "fail";
  if (rt) {
    try { await Promise.race([rt.store.ping(), new Promise((_, reject) => setTimeout(() => reject(new Error("slow")), 3000))]); checks.identityDatabase = "ok"; }
    catch { checks.identityDatabase = "fail"; }
  } else checks.identityDatabase = "fail";
  const ok = Object.values(checks).every(value => value === "ok");
  trace.event("probe", ok ? "ok" : "failed", ok ? "OK" : "PROBE_FAILED", { provider: "postgres" });
  return res.status(ok ? 200 : 503).json({ ok, build, checks });
}
