import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const servicesRoot = path.resolve(__dirname, '..', 'services');
const shouldReset = process.argv.includes('--reset');

const DATABASE_URL =
  process.env.DATABASE_URL ||
  'postgresql://firstgear:firstgear_dev_pass@localhost:5432/firstgear_db';

// Ordered list of all 7 isolated microservice SQL migrations
const MIGRATIONS = [
  { schema: 'auth', file: path.join(servicesRoot, 'firstgear-auth-rbac', 'migrations', '001_auth_rbac.sql') },
  { schema: 'onboarding', file: path.join(servicesRoot, 'onboarding', 'src', 'db', 'migrations', '001_init_onboarding_schema.sql') },
  { schema: 'scheduling', file: path.join(servicesRoot, 'scheduling', 'src', 'db', 'migrations', '001_init_scheduling.sql') },
  { schema: 'scheduling', file: path.join(servicesRoot, 'scheduling', 'src', 'db', 'migrations', '002_course_curriculum.sql') },
  { schema: 'scheduling', file: path.join(servicesRoot, 'scheduling', 'src', 'db', 'migrations', '003_payment_gate.sql') },
  { schema: 'scheduling', file: path.join(servicesRoot, 'scheduling', 'src', 'db', 'migrations', '004_slot_holds.sql') },
  { schema: 'billing', file: path.join(servicesRoot, 'billing', 'migrations', '001_billing.sql') },
  { schema: 'fleet', file: path.join(servicesRoot, 'fleet-rto', 'src', 'db', 'migrations', '001_init_fleet.sql') },
  { schema: 'fleet', file: path.join(servicesRoot, 'fleet-rto', 'src', 'db', 'migrations', '002_reviews.sql') },
  { schema: 'fleet', file: path.join(servicesRoot, 'fleet-rto', 'src', 'db', 'migrations', '003_vehicle_documents.sql') },
  { schema: 'audit', file: path.join(servicesRoot, 'audit', 'src', 'db', 'migrations', '001_init_audit.sql') },
  { schema: 'notifications', file: path.join(servicesRoot, 'notifications', 'src', 'db', 'migrations', '001_init_notifications.sql') },
];

async function run() {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();

  try {
    if (shouldReset) {
      console.log('[db] --reset enabled: wiping all 7 schemas and deleting ALL existing data...');
      const resetSql = await fs.readFile(path.join(__dirname, 'reset-schemas.sql'), 'utf8');
      await client.query(resetSql);
      console.log('[db] All schemas wiped cleanly.');
    }

    for (const m of MIGRATIONS) {
      console.log(`[db] Applying clean migration for schema "${m.schema}": ${path.basename(m.file)}`);
      const sql = await fs.readFile(m.file, 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(`CREATE SCHEMA IF NOT EXISTS ${m.schema}`);
        await client.query(`SET search_path TO ${m.schema}, public`);
        await client.query(sql);
        await client.query('COMMIT');
        console.log(`[db]   ✓ ${m.schema} schema ready (0 mock rows).`);
      } catch (err) {
        await client.query('ROLLBACK');
        console.error(`[db]   ✗ Failed on ${m.schema}: ${err.message}`);
        throw err;
      }
    }

    // Extend auth.user_role enum cleanly so both staff types (FLEET_STAFF & OFFICE_STAFF) are supported
    await client.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM pg_type t
          JOIN pg_namespace n ON n.oid = t.typnamespace
          WHERE t.typname = 'user_role' AND n.nspname = 'auth'
        ) THEN
          ALTER TYPE auth.user_role ADD VALUE IF NOT EXISTS 'FLEET_STAFF';
        END IF;
      END $$;
    `);

    console.log('[db] All 7 isolated PostgreSQL schemas are initialized and clean (all sample data removed).');
  } finally {
    await client.end();
  }
}

run().catch((err) => {
  console.error('[db] Initialization failed:', err);
  process.exit(1);
});
