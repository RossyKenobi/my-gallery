#!/usr/bin/env node
/**
 * Backfill server-stored `width` and `height` on existing `photos` rows
 * so PhotoSwipe opens immediately at true original aspect ratio without layout jump.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import { neon } from '@neondatabase/serverless';
import sharp from 'sharp';

dotenv.config({ path: '.env.local' });
dotenv.config();

const isDryRun = process.argv.includes('--dry-run');
const DATABASE_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error('Missing POSTGRES_URL (or DATABASE_URL) environment variable.');
  process.exit(1);
}

const sql = neon(DATABASE_URL);

async function loadImageBuffer(imageUrl) {
  if (imageUrl.startsWith('/')) {
    const localPath = path.join(process.cwd(), 'public', imageUrl.replace(/^\/+/, ''));
    return fs.readFile(localPath);
  }
  const res = await fetch(imageUrl);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${imageUrl}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function processRow(row) {
  const { id, image_url: imageUrl } = row;
  try {
    const buf = await loadImageBuffer(imageUrl);
    const meta = await sharp(buf).metadata();
    let width = meta.width || 0;
    let height = meta.height || 0;
    if ((meta.orientation ?? 1) >= 5) {
      [width, height] = [height, width];
    }
    if (width <= 0 || height <= 0) {
      console.warn(`[skip] Photo #${id}: invalid dimensions (${width}x${height})`);
      return false;
    }

    if (isDryRun) {
      console.log(`[dry-run] Photo #${id}: ${width}x${height}`);
      return true;
    }

    const isPortrait = height > width;
    await sql`
      UPDATE photos
      SET width = ${width},
          height = ${height},
          is_portrait = COALESCE(is_portrait, ${isPortrait})
      WHERE id = ${id}
    `;
    console.log(`[ok] Photo #${id}: ${width}x${height}`);
    return true;
  } catch (err) {
    console.warn(`[warn] Photo #${id} (${imageUrl}): ${err.message || err}`);
    return false;
  }
}

async function main() {
  const rows = await sql`
    SELECT id, image_url
    FROM photos
    WHERE width IS NULL OR height IS NULL
    ORDER BY id ASC
  `;

  console.log(`Found ${rows.length} photo(s) missing width/height.`);
  const CONCURRENCY = 6;
  let updated = 0;

  for (let i = 0; i < rows.length; i += CONCURRENCY) {
    const batch = rows.slice(i, i + CONCURRENCY);
    const results = await Promise.all(batch.map(processRow));
    updated += results.filter(Boolean).length;
  }

  console.log(`Done. Updated ${updated}/${rows.length} photo(s).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
