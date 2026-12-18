// Real multi-connection Postgres evidence for the concurrency rules the single-connection PGlite harness cannot exercise.
// Runs only when IDENTITY_TEST_DATABASE_URL points at a disposable database (CI provides a service container).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { connectPostgres } from "../server/identity/db.js";
import { createStore } from "../server/identity/store.js";

const url = process.env.IDENTITY_TEST_DATABASE_URL;
const skip = url ? false : "IDENTITY_TEST_DATABASE_URL is not set (disposable Postgres required)";

async function admins(store, scopeId, count) {
  const now = new Date();
  const ids = [];
  for (let i = 0; i < count; i++) {
    const email = `admin${i}-${randomUUID()}@example.test`;
    const id = await store.invite({ email, role: "admin", scopeId, invitedBy: null, expiresAt: new Date(now.getTime() + 86400_000), now });
    assert.ok(await store.bindInvitation(email, "https://issuer.example.test/", `auth0|synthetic-${randomUUID()}`, now));
    ids.push(id);
  }
  return ids;
}

test("real Postgres: concurrent mutual demotion or suspension never leaves zero administrators", { skip }, async () => {
  const db = connectPostgres(url);
  const store = createStore(db);
  try {
    await store.migrate();
    for (let round = 0; round < 20; round++) {
      const scopeId = `race-${randomUUID().slice(0, 8)}`;
      await store.ensureScope(scopeId, "race test");
      const [a, b] = await admins(store, scopeId, 2);
      const now = new Date();
      const mode = round % 2;
      const results = await Promise.allSettled(mode === 0
        ? [store.setRole({ operatorId: b, scopeId, role: "operator", by: a, now }), store.setRole({ operatorId: a, scopeId, role: "operator", by: b, now })]
        : [store.deactivate({ operatorId: b, scopeId, to: "suspended", by: a, now }), store.deactivate({ operatorId: a, scopeId, to: "suspended", by: b, now })]);
      assert.equal(results.filter(r => r.status === "fulfilled").length, 1, `round ${round}: exactly one change wins`);
      assert.equal(results.find(r => r.status === "rejected").reason.code, "LAST_ADMIN");
      const remaining = (await store.listOperators(scopeId)).filter(o => o.role === "admin" && o.state === "active");
      assert.equal(remaining.length, 1, `round ${round}: one active administrator remains`);
    }
  } finally { await db.end?.(); }
});

test("real Postgres: an invitation binds exactly once under concurrent first sign-ins", { skip }, async () => {
  const db = connectPostgres(url);
  const store = createStore(db);
  try {
    await store.migrate();
    const scopeId = `bind-${randomUUID().slice(0, 8)}`;
    await store.ensureScope(scopeId, "bind test");
    const email = `pending-${randomUUID()}@example.test`;
    const now = new Date();
    await store.invite({ email, role: "operator", scopeId, invitedBy: null, expiresAt: new Date(now.getTime() + 86400_000), now });
    const results = await Promise.all([1, 2, 3].map(n => store.bindInvitation(email, "https://issuer.example.test/", `auth0|synthetic-${randomUUID()}-${n}`, now)));
    assert.equal(results.filter(Boolean).length, 1);
  } finally { await db.end?.(); }
});
