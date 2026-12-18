// @ts-check
import pg from "pg";

/** @typedef {{ query: (sql: string, params?: unknown[]) => Promise<{ rows: any[], rowCount?: number | null }> }} Queryable */
/** @typedef {Queryable & { end?: () => Promise<void>, tx: <T>(fn: (q: Queryable) => Promise<T>) => Promise<T> }} Db */

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Validates IDENTITY_DATABASE_URL and returns the URL the pool may use. Remote hosts must use verified TLS: `sslmode=require` is
 * rewritten to `verify-full` (pg 8 already treats it so; pg 9 will not), and `disable`, `allow`, `prefer`, `no-verify` or a missing
 * `sslmode` are refused. A plaintext local database is accepted only outside production (tests, development).
 * @param {string} value @param {{ production: boolean }} options @returns {string} */
export function identityDatabaseUrl(value, options) {
  const url = new URL(value);
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") throw Error("Invalid identity database URL.");
  const sslmode = url.searchParams.get("sslmode");
  if (LOCAL_HOSTS.has(url.hostname) && !options.production) return url.href;
  if (sslmode !== "require" && sslmode !== "verify-full") throw Error("Identity database must use verified TLS (sslmode=verify-full).");
  if (url.searchParams.has("sslrootcert") || url.searchParams.has("uselibpqcompat")) throw Error("Unsupported identity database TLS option.");
  url.searchParams.set("sslmode", "verify-full");
  return url.href;
}

/** Production connection to the private identity database. Pass a URL from identityDatabaseUrl() so TLS verification stays on. @param {string} url @returns {Db} */
export function connectPostgres(url) {
  const pool = new pg.Pool({
    connectionString: url, max: 3, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000,
    statement_timeout: 8000, idle_in_transaction_session_timeout: 8000,
  });
  return {
    end: () => pool.end(),
    query: (sql, params) => pool.query(sql, params),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await fn({ query: (sql, params) => client.query(sql, params) });
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
