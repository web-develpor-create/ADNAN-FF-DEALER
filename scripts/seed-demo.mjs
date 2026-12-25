#!/usr/bin/env node
/**
 * Seeds the LOCAL DEV database with a few sample listings so the preview
 * marketplace is not empty. Production databases only get the schema
 * migration — this script is for the sandbox preview only.
 */
import { Client } from 'pg';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import fs from 'node:fs';

const DB = process.env.DATABASE_URL || 'postgresql://adnan:adnan@127.0.0.1:5433/adnan_ff';

const SAMPLES = [
  {
    type: 'sell', title: 'Mythic Level 62 — 3 Rare Bundles + Evo AK47', price: 25000, level: 62, rank: 'Mythic',
    desc: 'Selling my main Free Fire account. Mythic rank season 42, level 62 with 3 rare bundles (Hip Hop, Cobra, Blue Flame), Evo AK47 at level 7, 15,000 diamonds left. Email access available with the deal. Screenshots are real and recent.',
    shots: ['/tmp/test-shots/shot1.png', '/tmp/test-shots/shot2.png']
  },
  {
    type: 'sell', title: 'Heroic Level 45 Starter Account — Cheap', price: 6500, level: 45, rank: 'Heroic',
    desc: 'Clean Heroic account for quick sale. Level 45, 2 bundles, DJ character unlocked, 2,500 diamonds. No ban history, first owner. Ideal for players starting ranked push.',
    shots: ['/tmp/test-shots/shot3.png']
  },
  {
    type: 'buy', title: 'Wanted: Diamond Rank Level 30+ under PKR 8000', price: 8000, level: 30, rank: 'Diamond',
    desc: 'Looking to buy a Diamond rank account, level 30 or above, with at least 1 bundle and any evo gun. Budget up to PKR 8,000. Payment via JazzCash or Easypaisa after verification with admin.',
    shots: ['/tmp/test-shots/shot1.png']
  },
  {
    type: 'sell', title: 'Grandmaster Level 78 — Full Loaded Collection', price: 55000, level: 78, rank: 'Grandmaster',
    desc: 'Top-tier Grandmaster account. Level 78, 6 legendary bundles, all characters unlocked, maxed Evo gun collection, 40,000+ diamonds worth of items. Serious buyers only — deal handled securely through admin chat.',
    shots: ['/tmp/test-shots/shot2.png', '/tmp/test-shots/shot3.png']
  }
];

const client = new Client({
  connectionString: DB,
  ssl: /localhost|127\.0\.0\.1/.test(DB) ? false : { rejectUnauthorized: false }
});

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function publicId() {
  let id = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) id += alphabet[bytes[i] % alphabet.length];
  return `FF-${id}`;
}

async function main() {
  await client.connect();

  // demo seller account
  const existing = await client.query("SELECT id FROM users WHERE username = 'ff_seller_demo'");
  let sellerId;
  if (existing.rows.length > 0) {
    sellerId = existing.rows[0].id;
  } else {
    const hash = await bcrypt.hash('DemoSeller@2026', 10);
    const inserted = await client.query(
      `INSERT INTO users (email, username, password_hash, role)
       VALUES ('demo.seller@adnanffdealer.com', 'ff_seller_demo', $1, 'user')
       ON CONFLICT (email) DO NOTHING RETURNING id`,
      [hash]
    );
    sellerId = inserted.rows[0].id;
  }

  // avoid duplicate seeding
  const already = await client.query('SELECT COUNT(*)::int AS n FROM listings');
  if (already.rows[0].n > 0) {
    console.log('[seed] listings already exist — skipping sample data');
    await client.end();
    return;
  }

  for (const s of SAMPLES) {
    const res = await client.query(
      `INSERT INTO listings (public_id, user_id, listing_type, title, price, account_level, rank, description, status, views)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'published', $9) RETURNING id`,
      [publicId(), sellerId, s.type, s.title, s.price, s.level, s.rank, s.desc, Math.floor(Math.random() * 90) + 5]
    );
    const listingId = res.rows[0].id;
    let order = 0;
    for (const shot of s.shots) {
      const data = fs.readFileSync(shot);
      await client.query(
        `INSERT INTO listing_images (listing_id, mime_type, byte_size, data, sort_order)
         VALUES ($1, 'image/png', $2, $3, $4)`,
        [listingId, data.length, data, order++]
      );
    }
    console.log(`[seed] listing ${s.title} → ${s.shots.length} screenshots`);
  }

  console.log('[seed] done');
  await client.end();
}

main().catch((e) => {
  console.error('[seed] failed:', e.message);
  process.exit(1);
});
