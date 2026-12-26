import pg from 'pg';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

const { Pool, types } = pg;

// Return PostgreSQL DATE columns as plain 'YYYY-MM-DD' strings (avoid timezone drift).
types.setTypeParser(1082, (val) => val);

export const pool = new Pool({
  connectionString: env.databaseUrl,
  max: env.pgPoolMax,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

// Keep schema isolated on every new pooled client.
pool.on('connect', (client) => {
  const schema = env.pgSchema.replace(/[^a-zA-Z0-9_]/g, '');
  client.query(`SET search_path TO ${schema}, public`).catch((err) => {
    logger.error('Failed to set search_path on DB client', { error: err.message });
  });
});

pool.on('error', (err) => {
  logger.error('Unexpected PostgreSQL pool error', { error: err.message });
});

/**
 * Execute callback inside an atomic PostgreSQL transaction.
 */
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      logger.error('Transaction rollback failed', { error: rollbackErr.message });
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function checkDbHealth() {
  const start = Date.now();
  try {
    const { rows } = await pool.query('SELECT NOW() AS now, current_schema() AS schema');
    return {
      status: 'up',
      latencyMs: Date.now() - start,
      schema: rows[0]?.schema || env.pgSchema,
    };
  } catch (err) {
    return {
      status: 'down',
      latencyMs: Date.now() - start,
      error: err.message,
    };
  }
}
