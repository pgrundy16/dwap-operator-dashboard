// @ts-check
// Pure authorization policy. The Apps Script repeats the action allowlist independently (Auth.gs).

/** @typedef {"operator" | "admin"} Role */
/** @typedef {{ roles: readonly Role[], stepUp: boolean, bucket: "read" | "write" | "billing" }} Rule */

/** Every dashboard command the gateway can forward. A new action without a rule is denied and fails the matrix test. @type {Readonly<Record<string, Rule>>} */
export const POLICY = Object.freeze({
  listJobs: { roles: ["operator", "admin"], stepUp: false, bucket: "read" },
  updateBooking: { roles: ["operator", "admin"], stepUp: false, bucket: "write" },
  sendDeposit: { roles: ["operator", "admin"], stepUp: false, bucket: "write" },
  confirmBooking: { roles: ["operator", "admin"], stepUp: false, bucket: "write" },
  completeJob: { roles: ["operator", "admin"], stepUp: false, bucket: "write" },
  verifyDeposit: { roles: ["operator", "admin"], stepUp: false, bucket: "billing" },
  createBilling: { roles: ["operator", "admin"], stepUp: false, bucket: "billing" },
  reconcileBilling: { roles: ["operator", "admin"], stepUp: false, bucket: "billing" },
  communication: { roles: ["operator", "admin"], stepUp: false, bucket: "write" },
  markLost: { roles: ["operator", "admin"], stepUp: false, bucket: "write" },
  cancelBooking: { roles: ["operator", "admin"], stepUp: false, bucket: "write" },
  linkBilling: { roles: ["admin"], stepUp: true, bucket: "billing" },
  correctTerminalReason: { roles: ["admin"], stepUp: true, bucket: "write" },
});

/** Admin-surface actions served by api/admin.js. */
export const ADMIN_ACTIONS = Object.freeze(["listOperators", "invite", "setRole", "suspend", "reinstate", "revokeSessions"]);

export const STEP_UP_SECONDS = 300;

/** Actions that call Square or send messages get a longer budget than a spreadsheet edit. Mirrors SLOW_ACTIONS_ in apps-script/Auth.gs. */
const SLOW = new Set(["sendDeposit", "verifyDeposit", "createBilling", "linkBilling", "reconcileBilling", "communication"]);
/** One number set per action class: the dispatch timeout, the deadline signed into the assertion, and (in the Script) the minimum left to start work.
 * Vercel maxDuration for api/jobs is 30 s. @param {string} action */
export function budgetFor(action) { return SLOW.has(action) ? { dispatchMs: 24000, deadlineSeconds: 22 } : { dispatchMs: 15000, deadlineSeconds: 12 }; }

/**
 * @param {{ role: Role | null, mfaAt: number | null }} principal  mfaAt is epoch seconds of the last verified factor
 * @param {string} action
 * @param {number} nowSeconds
 * @returns {{ allowed: true, rule: Rule } | { allowed: false, reason: "UNKNOWN_ACTION" | "ACTION_DENIED" | "STEP_UP_REQUIRED" }}
 */
export function authorize(principal, action, nowSeconds) {
  const rule = Object.hasOwn(POLICY, action) ? POLICY[action] : undefined;
  if (!rule) return { allowed: false, reason: "UNKNOWN_ACTION" };
  if (!principal.role || !rule.roles.includes(principal.role)) return { allowed: false, reason: "ACTION_DENIED" };
  if (rule.stepUp && (principal.mfaAt === null || nowSeconds - principal.mfaAt > STEP_UP_SECONDS)) return { allowed: false, reason: "STEP_UP_REQUIRED" };
  return { allowed: true, rule };
}

/** @param {{ role: Role | null, mfaAt: number | null }} principal @param {string} action @param {number} nowSeconds */
export function authorizeAdmin(principal, action, nowSeconds) {
  if (!ADMIN_ACTIONS.includes(action)) return /** @type {const} */ ({ allowed: false, reason: "UNKNOWN_ACTION" });
  if (principal.role !== "admin") return /** @type {const} */ ({ allowed: false, reason: "ACTION_DENIED" });
  if (action !== "listOperators" && (principal.mfaAt === null || nowSeconds - principal.mfaAt > STEP_UP_SECONDS)) return /** @type {const} */ ({ allowed: false, reason: "STEP_UP_REQUIRED" });
  return /** @type {const} */ ({ allowed: true });
}
