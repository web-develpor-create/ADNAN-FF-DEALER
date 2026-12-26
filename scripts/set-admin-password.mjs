#!/usr/bin/env node
/**
 * ADNAN FF DEALER — set or replace an existing admin account's password.
 *
 * Use this when the Neon database ALREADY has an admin account (the migrate
 * seed skips in that case, by design) or whenever you want to change the
 * admin password later.
 *
 * Usage:
 *   DATABASE_URL="postgresql://...neon.tech/neondb?sslmode=require" \
 *     node scripts/set-admin-password.mjs
 *
 * Safety design:
 *   - Password is read through a hidden terminal prompt (raw mode, no echo).
 *     When stdin is piped (automation), input is read line-by-line with no
 *     terminal echo either.
 *   - Password is bcrypt-hashed (cost 10) in memory; only the hash is sent
 *     to the database. The plaintext is never written to any file and never
 *     printed.
 *   - The admin email must be looked up first (account details shown, hash
 *     never shown) and then RE-TYPED exactly as explicit confirmation before
 *     any write happens.
 *   - The UPDATE only matches the row by primary-key id AND role='admin'.
 *   - All existing sessions for that admin are revoked (forces re-login
 *     everywhere) in the same transaction as the password update.
 *   - Any failure rolls back and exits non-zero, leaving the database
 *     untouched.
 */
import readline from 'node:readline';
import { Client } from 'pg';
import bcrypt from 'bcryptjs';

const MIN_LENGTH = 12;
const MAX_BCRYPT_BYTES = 72; // bcrypt silently ignores input beyond 72 bytes

function fail(message, code = 1) {
  console.error(`[set-admin-password] ERROR: ${message}`);
  process.exit(code);
}

if (!process.env.DATABASE_URL) {
  fail('DATABASE_URL is not set. Run it as:\n  DATABASE_URL="postgresql://..." node scripts/set-admin-password.mjs');
}

const isLocalDb = /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL);

const client = new Client({
  connectionString: process.env.DATABASE_URL,
  ssl: isLocalDb ? false : { rejectUnauthorized: false }
});

// Leftover bytes from piped stdin must survive between prompts, otherwise
// later prompts would wait forever on data that was already consumed.
let pipedBuf = '';
let pipedEof = false;

/** Read one line from stdin. Hidden=true mutes terminal echo when on a TTY. */
function readLine(promptText, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    stdout.write(promptText);

    if (!stdin.isTTY) {
      // Piped input (automation/tests): no echo happens anyway. Serve from
      // the persistent buffer first, then from further data events.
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

    // Hidden prompt on a real terminal: raw mode, print * for each char.
    stdout.write(promptText);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let input = '';
    let skipLf = false; // swallow the LF of a CRLF pair after CR ended a line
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
        if (ch === '\n') {
          return finish();
        }
        if (ch === '\u0003') {
          // Ctrl-C
          closed = true;
          cleanup();
          stdout.write('\n[set-admin-password] aborted by user — no changes made.\n');
          process.exit(130);
        }
        if (ch === '\u007f' || ch === '\b') {
          // Backspace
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
  console.log('[set-admin-password] ADNAN FF DEALER — admin password change');
  console.log('[set-admin-password] target database: ' + (isLocalDb ? 'LOCAL dev database' : 'REMOTE database (TLS enforced)'));

  // ---- 1. Identify the admin account (read-only) ----
  const emailInput = (await readLine('Admin email to update: ')).trim().toLowerCase();
  if (!emailInput || !emailInput.includes('@')) {
    fail('That does not look like an email address. No changes made.');
  }

  await client.connect();
  const found = await client.query(
    `SELECT id, email, username, role, is_banned, created_at
       FROM users WHERE LOWER(email) = $1 LIMIT 1`,
    [emailInput]
  );

  if (found.rows.length === 0) {
    const admins = await client.query(
      `SELECT email, username, created_at FROM users WHERE role = 'admin' ORDER BY created_at`
    );
    console.error(`[set-admin-password] ERROR: no user found with email "${emailInput}".`);
    if (admins.rows.length > 0) {
      console.error('[set-admin-password] existing admin account(s):');
      for (const a of admins.rows) {
        console.error(`  - ${a.email} (username: ${a.username}, created: ${a.created_at.toISOString().slice(0, 10)})`);
      }
    } else {
      console.error('[set-admin-password] this database has no admin accounts at all.');
    }
    fail('No changes made.', 1);
  }

  const account = found.rows[0];
  if (account.role !== 'admin') {
    fail(`The account "${account.email}" exists but has role "${account.role}", not "admin".\n` +
         'Refusing to change a non-admin account with this script. No changes made.', 1);
  }
  if (account.is_banned) {
    console.log('[set-admin-password] NOTE: this account is currently banned.');
  }

  console.log('[set-admin-password] account found:');
  console.log(`  id:        ${account.id}`);
  console.log(`  email:     ${account.email}`);
  console.log(`  username:  ${account.username}`);
  console.log(`  role:      ${account.role}`);
  console.log(`  created:   ${account.created_at.toISOString().slice(0, 10)}`);
  console.log('  (password hash is never displayed)');

  // ---- 2. Read and validate the new password (hidden prompts) ----
  const password = await readLine(`New admin password (min ${MIN_LENGTH} chars): `, { hidden: true });
  const confirm = await readLine('Confirm new password: ', { hidden: true });

  if (password.length === 0) fail('Password is empty. No changes made.');
  if (password.trim().length === 0) fail('Password cannot consist only of spaces. No changes made.');
  if (password.length < MIN_LENGTH) fail(`Password is too short (minimum ${MIN_LENGTH} characters). No changes made.`, 1);
  if (Buffer.byteLength(password, 'utf8') > MAX_BCRYPT_BYTES) {
    fail(`Password is longer than ${MAX_BCRYPT_BYTES} bytes (bcrypt would silently truncate it). Choose a shorter one. No changes made.`, 1);
  }
  if (password !== confirm) fail('The two password entries do not match. No changes made.', 1);

  // ---- 3. Explicit confirmation of the target account ----
  const confirmEmail = (await readLine(`Type the admin email again to confirm the update on "${account.email}": `)).trim().toLowerCase();
  if (confirmEmail !== account.email.toLowerCase()) {
    fail('Confirmation email does not match the account email. No changes made.', 1);
  }

  // ---- 4. Apply the change atomically ----
  const hash = await bcrypt.hash(password, 10);
  try {
    await client.query('BEGIN');
    const updated = await client.query(
      `UPDATE users SET password_hash = $1 WHERE id = $2 AND role = 'admin' RETURNING id`,
      [hash, account.id]
    );
    if (updated.rowCount !== 1) {
      await client.query('ROLLBACK');
      fail('The admin row could not be updated (account may have changed concurrently). No changes applied.', 1);
    }
    const revoked = await client.query(
      `DELETE FROM sessions WHERE user_id = $1`,
      [account.id]
    );
    await client.query('COMMIT');
    console.log('[set-admin-password] SUCCESS — password updated for ' + account.email);
    console.log(`[set-admin-password] ${revoked.rowCount} existing session(s) for this admin revoked — re-login required.`);
    console.log('[set-admin-password] the new password was never printed or written to any file.');
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch { /* already rolled back */ }
    fail(`Database error — transaction rolled back, nothing changed: ${e.message}`, 1);
  } finally {
    await client.end().catch(() => {});
  }
}

main().catch((e) => fail(e.message, 1));
