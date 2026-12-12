#!/usr/bin/env node
/**
 * Idempotent v3.0 schema migration for Silent Flânerie:
 * - users.profile_config JSONB NOT NULL DEFAULT '{}'::jsonb
 * - stacks.unlisted_token VARCHAR(64)
 * - photos.width INTEGER, photos.height INTEGER
 */
import dotenv from 'dotenv';
import { neon } from '@neondatabase/serverless';

dotenv.config({ path: '.env.local' });
dotenv.config();

const DATABASE_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('Missing POSTGRES_URL (or DATABASE_URL) environment variable.');
  process.exit(1);
}

const sql = neon(DATABASE_URL);

async function main() {
  console.log('Running v3.0 additive schema migration...');

  await sql`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS profile_config JSONB NOT NULL DEFAULT '{}'::jsonb
  `;

  await sql`
    ALTER TABLE stacks
    ADD COLUMN IF NOT EXISTS unlisted_token VARCHAR(64)
  `;

  await sql`
    ALTER TABLE photos
    ADD COLUMN IF NOT EXISTS width INTEGER,
    ADD COLUMN IF NOT EXISTS height INTEGER
  `;

  const verified = await sql`
    SELECT table_name, column_name, data_type
    FROM information_schema.columns
    WHERE (table_name = 'users' AND column_name = 'profile_config')
       OR (table_name = 'stacks' AND column_name = 'unlisted_token')
       OR (table_name = 'photos' AND column_name IN ('width', 'height'))
    ORDER BY table_name, column_name
  `;

  console.log('Verified v3.0 columns:');
  for (const row of verified) {
    console.log(`  ${row.table_name}.${row.column_name} (${row.data_type})`);
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
