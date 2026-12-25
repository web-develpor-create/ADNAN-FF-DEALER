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

## Step 2 — Prepare your Neon database

Run the idempotent migration once against your Neon database (it only
creates what is missing — **existing data, users and admin accounts are
preserved**):

```bash
DATABASE_URL="<your-neon-connection-string>" npm run db:migrate
```

- If your Neon database already has an admin account, nothing is seeded.
- If it is empty, the first admin is created from `ADMIN_EMAIL` / `ADMIN_PASSWORD`
  (set those two variables while running the command, or edit them after first login).

## Step 3 — Connect Netlify

1. Netlify Dashboard → **Add new site** → **Import an existing project** → pick your GitHub repo.
2. Build settings are auto-detected from `netlify.toml` (build command `npm run build`, Next.js plugin enabled).
3. Before deploying, go to **Site configuration → Environment variables** and add:

   | Key | Value | Notes |
   | --- | --- | --- |
   | `DATABASE_URL` | your Neon pooled connection string | Required |
   | `SESSION_SECRET` | any long random hex string | Required — generate: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |

   Optional (only if you want migration inside Netlify builds): `ADMIN_EMAIL`, `ADMIN_PASSWORD`.

4. Click **Deploy site**.

## Step 4 — Verify the live site

After the deploy finishes:

1. Open the site URL → homepage loads with listings.
2. `/login` → sign in with the admin account → you are redirected and the navbar shows **Admin**.
3. `/dashboard` → stat cards, chat inbox, listings, users, payments, reports, settings all respond.
4. `/sell` → submit a listing with screenshots → it is published instantly on `/listings`.
5. `/chat` from another browser/account → send a message while you are **offline in the dashboard** → the offline auto-reply appears.

> Per the project rules, deployment is only "done" after you verify the live
> URL yourself. Netlify shows the deploy log if anything fails.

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

## Local development (this sandbox)

- `npm run db:boot` starts the embedded dev PostgreSQL (port 5433).
- `npm run db:migrate` applies the schema.
- `npm run dev` starts Next.js on port 3000.
- The sandbox's placeholder `DATABASE_URL` (a `file:` SQLite path) is
  overridden at process launch — see `scripts/dev-db.mjs`. On Netlify the
  real Neon `DATABASE_URL` is used with no code changes.
