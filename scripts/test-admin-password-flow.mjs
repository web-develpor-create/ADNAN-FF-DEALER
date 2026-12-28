/**
 * Local-only tests for scripts/set-admin-password.mjs and the migrate.mjs
 * password-echo fix. Runs against the LOCAL embedded dev PostgreSQL
 * (127.0.0.1:5433) exclusively — NEVER against a remote/production database.
 * The runner refuses to start if DATABASE_URL points anywhere else.
 *
 * All test passwords/fixtures are throwaway; everything is cleaned up.
 */
import { Client } from 'pg';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import bcrypt from 'bcryptjs';

const LOCAL_URL = 'postgresql://adnan:adnan@127.0.0.1:5433/adnan_ff';

if (process.env.FORCE_REMOTE_TEST === '1') {
  console.error('refusing: FORCE_REMOTE_TEST guard tripped');
  process.exit(1);
}
// Hard guard: this runner may only ever talk to the local embedded database.
if (!/\/\/adnan:adnan@127\.0\.0\.1:5433\/adnan_ff/.test(process.env.TEST_DB_URL ?? LOCAL_URL)) {
  console.error('refusing: TEST_DB_URL must be the local embedded database');
  process.exit(1);
}

let passed = 0;
let failed = 0;
const failures = [];
function check(name, condition, extra = '') {
  if (condition) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; failures.push(name); console.log(`  ✗ FAIL: ${name} ${extra}`); }
}

const EMAIL = 'pwtest.local@testmail.com';
const OLD_PW = 'OldPassTest@2026';
const NEW_PW = 'BrandNewStrong@2026';

async function db() {
  const c = new Client({ connectionString: LOCAL_URL });
  await c.connect();
  return c;
}

/** Run set-admin-password.mjs with piped stdin (non-TTY path). */
function runScript(lines, env = {}) {
  return spawnSync('node', ['scripts/set-admin-password.mjs'], {
    cwd: '/home/z/my-project',
    input: lines.join('\n') + '\n',
    encoding: 'utf8',
    env: { ...process.env, DATABASE_URL: LOCAL_URL, ...env }
  });
}

/** Run set-admin-password.mjs under a pseudo-TTY (script -qec) to exercise the raw-mode hidden path.
 *  Lines are fed progressively as their prompts appear — like a real user typing — so the
 *  terminal echo that only affects pre-fed input (before the child enables raw mode) cannot mask bugs. */
function runScriptPty(lines) {
  return new Promise((resolve) => {
    const child = spawn('script', ['-qec', `DATABASE_URL=${LOCAL_URL} node scripts/set-admin-password.mjs`, '/dev/null'], {
      cwd: '/home/z/my-project'
    });
    let out = '';
    let sent = 0;
    const done = (code) => resolve({ status: code ?? 1, stdout: out, stderr: '' });
    const killer = setTimeout(() => child.kill('SIGKILL'), 45000);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      out += d;
      const markers = [
        ['Admin email to update', 0],
        ['New admin password', 1],
        ['Confirm new password', 2],
        ['Type the admin email again', 3]
      ];
      for (const [marker, idx] of markers) {
        if (out.includes(marker) && sent === idx) {
          sent = idx + 1;
          setTimeout(() => child.stdin.write(lines[idx] + '\n'), 150);
        }
      }
    });
    child.on('close', (code) => { clearTimeout(killer); done(code); });
    child.on('error', (e) => { clearTimeout(killer); done(-1); out += String(e); });
  });
}

async function currentHash(c) {
  const r = await c.query('SELECT password_hash FROM users WHERE email = $1', [EMAIL]);
  return r.rows[0]?.password_hash;
}

async function main() {
  const c = await db();

  console.log('\n== setup: temp admin + one live session (deterministic) ==');
  const oldHash = await bcrypt.hash(OLD_PW, 10);
  await c.query('DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = $1)', [EMAIL]);
  await c.query(
    `INSERT INTO users (email, username, password_hash, role, contact)
     VALUES ($1, 'pwtest_local', $2, 'admin', null)
     ON CONFLICT (email) DO UPDATE SET password_hash = $2, is_banned = false`,
    [EMAIL, oldHash]
  );
  const uid = (await c.query('SELECT id FROM users WHERE email = $1', [EMAIL])).rows[0].id;
  await c.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, NOW() + INTERVAL '1 day')`,
    ['testsessionhash' + Date.now(), uid]
  );
  const sessionsBefore = (await c.query('SELECT COUNT(*)::int AS n FROM sessions WHERE user_id = $1', [uid])).rows[0].n;
  check('temp admin created with one live session', sessionsBefore === 1);

  console.log('\n== 1. happy path (piped stdin) ==');
  {
    const r = runScript([EMAIL, NEW_PW, NEW_PW, EMAIL]);
    check('exit code 0', r.status === 0, `status=${r.status} stderr=${r.stderr.slice(0, 200)}`);
    check('output never contains the new password', !r.stdout.includes(NEW_PW) && !(r.stderr ?? '').includes(NEW_PW));
    check('output never contains a bcrypt hash', !/\$2[aby]\$/.test(r.stdout + (r.stderr ?? '')));
    check('output confirms update + session revocation', /password updated/.test(r.stdout) && /session\(s\).*revoked/.test(r.stdout));
    const newHash = await currentHash(c);
    check('stored hash changed', newHash !== oldHash);
    check('stored hash matches NEW password', await bcrypt.compare(NEW_PW, newHash));
    check('stored hash no longer matches OLD password', !(await bcrypt.compare(OLD_PW, newHash)));
    const sessionsAfter = (await c.query('SELECT COUNT(*)::int AS n FROM sessions WHERE user_id = $1', [uid])).rows[0].n;
    check('all admin sessions revoked', sessionsAfter === 0, `left=${sessionsAfter}`);
    // restore a session for later revoke-count assertions
    await c.query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL '1 day')`, ['testsessionhash2', uid]);
  }

  console.log('\n== 2. mismatched password entries -> abort, hash untouched ==');
  {
    const before = await currentHash(c);
    const r = runScript([EMAIL, NEW_PW + 'x', NEW_PW, EMAIL]);
    check('exit code 1', r.status === 1);
    check('no changes made message', /do not match|No changes/i.test(r.stdout + r.stderr));
    check('hash unchanged', (await currentHash(c)) === before);
  }

  console.log('\n== 3. weak password -> rejected before any write ==');
  {
    const before = await currentHash(c);
    const r = runScript([EMAIL, 'short1!', 'short1!', EMAIL]);
    check('exit code 1', r.status === 1);
    check('too-short rejected', /too short/i.test(r.stdout + r.stderr));
    check('hash unchanged', (await currentHash(c)) === before);
  }

  console.log('\n== 4. oversized password (>72 bytes) -> rejected ==');
  {
    const before = await currentHash(c);
    const big = 'A'.repeat(80) + 'a1!';
    const r = runScript([EMAIL, big, big, EMAIL]);
    check('exit code 1', r.status === 1);
    check('72-byte guard triggered', /72 bytes|shorter/i.test(r.stdout + r.stderr));
    check('hash unchanged', (await currentHash(c)) === before);
  }

  console.log('\n== 5. unknown email -> lists admins, aborts ==');
  {
    const before = await currentHash(c);
    const r = runScript(['nobody@nowhere.test', NEW_PW, NEW_PW, 'nobody@nowhere.test']);
    check('exit code 1', r.status === 1);
    check('existing admins listed, hash never shown', /existing admin account/.test(r.stdout + r.stderr) && !/\$2[aby]\$/.test(r.stdout + r.stderr));
    check('hash unchanged', (await currentHash(c)) === before);
  }

  console.log('\n== 6. confirmation email mismatch -> abort, nothing written ==');
  {
    const before = await currentHash(c);
    const r = runScript([EMAIL, NEW_PW, NEW_PW, 'wrong@confirm.test']);
    check('exit code 1', r.status === 1);
    check('explicit confirmation required message', /Confirmation email does not match/i.test(r.stdout + r.stderr));
    check('hash unchanged', (await currentHash(c)) === before);
  }

  console.log('\n== 7. non-admin account -> refused ==');
  {
    await c.query(
      `INSERT INTO users (email, username, password_hash, role)
       VALUES ('pleb.local@testmail.com', 'pleb_local', $1, 'user')
       ON CONFLICT (email) DO NOTHING`,
      [oldHash]
    );
    const r = runScript(['pleb.local@testmail.com', NEW_PW, NEW_PW, 'pleb.local@testmail.com']);
    check('exit code 1', r.status === 1);
    check('non-admin refusal', /role "user", not "admin"/i.test(r.stdout + r.stderr));
    const stillUser = await c.query(`SELECT password_hash FROM users WHERE email = 'pleb.local@testmail.com'`);
    check('user hash untouched', await bcrypt.compare(OLD_PW, stillUser.rows[0].password_hash));
    await c.query(`DELETE FROM users WHERE email = 'pleb.local@testmail.com'`);
  }

  console.log('\n== 8. happy path under a REAL pseudo-TTY (raw-mode hidden prompt) ==');
  {
    const r = await runScriptPty([EMAIL, NEW_PW, NEW_PW, EMAIL]);
    const combined = r.stdout + r.stderr;
    check('pty run exits 0', r.status === 0, `status=${r.status} out=${combined.slice(0, 400)}`);
    check('pty output never contains the new password', !combined.includes(NEW_PW));
    check('pty output never contains a bcrypt hash', !/\$2[aby]\$/.test(combined));
    check('pty run reports success', /password updated/.test(combined));
    check('stored hash matches NEW password (tty path)', await bcrypt.compare(NEW_PW, await currentHash(c)));
    await c.query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL '1 day')`, ['testsessionhash3', uid]);
  }

  console.log('\n== 9. session revocation count is reported ==');
  {
    const r = runScript([EMAIL, NEW_PW, NEW_PW, EMAIL]);
    check('revoked count shown', /1 existing session\(s\)/.test(r.stdout), r.stdout.slice(-300));
  }

  console.log('\n== 10. migrate.mjs echo fix (throwaway temp databases) ==');
  {
    // temp DB A: remote-style (no ADMIN_PASSWORD) -> generated password MUST be printed
    await c.query('DROP DATABASE IF EXISTS tmp_echo_remote');
    await c.query('CREATE DATABASE tmp_echo_remote');
    const envA = { DATABASE_URL: 'postgresql://adnan:adnan@127.0.0.1:5433/tmp_echo_remote' };
    // NOTE: the temp DB URL contains 127.0.0.1, so migrate takes the LOCAL branch:
    // it must NOT print the dev-default password and must say so explicitly.
    // (The generated-remote branch cannot be integration-tested in this sandbox:
    // it requires a TLS-capable non-local Postgres endpoint. It is verified by
    // code review — see the generatedPassword branch in scripts/migrate.mjs.)
    const a = spawnSync('node', ['scripts/migrate.mjs'], { cwd: '/home/z/my-project', encoding: 'utf8', env: { ...process.env, ...envA } });
    check('temp local-style migrate exits 0', a.status === 0);
    check('dev-default password NOT printed', !a.stdout.includes('AdnanAdmin@2026'));
    check('suppression line printed instead', /known local dev default .*not re-printed/.test(a.stdout));

    // temp DB B: ADMIN_PASSWORD supplied -> must NOT be printed
    await c.query('DROP DATABASE IF EXISTS tmp_echo_env');
    await c.query('CREATE DATABASE tmp_echo_env');
    const envB = { DATABASE_URL: 'postgresql://adnan:adnan@127.0.0.1:5433/tmp_echo_env', ADMIN_PASSWORD: 'Sup3rSecretTest!2026', ADMIN_EMAIL: 'echo@test.local' };
    const b = spawnSync('node', ['scripts/migrate.mjs'], { cwd: '/home/z/my-project', encoding: 'utf8', env: { ...process.env, ...envB } });
    check('temp env-password migrate exits 0', b.status === 0);
    check('user-supplied password NEVER printed', !b.stdout.includes('Sup3rSecretTest!2026'));
    check('confirmation line printed instead', /ADMIN_PASSWORD you provided — not printed/.test(b.stdout));
    const verify = new Client({ connectionString: 'postgresql://adnan:adnan@127.0.0.1:5433/tmp_echo_env' });
    await verify.connect();
    const h = (await verify.query(`SELECT password_hash FROM users WHERE email = 'echo@test.local'`)).rows[0].password_hash;
    check('supplied password actually hashed into temp DB', await bcrypt.compare('Sup3rSecretTest!2026', h));
    await verify.end();

    // cleanup temp databases
    await c.query('DROP DATABASE IF EXISTS tmp_echo_remote');
    await c.query('DROP DATABASE IF EXISTS tmp_echo_env');
  }

  console.log('\n== cleanup: remove temp admin from dev DB ==');
  await c.query('DELETE FROM users WHERE email = $1', [EMAIL]);
  const gone = (await c.query('SELECT COUNT(*)::int AS n FROM users WHERE email = $1', [EMAIL])).rows[0].n;
  check('temp admin removed', gone === 0);
  await c.end();

  console.log('\n=========================================');
  console.log(`RESULT: ${passed} passed, ${failed} failed`);
  if (failed > 0) { failures.forEach((f) => console.log('  - ' + f)); process.exit(1); }
}

main().catch(async (e) => {
  console.error('RUNNER ERROR:', e.message);
  process.exit(1);
});
