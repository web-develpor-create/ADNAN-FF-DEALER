# ADNAN FF DEALER

A production-grade **Free Fire ID Buy & Sell Marketplace** built with
Next.js 15 (App Router, TypeScript), PostgreSQL (Neon-ready), Tailwind CSS
and a secure custom auth stack.

## Features

- **Marketplace** — browse, search and filter Free Fire IDs by price (PKR),
  level, rank and listing type (BUY/SELL); full listing detail pages with
  multi-screenshot galleries and lightbox.
- **Automatic screenshot publishing** — the submission form validates every
  field on the server, verifies image magic bytes and sizes, stores
  screenshots securely, and publishes valid listings instantly (no approval
  queue).
- **Live customer ↔ admin chat** — one private thread per customer,
  4-second polling, unread badges, admin online/offline indicator, and the
  exact offline auto-reply message required by the business rules.
- **Account security** — bcrypt password hashing, opaque DB-backed sessions
  (HttpOnly cookies), server-side authorization on every private route,
  DB-backed rate limiting, magic-byte image validation, and **no password /
  OTP fields anywhere** in listing forms.
- **Admin dashboard** — live stats (users, buy/sell/published/sold
  listings, views), 7-day listing trend, listing management (edit price /
  status / rank, delete), user management (ban/unban with instant session
  revocation), chat inbox, payment records ledger, listing reports queue,
  and website settings (site name, WhatsApp number, contact email, offline
  auto-reply text, admin availability toggle).
- **Design** — premium white & blue gaming marketplace, Inter typography,
  animated cards, skeleton loaders, empty states, mobile navigation,
  floating WhatsApp button, and a professional footer with safety notice.

## Tech stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 15 (App Router) + React 19 + TypeScript |
| Database | PostgreSQL / Neon (`pg` driver, TLS auto-enabled) |
| Styling | Tailwind CSS 3 |
| Auth | bcryptjs + SHA-256 session tokens in HttpOnly cookies |
| Validation | Zod on every server endpoint |
| Images | Stored in PostgreSQL `BYTEA`, client-side compression, magic-byte checks |
| Deployment | Netlify (`@netlify/plugin-nextjs`) |

## Getting started (local)

```bash
npm install
npm run db:boot      # start embedded dev PostgreSQL (sandbox/dev only)
npm run db:migrate   # idempotent schema migration + first-admin seed
npm run dev          # http://localhost:3000
```

Environment variables (see `.env.example`):

- `DATABASE_URL` — PostgreSQL/Neon connection string (required)
- `SESSION_SECRET` — long random hex string (required)
- `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_USERNAME` — optional, used only
  to seed the very first admin (never overwrites an existing admin)

## Testing

A complete end-to-end suite (90 assertions) covers registration, login,
admin login, listing submission with screenshots, auto-publishing, search &
filters, chat with offline auto-reply, unread counts, admin management,
payments, settings, reports, rate limits and authorization:

```bash
node scripts/e2e-test.mjs   # requires the dev server running on :3000
```

## Deploying to Netlify

See **[DEPLOY.md](./DEPLOY.md)** for the full step-by-step guide
(GitHub → Netlify → set `DATABASE_URL` + `SESSION_SECRET` → verify live).

## Project structure

```
src/
  app/                  # pages + API route handlers
    api/                # auth, listings, images, chat, admin
    dashboard/          # admin area (layout-guarded, server-side auth)
    listings/ sell/ login/ register/ chat/
  components/           # Navbar, Gallery, ListingCard, SellForm, chats…
  lib/                  # db, auth, validation, rate limiting, settings, chat
scripts/
  dev-db.mjs            # embedded dev PostgreSQL boot (sandbox only)
  migrate.mjs           # idempotent schema migration + admin seed
  seed-demo.mjs         # sample listings for local preview only
  e2e-test.mjs          # 90-assertion functional test suite
schema in scripts/schema.sql · deploy guide in DEPLOY.md
```

## Security notes

- The website **never** asks for Gmail / Free Fire passwords or OTP codes;
  there are no credential fields in any listing or chat surface.
- All admin APIs re-check the session role server-side on every request.
- Banning a user instantly deletes their sessions; login is single-session.
- Passwords are hashed with bcrypt; session tokens are random 256-bit
  values stored only as SHA-256 hashes.
- Security headers (`nosniff`, `DENY` framing, referrer policy) are set in
  both `next.config.mjs` and `netlify.toml`.
