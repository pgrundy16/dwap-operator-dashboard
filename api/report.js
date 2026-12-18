// @ts-check
import { noStore } from "../server/auth.js";
import { limited, networkAddress, sameOrigin } from "../server/identity/guard.js";
import { getRuntime } from "../server/identity/runtime.js";
import { readJson } from "../server/json.js";
import { startTrace } from "../server/telemetry.js";

export const config = { api: { bodyParser: false } };

const KINDS = /** @type {Record<string, string>} */ ({ render: "UI_RENDER", unhandled: "UI_UNHANDLED", rejection: "UI_REJECTION", transport: "UI_TRANSPORT", decode: "UI_DECODE" });
/** Reports accepted per minute across all addresses. A real fault storm needs only a few samples. */
export const REPORT_ENV_BUDGET = 60;
const NAMES = new Set(["Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "TimeoutError", "AbortError"]);

/** Browser fault collector. Untrusted by construction: same origin only, 512-byte body, closed schema, per-address rate limit, fixed 204 answer.
 * It records an error class and a bounded reference, never a message, stack, URL, form value or record text.
 * @param {import("../server/http.js").Request} req @param {import("../server/http.js").Response} res */
export default async function handler(req, res) {
  noStore(res);
  const trace = startTrace(res, "report", "report");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ ok: false }); }
  try {
    const rt = getRuntime();
    if (!sameOrigin(req, rt.config.origins)) { trace.event("origin", "denied", "ORIGIN_DENIED"); return res.status(403).json({ ok: false }); }
    const parsed = await readJson(req, 512);
    const body = parsed.status === 200 && parsed.value && typeof parsed.value === "object" && !Array.isArray(parsed.value) ? /** @type {Record<string, unknown>} */ (parsed.value) : null;
    const keys = body ? Object.keys(body) : [];
    if (!body || keys.some(key => !["kind", "name", "ref"].includes(key)) || typeof body.kind !== "string" || !Object.hasOwn(KINDS, body.kind) ||
        (body.name !== undefined && (typeof body.name !== "string" || !NAMES.has(body.name))) || (body.ref !== undefined && (typeof body.ref !== "string" || !/^[0-9a-f]{8}$/.test(body.ref)))) {
      trace.event("report", "denied", "INVALID_INPUT");
      return res.status(400).json({ ok: false });
    }
    // Drop silently when over budget or the limiter is down: a fault flood must never become a second outage.
    // Environment ceiling first: it is one counter row, so a distributed flood over the ceiling never creates per-address rows (finding F3).
    const quiet = /** @type {any} */ ({ setHeader() {}, status() { return this; }, json() {} });
    const dropped = await limited(rt, req, quiet, "ui-report-env", "all", REPORT_ENV_BUDGET, 60, trace.id) ||
      await limited(rt, req, quiet, "ui-report", networkAddress(req), 20, 60, trace.id);
    if (dropped) { trace.event("ratelimit", "denied", "RATE_LIMITED"); return res.status(204).end(); }
    trace.event("report", "failed", /** @type {any} */ (KINDS[body.kind]));
    return res.status(204).end();
  } catch {
    trace.event("report", "failed", "SERVICE_CONFIGURATION");
    return res.status(204).end();
  }
}
