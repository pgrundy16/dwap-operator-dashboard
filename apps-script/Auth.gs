function assertAuthorized_(request) {
  var configuredToken = getConfig_().apiToken;
  if (!configuredToken || configuredToken.length < 32) {
    throw new Error("Dashboard API token is not configured.");
  }

  var candidate = request && request.token;

  if (typeof candidate !== "string" || !constantTimeEquals_(candidate, String(configuredToken))) {
    throw new Error("Unauthorized.");
  }
}

function constantTimeEquals_(left, right) {
  left = String(left || "");
  right = String(right || "");
  var difference = left.length ^ right.length;
  var maxLength = Math.max(left.length, right.length);
  for (var i = 0; i < maxLength; i += 1) {
    difference |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  }
  return difference === 0;
}

// Independent allowlist: which roles may run which action, and which need a recent second factor. Mirrors server/identity/policy.js.
var ACTION_RULES_ = {
  listJobs: { roles: ["operator", "admin"], stepUp: false },
  updateBooking: { roles: ["operator", "admin"], stepUp: false },
  sendDeposit: { roles: ["operator", "admin"], stepUp: false },
  confirmBooking: { roles: ["operator", "admin"], stepUp: false },
  completeJob: { roles: ["operator", "admin"], stepUp: false },
  verifyDeposit: { roles: ["operator", "admin"], stepUp: false },
  createBilling: { roles: ["operator", "admin"], stepUp: false },
  reconcileBilling: { roles: ["operator", "admin"], stepUp: false },
  communication: { roles: ["operator", "admin"], stepUp: false },
  markLost: { roles: ["operator", "admin"], stepUp: false },
  cancelBooking: { roles: ["operator", "admin"], stepUp: false },
  linkBilling: { roles: ["admin"], stepUp: true },
  correctTerminalReason: { roles: ["admin"], stepUp: true }
};
var STEP_UP_SECONDS_ = 300;
var ASSERTION_AUDIENCE_ = "dwap-dashboard-script";
var currentActor_ = null;

function canonicalJson_(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson_).join(",") + "]";
  if (value !== null && typeof value === "object") {
    return "{" + Object.keys(value).sort().filter(function (key) { return value[key] !== undefined; })
      .map(function (key) { return JSON.stringify(key) + ":" + canonicalJson_(value[key]); }).join(",") + "}";
  }
  return JSON.stringify(value);
}

function sha256Hex_(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8)
    .map(function (b) { return ("0" + ((b + 256) % 256).toString(16)).slice(-2); }).join("");
}

function padBase64_(value) {
  while (value.length % 4) value += "=";
  return value;
}

// Verifies the gateway's one-use assertion and returns the authenticated actor. Every failure is the same generic error.
function verifyAssertion_(payload) {
  var props = getConfig_();
  if (!props.relayKey || props.relayKey.length < 32 || !props.scopeId) throw new Error("Dashboard relay is not configured.");
  var failure = new Error("Unauthorized.");
  var assertion = payload && payload.assertion;
  if (typeof assertion !== "string" || assertion.length > 4096) throw failure;
  var parts = assertion.split(".");
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]+$/.test(parts[1])) throw failure;
  var expected = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0], props.relayKey)).replace(/=+$/, "");
  if (!constantTimeEquals_(parts[1], expected)) throw failure;
  var claims;
  try {
    claims = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(padBase64_(parts[0]))).getDataAsString());
  } catch (error) { throw failure; }
  var nowSeconds = Math.floor(new Date().getTime() / 1000);
  var rule = Object.prototype.hasOwnProperty.call(ACTION_RULES_, payload.action) ? ACTION_RULES_[payload.action] : null;
  if (!rule) throw new Error("Unsupported action: " + String(payload.action).slice(0, 40));
  if (!claims || claims.v !== 1 || claims.aud !== ASSERTION_AUDIENCE_ || typeof claims.jti !== "string" ||
      typeof claims.sub !== "string" || !/^[0-9a-f-]{36}$/.test(claims.sub) || typeof claims.op !== "string") throw failure;
  if (typeof claims.iat !== "number" || typeof claims.exp !== "number" || typeof claims.dl !== "number" ||
      nowSeconds >= claims.exp || nowSeconds < claims.iat - 30 || nowSeconds > claims.dl) throw failure;
  if (claims.act !== payload.action || claims.scp !== props.scopeId || (claims.rid || null) !== (typeof payload.requestId === "string" ? payload.requestId : null)) throw failure;
  if (rule.roles.indexOf(claims.role) === -1) throw failure;
  if (rule.stepUp && (typeof claims.mfa !== "number" || nowSeconds - claims.mfa > STEP_UP_SECONDS_ + 30)) throw failure;
  var business = {};
  Object.keys(payload).forEach(function (key) { if (key !== "token" && key !== "assertion") business[key] = payload[key]; });
  if (claims.dig !== sha256Hex_(canonicalJson_(business))) throw failure;
  return { id: claims.sub, role: claims.role, operationId: claims.op, action: claims.act, deadline: claims.dl, jti: claims.jti, claimed: false };
}

// One-use assertion. Claimed while holding the script lock (or immediately for the lock-free read) so check-and-record cannot interleave.
function claimAssertion_() {
  if (!currentActor_ || currentActor_.claimed) return;
  var cache = CacheService.getScriptCache();
  if (cache.get("jti:" + currentActor_.jti)) throw new Error("Unauthorized.");
  cache.put("jti:" + currentActor_.jti, "1", 120);
  currentActor_.claimed = true;
}

// Actions that call Square or send messages need more time than a spreadsheet edit. Mirrors budgetFor() in server/identity/policy.js.
var SLOW_ACTIONS_ = { sendDeposit: true, verifyDeposit: true, createBilling: true, linkBilling: true, reconcileBilling: true, communication: true };
function minLockBudgetMs_() {
  return currentActor_ && SLOW_ACTIONS_[currentActor_.action] ? 8000 : 4000;
}

function lockBusyError_() {
  var error = new Error("The workbook is busy. Try again in a moment.");
  error.lockBusy_ = true; // only this marker, never message text, proves that nothing ran
  return error;
}

// The only way to take the script lock. Refuses before waiting when too little of the gateway deadline remains, treats a lock timeout as
// "nothing attempted", and records the one-use assertion only once the lock is held.
function acquireLock_(defaultMs) {
  var lock = LockService.getScriptLock();
  if (currentActor_ && typeof currentActor_.deadline === "number" && currentActor_.deadline * 1000 - new Date().getTime() < minLockBudgetMs_()) throw lockBusyError_();
  try { lock.waitLock(lockWaitMs_(defaultMs)); } catch (error) { throw lockBusyError_(); }
  try { claimAssertion_(); } catch (error) { lock.releaseLock(); throw error; }
  return lock;
}

// The gateway abandons a request about 15 s after it starts. Never queue for the lock past that point: a wait that outlives the caller
// ends in an answer nobody receives. Leave two seconds for the readback after the lock is won. A timeout here proves nothing was written.
function lockWaitMs_(defaultMs) {
  if (!currentActor_ || typeof currentActor_.deadline !== "number") return defaultMs;
  var remaining = currentActor_.deadline * 1000 - new Date().getTime();
  return Math.max(1000, Math.min(defaultMs, remaining - 2000));
}
