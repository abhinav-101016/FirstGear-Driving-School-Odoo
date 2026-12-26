import pg from 'pg';
import { env } from './env.js';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: env.DB_POOL_MAX,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

// Isolate every connection to the `onboarding` schema so queries never leak across modules
pool.on('connect', (client) => {
  client.query(`SET search_path TO ${env.DB_SCHEMA}, public`).catch((err) => {
    console.error('[DB] Failed to set search_path:', err.message);
  });
});

pool.on('error', (err) => {
  console.error('[DB] Unexpected idle client error:', err.message);
});

export async function query(text, params = []) {
  return pool.query(text, params);
}

export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query(`SET search_path TO ${env.DB_SCHEMA}, public`);
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function checkDbHealth() {
  try {
    await pool.query('SELECT 1');
    return { status: 'up', schema: env.DB_SCHEMA };
  } catch (err) {
    return { status: 'down', error: err.message };
  }
}
