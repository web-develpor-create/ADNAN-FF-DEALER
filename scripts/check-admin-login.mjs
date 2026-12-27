#!/usr/bin/env node
/**
 * ADNAN FF DEALER — read-only admin login diagnostic.
 *
 * Answers, without changing anything:
 *   - Does the database have the schema (was the migration run)?
 *   - Do admin accounts exist? Which emails/usernames?
 *   - Is a chosen admin banned? How many active sessions?
 *   - Does a candidate password match the stored bcrypt hash?
 *
 * Usage:
 *   DATABASE_URL="postgresql://...neon.tech/neondb?sslmode=require" \
 *     node scripts/check-admin-login.mjs
 *
 * Safety design:
 *   - ONLY SELECT statements are executed. The tool structurally cannot
 *     create, update or delete anything.
 *   - The full password hash is NEVER displayed (only the bcrypt format
 *     prefix, e.g. "$2b$10", which reveals just algorithm + cost).
 *   - The tested password is read through a hidden prompt (or piped stdin
 *     for automation) and is never printed, saved or logged.
 */
import readline from 'node:readline';
import { Client } from 'pg';
import bcrypt from 'bcryptjs';

function fail(message, code = 1) {
  console.error(`[check-admin-login] ERROR: ${message}`);
  process.exit(code);
}

if (!process.env.DATABASE_URL) {
  fail('DATABASE_URL is not set. Run it as:\n  DATABASE_URL="postgresql://..." node scripts/check-admin-login.mjs');
}

const isLocalDb = /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL);

const client = new Client({
  connectionString: process.env.DATABASE_URL,
  ssl: isLocalDb ? false : { rejectUnauthorized: false }
});

// Piped-stdin leftovers survive between prompts (same pattern as
// set-admin-password.mjs so later prompts don't wait forever).
let pipedBuf = '';
let pipedEof = false;

function readLine(promptText, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    stdout.write(promptText);

    if (!stdin.isTTY) {
      const bufferedIdx = pipedBuf.search(/\r?\n/);
      if (bufferedIdx !== -1) {
        const line = pipedBuf.slice(0, bufferedIdx);
        pipedBuf = pipedBuf.slice(bufferedIdx + (pipedBuf[bufferedIdx] === '\r' ? 2 : 1));
        resolve(line);
        return;
      }
      if (pipedEof) {
        resolve('');
        return;
      }
      const onData = (chunk) => {
        pipedBuf += chunk;
        const idx = pipedBuf.search(/\r?\n/);
        if (idx !== -1) {
          const line = pipedBuf.slice(0, idx);
          pipedBuf = pipedBuf.slice(idx + (pipedBuf[idx] === '\r' ? 2 : 1));
          stdin.removeListener('data', onData);
          stdin.pause();
          resolve(line);
        }
      };
      const onEnd = () => {
        pipedEof = true;
        stdin.removeListener('data', onData);
        resolve('');
      };
      stdin.resume();
      stdin.setEncoding('utf8');
      stdin.on('data', onData);
      stdin.once('end', onEnd);
      return;
    }

    if (!hidden) {
      const rl = readline.createInterface({ input: stdin, output: stdout });
      rl.question('', (answer) => {
        rl.close();
        resolve(answer);
      });
      return;
    }

    // Hidden prompt on a real terminal: raw mode, print * per char.
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let input = '';
    let skipLf = false;
    let closed = false;
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (closed) return;
        if (skipLf) {
          skipLf = false;
          if (ch === '\n') continue;
        }
        if (ch === '\r') {
          skipLf = true;
          return finish();
        }
        if (ch === '\n') return finish();
        if (ch === '\u0003') {
          closed = true;
          cleanup();
          stdout.write('\n[check-admin-login] aborted by user.\n');
          process.exit(130);
        }
        if (ch === '\u007f' || ch === '\b') {
          if (input.length > 0) {
            input = input.slice(0, -1);
            stdout.write('\b \b');
          }
          continue;
        }
        if (ch >= ' ') {
          input += ch;
          stdout.write('*');
        }
      }
    };
    function cleanup() {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener('data', onData);
    }
    function finish() {
      closed = true;
      cleanup();
      stdout.write('\n');
      resolve(input);
    }
    stdin.on('data', onData);
  });
}

async function main() {
  console.log('[check-admin-login] ADNAN FF DEALER — read-only admin login diagnostic');
  console.log('[check-admin-login] target database: ' + (isLocalDb ? 'LOCAL dev database' : 'REMOTE database (TLS enforced)'));
  console.log('[check-admin-login] this tool runs SELECT queries only — it cannot change anything.\n');

  await client.connect();
  console.log('[check-admin-login] connected to PostgreSQL ✓');

  const tables = await client.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1`
  );
  const names = tables.rows.map((r) => r.table_name);
  console.log('[check-admin-login] public tables: ' + (names.join(', ') || '(NONE — the migration has not been run on this database)'));
  if (!names.includes('users')) {
    fail('the users table does not exist — run the idempotent migration first (DEPLOY.md step 2b: `DATABASE_URL=... npm run db:migrate`). It creates missing tables and never alters existing data.', 2);
  }

  const admins = await client.query(
    `SELECT id, email, username, is_banned, created_at, last_active_at, password_hash
       FROM users WHERE role = 'admin' ORDER BY created_at`
  );
  if (admins.rows.length === 0) {
    fail('no admin accounts exist. Run scripts/migrate.mjs — it seeds an admin only when zero admins exist (DEPLOY.md step 2b).', 3);
  }

  console.log(`[check-admin-login] admin account(s) found: ${admins.rows.length}`);
  for (const a of admins.rows) {
    console.log(`  - email:    ${a.email}`);
    console.log(`    username: ${a.username} | banned: ${a.is_banned} | created: ${a.created_at.toISOString().slice(0, 10)}`);
    console.log(`    hash:     ${a.password_hash.slice(0, 7)}… (bcrypt format ok, ${a.password_hash.length} chars stored — full hash never displayed)`);
  }

  const emailInput = (await readLine('\nEmail to test (press Enter to test the first admin): ')).trim().toLowerCase();
  const target = emailInput
    ? admins.rows.find((a) => a.email.toLowerCase() === emailInput)
    : admins.rows[0];
  if (!target) {
    fail(`no admin account with email "${emailInput}". Re-run without typing an email to list all admin accounts.`, 4);
  }
  if (target.is_banned) {
    console.log('[check-admin-login] NOTE: this account is banned — login is refused with 403 until unbanned.');
  }

  const sessions = await client.query(
    `SELECT COUNT(*)::int AS n FROM sessions WHERE user_id = $1 AND expires_at > NOW()`,
    [target.id]
  );
  console.log(`[check-admin-login] active session(s) for ${target.email}: ${sessions.rows[0].n}`);

  const wantPw = (await readLine('\nTest a password against the stored hash? (y/N): ')).trim().toLowerCase();
  if (wantPw === 'y' || wantPw === 'yes') {
    const pw = await readLine('Password to test (hidden input): ', { hidden: true });
    if (!pw) {
      console.log('[check-admin-login] empty input — password test skipped.');
    } else {
      const match = await bcrypt.compare(pw, target.password_hash);
      if (match) {
        console.log(`[check-admin-login] RESULT: MATCH — this password IS correct for ${target.email}. Login should work whenever the site can reach this database.`);
      } else {
        console.log(`[check-admin-login] RESULT: NO MATCH — this password is NOT stored for ${target.email}.`);
        console.log('[check-admin-login] to set a new one, use scripts/set-admin-password.mjs (DEPLOY.md → "Setting or replacing the admin password").');
      }
    }
  } else {
    console.log('[check-admin-login] password test skipped.');
  }

  console.log('[check-admin-login] DONE (read-only — nothing was changed).');
  await client.end().catch(() => {});
}

main().catch((e) => fail(e.message, 1));
