// @ts-check
import pg from "pg";

/** @typedef {{ query: (sql: string, params?: unknown[]) => Promise<{ rows: any[], rowCount?: number | null }> }} Queryable */
/** @typedef {Queryable & { end?: () => Promise<void>, tx: <T>(fn: (q: Queryable) => Promise<T>) => Promise<T> }} Db */

/** Production connection to the private identity database. TLS verification stays on. @param {string} url @returns {Db} */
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
