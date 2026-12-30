# ADNAN FF DEALER — Deployment Guide (Netlify + Neon)

This guide takes the marketplace live on **Netlify** with your existing
**Neon PostgreSQL** database. Total time: about 10 minutes.

## What you need

1. Your **Neon** connection string (Neon Dashboard → your project → **Connection string** → copy the *pooled* connection string). It looks like:
   `postgresql://user:password@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require`
2. A **GitHub** repository for this project.
3. A (free) **Netlify** account.

## Step 1 — Push the project to GitHub

```bash
git add -A
git commit -m "ADNAN FF DEALER marketplace"
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

`.env`, `.env.local` and secrets are already excluded by `.gitignore` — never commit them.

## Step 2 — Verify the Neon connection, then migrate

**2a. Verify the connection first (read-only, changes nothing):**

```bash
DATABASE_URL="<your-neon-connection-string>" node -e "
const { Client } = require('pg');
(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const v = await c.query('SELECT version()');
  const t = await c.query(\"SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY 1\");
  const u = await c.query('SELECT COUNT(*)::int AS n FROM users').catch(() => null);
  console.log('Connected to:', v.rows[0].version.slice(0, 60));
  console.log('Existing tables:', t.rows.map(r => r.table_name).join(', ') || '(none — empty database)');
  console.log('Existing users:', u ? u.rows[0].n : 'users table does not exist yet');
  await c.end();
})().catch(e => { console.error('CONNECTION FAILED:', e.message); process.exit(1); })
"
```

If this prints your Postgres version and the table list, the connection is
verified. If it fails, fix the connection string before continuing — never
run the migration against an unverified URL.

**2b. Run the idempotent migration** (only after 2a succeeds):

```bash
DATABASE_URL="<your-neon-connection-string>" npm run db:migrate
```

Netlify applies this same migration automatically before **every** build (see
Step 3) — the manual command here is for non-Netlify setups, or when you want
the schema applied ahead of a deploy.

### Exact migration impact (what it does / does not do)

| Action | Impact on existing production data |
| --- | --- |
| `CREATE TABLE IF NOT EXISTS` (users, sessions, listings, listing_images, messages, payments, reports, settings, rate_limits) | Only creates a table when missing. Existing tables are **never** dropped, altered or emptied. |
| `CREATE INDEX IF NOT EXISTS` (11 indexes incl. partial index for unread messages) | Only adds missing indexes. No rebuild of anything existing. |
| Default settings seed (`ON CONFLICT DO NOTHING`) | Inserts only keys that are absent. Your existing `site_name`, `whatsapp_number`, `admin_online`, `offline_autoreply` values are **untouched**. |
| Admin seed | Runs **only if zero admin-role users exist**. If any admin exists, it prints `admin seed skipped` and changes nothing. On a remote DB with no `ADMIN_PASSWORD` set, it generates a strong random password printed **once** — save it immediately. |
| Housekeeping | Deletes only expired sessions and rate-limit rows older than 1 day. Users, listings, messages, payments are **never** deleted. |

There are no `DROP`, `TRUNCATE`, `ALTER` or destructive `DELETE` statements
in `scripts/schema.sql` or `scripts/migrate.mjs` — the full file list above is
everything it executes.

## Step 3 — Connect Netlify

1. Netlify Dashboard → **Add new site** → **Import an existing project** → pick your GitHub repo.
2. Build settings are auto-detected from `netlify.toml` (build command
   `node scripts/migrate.mjs && npm run build` — idempotent schema bootstrap
   followed by the Next.js build — with the Next.js plugin enabled).
3. Before deploying, go to **Site configuration → Environment variables** and add:

   | Key | Required? | Value |
   | --- | --- | --- |
   | `DATABASE_URL` | **Required (the only required variable)** | Your Neon **pooled** connection string (`...ep-xxx-pooler...neon.tech/neondb?sslmode=require`). Pooled is important: Netlify Functions are short-lived and each instance opens its own pool. It must also be visible to the **Builds** scope — the build runs the migration, which needs it. |

   Not required — for accuracy:

   - `SESSION_SECRET` is **not used by this codebase** (sessions are random
     opaque tokens, SHA-256 hashed in the database — no signing secret needed).
     Setting it is harmless but has no effect. (Earlier revisions of this guide
     listed it as required — that was wrong.)
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_USERNAME` are used **only** by
     the migration when seeding the very first admin into an empty database
     (the build-time migration included). They do not affect the deployed
     site (verified: `src/` contains zero references to them).
     First-deploy seeding flow: set `ADMIN_PASSWORD` to the password you want
     **temporarily**, deploy, verify you can log in, then **delete the
     variable**. The seed uses it silently (never echoed to logs) and the
     running site never reads it again.
     **Do not keep the real admin password stored as `ADMIN_PASSWORD`
     long-term.** Once an admin exists, the variable is ignored — delete it.
     Rotate the password later with `scripts/set-admin-password.mjs`
     (section below).
     If you deploy without `ADMIN_PASSWORD`, the migration generates a strong
     random password and prints it **once** in the build log (Netlify →
     Deploys → open the deploy → build log). Retrieve it from there, log in,
     and rotate it later with the script.
   - Build-time note: the Next.js build itself succeeds **without**
     `DATABASE_URL` because every route is dynamic — but the **migration step
     now precedes it** and connects to PostgreSQL, so the overall build
     **requires** `DATABASE_URL` visible to the Builds scope. If the build
     fails with `DATABASE_URL is not set`, fix the variable's scopes
     (Netlify → Site configuration → Environment variables → the variable) and
     retry the deploy. A failed build never touches the live site — Netlify
     keeps serving the previous deploy.

4. Click **Deploy site**.

## Step 4 — Verify the live site

After the deploy finishes:

1. `GET <site>/api/health` → `{"ok":true,"db":"up"}` (deployment + database connectivity in one check; details in "Diagnosing a broken deployment" below).
2. Open the site URL → homepage loads with listings.
3. `/login` → sign in with the admin account → you are redirected and the navbar shows **Admin**.
4. `/dashboard` → stat cards, chat inbox, listings, users, payments, reports, settings all respond.
5. `/sell` → submit a listing with screenshots → it is published instantly on `/listings`.
6. `/chat` from another browser/account → send a message while you are **offline in the dashboard** → the offline auto-reply appears.

> Per the project rules, deployment is only "done" after you verify the live
> URL yourself. Netlify shows the deploy log if anything fails.

## Setting or replacing the admin password

> **Important:** the running site never reads `ADMIN_PASSWORD` (or any
> `ADMIN_*` variable). Login always verifies the typed password against the
> bcrypt hash stored in `users.password_hash`. Setting `ADMIN_PASSWORD` in
> Netlify has **no effect** on an already-created admin account.

Two situations, two tools — both never store or print your plaintext password
(the value exists only in your terminal's memory; only its bcrypt hash reaches
the database).

**A. First admin on an empty database** — part of the migration (Step 2b).
Provide your own password via a hidden-prompt variable so it never lands in
shell history or any file:

```bash
# .env.local already holds DATABASE_URL (see Step 2); then:
read -rs -p "Choose admin password (min 12 chars): " ADMIN_PASSWORD && export ADMIN_PASSWORD
node --env-file=.env.local scripts/migrate.mjs
unset ADMIN_PASSWORD
```

The script only seeds an admin when **zero** admin accounts exist. If one
already exists it prints `admin seed skipped (data preserved)` and your
`ADMIN_PASSWORD` is ignored. Since commit `chore: password echo hardening`,
a password you supply is **never echoed** to the terminal — the script only
prints a password it generated itself (remote DBs, no `ADMIN_PASSWORD` set).

**B. Admin already exists (password change / recovery)** — use the dedicated
tool:

```bash
DATABASE_URL="<your-neon-connection-string>" node scripts/set-admin-password.mjs
```

What it does, in order: asks for the admin email → shows the matching account
(never the hash) → asks for the new password twice through **hidden prompts**
(min 12 chars, max 72 bytes — bcrypt's hard limit) → requires you to **re-type
the admin email** as explicit confirmation → updates only that row
(`WHERE id = $1 AND role = 'admin'`) with a bcrypt hash (cost 10) and revokes
all existing admin sessions in the same transaction (forcing re-login
everywhere). Any mismatch or error aborts with **zero** database changes.
It never prints the password or hash and never writes them to a file.

## Diagnosing a broken deployment (read-only)

If the site loads but actions fail (login, listings, chat), the deployed
functions cannot reach PostgreSQL. Check the health probe:

```bash
curl -s https://<your-site>.netlify.app/api/health
```

- `{"ok":true,"db":"up"}` — database reachable. Login problems at this point
  are credential-level (wrong email/password) — use the admin diagnostic below.
- `{"ok":true,"db":"down","reason":"DATABASE_URL is not set on this deployment"}` —
  add `DATABASE_URL` under **Netlify → Site configuration → Environment
  variables**, then **Deploys → Clear cache and deploy site** (environment
  changes only apply to a fresh deploy).
- `{"ok":true,"db":"down","reason":"database connection failed"}` — the
  variable is set but the connection fails (wrong host/password, rotated
  Neon credentials, or a paused/disabled Neon project). Compare the value
  with the Neon dashboard **pooled** string incl. `?sslmode=require`.

The probe never echoes connection details or driver errors.

To inspect the admin account on any database (strictly read-only):

```bash
DATABASE_URL="postgresql://...neon.tech/neondb?sslmode=require" node scripts/check-admin-login.mjs
```

It lists admin accounts (never the full hash), active session counts, and can
test whether a candidate password matches the stored hash via a hidden prompt.
It cannot modify anything.

## How the app works in production

| Concern | Implementation |
| --- | --- |
| Database | Neon PostgreSQL via `pg` (TLS enforced automatically for non-local URLs) |
| Sessions | Opaque tokens, SHA-256 hashed at rest, HttpOnly + SameSite cookies, 7-day expiry, revoked on ban/logout |
| Passwords | bcrypt (cost 10) — never stored or asked anywhere else |
| Images | Screenshots stored as `BYTEA` inside PostgreSQL, served via `/api/images/:id` with immutable caching; validated by magic bytes on the server |
| Rate limiting | DB-backed fixed windows (register 5/h, login 10/15min, listings 10/h, chat 30/min, reports 5/h) |
| Admin access | Server-side role check on every `/api/admin/*` route and the `/dashboard` layout |
| Chat auto-reply | Inserted when a customer messages while the admin toggle is off; never duplicated |
| Wallet deposits | Screenshot stored as private `BYTEA`, AI/deterministic pre-check report, admin approval required (explicit payment-received confirmation), credit exactly once via ledger + unique index |
| Withdrawals | Amount held on request; admin marks PAID only after the real manual payout; rejection releases the hold |
| WhatsApp alerts | Official Business Cloud API via Graph API — see env vars below; without credentials sends are recorded as `skipped_unconfigured` (never faked) |

## Optional integrations (WhatsApp Cloud API & AI verification)

Both features are fully functional without credentials (honest degradation) and
activate automatically once the environment variables are set in **Netlify →
Site configuration → Environment variables**:

| Variable | Purpose | Where to get it |
| --- | --- | --- |
| `WHATSAPP_CLOUD_TOKEN` | Permanent access token for the WhatsApp Business Cloud API | Meta Business → System/User token with `whatsapp_business_messaging` |
| `WHATSAPP_PHONE_NUMBER_ID` | Numeric ID of the business WhatsApp phone number | Meta Business → WhatsApp → API Setup |
| `WHATSAPP_APP_SECRET` | Verifies `X-Hub-Signature-256` on the webhook | Meta App → Settings → Basic → App secret |
| `WHATSAPP_VERIFY_TOKEN` | Arbitrary secret for the GET webhook handshake | Any random string you choose |
| `AI_VERIFICATION_API_URL` | OpenAI-compatible chat-completions endpoint for screenshot analysis | Your AI provider (e.g. `https://api.openai.com/v1/chat/completions`) |
| `AI_VERIFICATION_API_KEY` | Bearer key for that endpoint | Your AI provider |
| `AI_VERIFICATION_MODEL` | Vision-capable model name | Your AI provider (e.g. a GPT-4o-class model) |

Also set in Admin Settings (in-app, no env needed): **Admin WhatsApp number**
(the alert recipient) and the **withdrawal limits**. The webhook URL to register
in Meta is `https://<your-site>/api/webhooks/whatsapp`.

Without `WHATSAPP_CLOUD_TOKEN`/`WHATSAPP_PHONE_NUMBER_ID`: deposit/withdrawal
requests still work end-to-end, admin chat notifications are delivered in-app,
and every WhatsApp attempt is recorded in `whatsapp_outbox` as
`skipped_unconfigured` — the system never pretends a message was sent.

Without the AI variables: deposits still run all deterministic checks
(duplicate references, reused screenshots by exact hash, receiver/amount
mismatches via admin review, missing fields); the report is marked
`deterministic-only` and `ADMIN REVIEW REQUIRED` stays mandatory. AI analysis
is a pre-check only — it can never approve a deposit or credit a wallet.

## Local development (this sandbox)

- `npm run db:boot` starts the embedded dev PostgreSQL (port 5433).
- `npm run db:migrate` applies the schema.
- `npm run dev` starts Next.js on port 3000.
- The sandbox's `.env` holds the local dev URL
  (`postgresql://adnan:adnan@127.0.0.1:5433/adnan_ff` — the same credentials
  defined in `scripts/dev-db.mjs`; local-only, gitignored, never used on
  Netlify). On Netlify the real Neon `DATABASE_URL` is used with no code
  changes.
