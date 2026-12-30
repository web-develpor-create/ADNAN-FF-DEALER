/**
 * Database migration + initial seed.
 * Idempotent: safe to run against an existing Neon database.
 * - Creates tables/indexes only when missing (preserves all existing data).
 * - Seeds default site settings only when missing.
 * - Seeds an admin account ONLY if no admin exists yet.
 *
 * Usage:
 *   node --env-file=.env.local scripts/migrate.mjs          (local dev)
 *   DATABASE_URL=postgres://... node scripts/migrate.mjs    (against Neon)
 */
import { Client } from 'pg';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Pass it via --env-file or environment.');
  process.exit(1);
}

const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');

const client = new Client({
  connectionString: process.env.DATABASE_URL,
  ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL)
    ? false
    : { rejectUnauthorized: false }
});

async function main() {
  await client.connect();
  await client.query(schema);
  console.log('[migrate] schema applied (idempotent)');

  // ---- default settings (only when missing) ----
  const defaults = {
    site_name: 'ADNAN FF DEALER',
    whatsapp_number: '923000000000',
    contact_email: 'support@adnanffdealer.com',
    admin_online: 'false',
    offline_autoreply:
      'Thank you for contacting ADNAN FF DEALER! Our admin is currently offline. Please wait. Your message has been received and our admin will reply when online.',
    // Payment account numbers are stored in the DB and managed by the admin —
    // never hardcoded anywhere. Empty until the admin sets them.
    jazzcash_number: '',
    easypaisa_number: '',
    account_holder_name: '',
    // Payments v2: admin WhatsApp notification target (Cloud API) and
    // admin-configured withdrawal limits. Empty/defaults until configured.
    admin_whatsapp_number: '',
    min_withdrawal: '500',
    max_withdrawal: '100000'
  };
  for (const [key, value] of Object.entries(defaults)) {
    await client.query(
      'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING',
      [key, value]
    );
  }
  console.log('[migrate] default settings ensured');

  // ---- admin seed (only when no admin exists) ----
  const adminCount = await client.query("SELECT COUNT(*)::int AS n FROM users WHERE role = 'admin'");
  if (adminCount.rows[0].n === 0) {
    const email = (process.env.ADMIN_EMAIL || 'admin@adnanffdealer.com').toLowerCase();
    const username = process.env.ADMIN_USERNAME || 'adnan_admin';
    // Security: never ship a hardcoded admin password. Local sandbox/dev
    // databases may use the known dev default; any remote database (Neon)
    // gets a strong random password printed exactly once unless
    // ADMIN_PASSWORD is provided.
    const isLocalDb = /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL ?? '');
    const usingEnvPassword = Boolean(process.env.ADMIN_PASSWORD);
    const generatedPassword = !usingEnvPassword && !isLocalDb;
    const password =
      process.env.ADMIN_PASSWORD ||
      (isLocalDb
        ? 'AdnanAdmin@2026'
        : crypto.randomBytes(18).toString('base64url'));
    const hash = await bcrypt.hash(password, 10);
    const inserted = await client.query(
      `INSERT INTO users (email, username, password_hash, role)
       VALUES ($1, $2, $3, 'admin')
       ON CONFLICT (email) DO NOTHING
       RETURNING id`,
      [email, username, hash]
    );
    if (inserted.rows.length > 0) {
      console.log(`[migrate] admin account created: ${email}`);
      if (generatedPassword) {
        // Only a password this script generated itself is printed, exactly once.
        console.log(`[migrate] admin password: ${password}`);
        console.log('[migrate] ^ save this now and change it after first login');
      } else if (usingEnvPassword) {
        // Never echo a password the operator supplied via ADMIN_PASSWORD.
        console.log('[migrate] admin password: (the ADMIN_PASSWORD you provided — not printed)');
      } else {
        // Known local dev default (AdnanAdmin@2026, documented in the repo).
        console.log('[migrate] admin password: (known local dev default — see scripts/migrate.mjs, not re-printed)');
      }
    } else {
      // user with that email exists but is not admin -> promote? Safer: report.
      console.log(`[migrate] a user with email ${email} already exists but is not admin — no changes made.`);
    }
  } else {
    console.log('[migrate] existing admin account(s) found — admin seed skipped (data preserved)');
  }

  // ---- housekeeping: clear expired sessions + stale rate limits ----
  await client.query('DELETE FROM sessions WHERE expires_at < NOW()');
  await client.query("DELETE FROM rate_limits WHERE window_start < NOW() - INTERVAL '1 day'");
  console.log('[migrate] housekeeping done');

  console.log('[migrate] DONE');
}

main()
  .catch((e) => {
    console.error('[migrate] FAILED:', e.message);
    process.exitCode = 1;
  })
  .finally(() => client.end());
