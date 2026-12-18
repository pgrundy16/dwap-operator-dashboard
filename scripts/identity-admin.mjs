// Operator-run bootstrap and recovery tool for the private identity database. It never prints secrets and has no network listener.
//   IDENTITY_DATABASE_URL=... node scripts/identity-admin.mjs <command>
//   migrate | scope <id> <label> | invite <email> <operator|admin> [scope] | list [scope] | audit [count]
//   suspend <operatorId> [scope] | reinstate <operatorId> [scope] | revoke-sessions <operatorId>
import { connectPostgres, identityDatabaseUrl } from "../server/identity/db.js";
import { createStore } from "../server/identity/store.js";

const [command, ...args] = process.argv.slice(2);
const url = process.env.IDENTITY_DATABASE_URL;
if (!url || !command) {
  console.error("Set IDENTITY_DATABASE_URL and pass a command: migrate | scope | invite | list | audit | suspend | reinstate | revoke-sessions");
  process.exit(2);
}
let safeUrl;
// Same TLS rule as the gateway: a remote database needs sslmode=verify-full (or require); plaintext only for a local test database.
try { safeUrl = identityDatabaseUrl(url, { production: false }); } catch (error) { console.error(error instanceof Error ? error.message : "Invalid identity database URL."); process.exit(2); }
const db = connectPostgres(safeUrl);
const store = createStore(db);
const scopeId = process.env.DASHBOARD_SCOPE_ID || "dwap";
const now = new Date();
const note = (/** @type {string} */ action) => store.audit({ at: now, correlationId: "cli", actorId: "cli:operator", action: "cli." + action, scopeId, result: "ok" });

try {
  if (command === "migrate") { await store.migrate(); console.log("Schema is current."); }
  else if (command === "scope") { await store.ensureScope(args[0] ?? scopeId, args[1] ?? "DWAP operating workbook"); await note("scope"); console.log("Scope ready."); }
  else if (command === "invite") {
    const [email, role, scope = scopeId] = args;
    if (!email || (role !== "operator" && role !== "admin")) throw Error("Usage: invite <email> <operator|admin> [scope]");
    await store.invite({ email, role, scopeId: scope, invitedBy: null, expiresAt: new Date(now.getTime() + 7 * 86400_000), now });
    await note("invite");
    console.log("Invitation recorded. Create the matching user in the identity provider (signups stay disabled); it binds on first verified sign-in within 7 days.");
  } else if (command === "list") { console.table(await store.listOperators(args[0] ?? scopeId)); }
  else if (command === "audit") {
    const { rows } = await db.query("SELECT at, actor_id, action, result, code, target_ref FROM audit_events ORDER BY id DESC LIMIT $1", [Math.min(200, Number(args[0]) || 50)]);
    console.table(rows);
  } else if (command === "suspend") {
    await store.deactivate({ operatorId: args[0] ?? "", scopeId: args[1] ?? scopeId, to: "suspended", by: null, now });
    await note("suspend"); console.log("Suspended; sessions revoked. Also block the user in the identity provider.");
  } else if (command === "reinstate") {
    await store.reinstate({ operatorId: args[0] ?? "", scopeId: args[1] ?? scopeId, by: null, now });
    await note("reinstate"); console.log("Reinstated. Reset the factor in the identity provider first; sign-in still requires fresh MFA.");
  } else if (command === "revoke-sessions") {
    console.log("Revoked", await store.revokeOperatorSessions(args[0] ?? "", "cli_revoked", now), "session(s).");
    await note("revoke-sessions");
  } else throw Error("Unknown command.");
  process.exit(0);
} catch (error) {
  console.error(error instanceof Error ? error.message : "Failed.");
  process.exit(1);
}
