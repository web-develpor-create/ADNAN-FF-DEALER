-- ============================================================
-- ADNAN FF DEALER — PostgreSQL schema (idempotent)
-- Safe to run on an existing Neon database: uses IF NOT EXISTS
-- and only seeds an admin when no admin account exists yet.
-- ============================================================

-- ---------- USERS ----------
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  email         TEXT UNIQUE NOT NULL,
  username      TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'user',  -- 'user' | 'admin'
  contact       TEXT,                          -- optional WhatsApp/contact info
  is_banned     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at TIMESTAMPTZ
);

-- ---------- SESSIONS (opaque tokens, sha256-hashed at rest) ----------
CREATE TABLE IF NOT EXISTS sessions (
  id           SERIAL PRIMARY KEY,
  token_hash   TEXT UNIQUE NOT NULL,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at   TIMESTAMPTZ NOT NULL,
  ip           TEXT,
  user_agent   TEXT
);

-- ---------- LISTINGS ----------
CREATE TABLE IF NOT EXISTS listings (
  id            SERIAL PRIMARY KEY,
  public_id     TEXT UNIQUE NOT NULL,          -- human-readable unique listing ID e.g. FF-A7X3K9
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_type  TEXT NOT NULL CHECK (listing_type IN ('buy', 'sell')),
  title         TEXT NOT NULL,
  price         INTEGER NOT NULL,              -- PKR
  account_level INTEGER NOT NULL,
  rank          TEXT NOT NULL,
  description   TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'sold', 'removed')),
  views         INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------- LISTING IMAGES (secure storage inside PostgreSQL) ----------
CREATE TABLE IF NOT EXISTS listing_images (
  id         SERIAL PRIMARY KEY,
  listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  mime_type  TEXT NOT NULL,
  byte_size  INTEGER NOT NULL,
  data       BYTEA NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------- CHAT MESSAGES (one thread per customer) ----------
CREATE TABLE IF NOT EXISTS messages (
  id            SERIAL PRIMARY KEY,
  customer_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_role   TEXT NOT NULL CHECK (sender_role IN ('customer', 'admin')),
  sender_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body          TEXT NOT NULL,
  is_auto_reply BOOLEAN NOT NULL DEFAULT FALSE,
  read_at       TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------- PAYMENTS LEDGER (admin-recorded real deals) ----------
CREATE TABLE IF NOT EXISTS payments (
  id          SERIAL PRIMARY KEY,
  listing_id  INTEGER REFERENCES listings(id) ON DELETE SET NULL,
  buyer_name  TEXT NOT NULL,
  seller_name TEXT NOT NULL,
  amount      INTEGER NOT NULL,                -- PKR
  method      TEXT NOT NULL,                   -- JazzCash / Easypaisa / Bank Transfer / Cash / Other
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'refunded')),
  notes       TEXT,
  recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------- LISTING REPORTS ----------
CREATE TABLE IF NOT EXISTS reports (
  id          SERIAL PRIMARY KEY,
  listing_id  INTEGER REFERENCES listings(id) ON DELETE CASCADE,
  reporter_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reason      TEXT NOT NULL,
  details     TEXT,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------- SITE SETTINGS ----------
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------- RATE LIMITING (fixed window, DB-backed) ----------
CREATE TABLE IF NOT EXISTS rate_limits (
  key          TEXT PRIMARY KEY,
  count        INTEGER NOT NULL DEFAULT 0,
  window_start TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------- CHAT PAYMENT ATTACHMENTS (secure private storage) ----------
-- Payment screenshots live INSIDE PostgreSQL (BYTEA, like listing images)
-- but are served only through /api/chat/attachments/[id], which requires a
-- session and enforces owner-or-admin access. There are no public URLs:
-- `stored_name` is a server-generated random filename never exposed in HTML.
CREATE TABLE IF NOT EXISTS chat_attachments (
  id            SERIAL PRIMARY KEY,
  customer_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message_id    INTEGER REFERENCES messages(id) ON DELETE SET NULL,
  listing_id    INTEGER REFERENCES listings(id) ON DELETE SET NULL,
  mime_type     TEXT NOT NULL,
  byte_size     INTEGER NOT NULL,
  original_name TEXT,                    -- display only; never trusted, never used for paths
  stored_name   TEXT NOT NULL,           -- server-generated random filename (path-traversal safe)
  sha256        TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Bytes live in a side table so listing/poll queries never drag BLOBs.
CREATE TABLE IF NOT EXISTS chat_attachment_data (
  attachment_id INTEGER PRIMARY KEY REFERENCES chat_attachments(id) ON DELETE CASCADE,
  data          BYTEA NOT NULL
);

-- Payment verification state: exactly one row per attachment (UNIQUE).
-- Created 'pending' at upload; transitions to verified/rejected exactly once
-- (enforced in the API); the customer is always shown the current state.
CREATE TABLE IF NOT EXISTS payment_verifications (
  id            SERIAL PRIMARY KEY,
  attachment_id INTEGER NOT NULL UNIQUE REFERENCES chat_attachments(id) ON DELETE CASCADE,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  decided_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reason        TEXT,
  decided_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Append-only audit trail: every upload and every decision event.
CREATE TABLE IF NOT EXISTS payment_audit_log (
  id            SERIAL PRIMARY KEY,
  attachment_id INTEGER NOT NULL REFERENCES chat_attachments(id) ON DELETE CASCADE,
  action        TEXT NOT NULL,           -- 'uploaded' | 'verified' | 'rejected'
  from_status   TEXT,
  to_status     TEXT,
  actor_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  detail        TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Messages may carry an attachment (image-only messages keep body = '').
ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_id INTEGER REFERENCES chat_attachments(id);

-- ---------- AUTOMATED CHAT NOTIFICATIONS (buy / sell requests) ----------
-- System-generated notifications live in the SAME messages table (no separate
-- chat system). `kind` is NULL for every normal message written by a human.
-- A partial UNIQUE index makes duplicate notifications for the same
-- customer + kind + listing IMPOSSIBLE at the database level, even under
-- concurrent requests — enforcing "prevent duplicate notifications".
ALTER TABLE messages ADD COLUMN IF NOT EXISTS kind TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS listing_id INTEGER REFERENCES listings(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_messages_notification
  ON messages (customer_id, kind, listing_id)
  WHERE kind IS NOT NULL AND listing_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_messages_listing ON messages (listing_id) WHERE listing_id IS NOT NULL;

-- ---------- INDEXES ----------
CREATE INDEX IF NOT EXISTS idx_listings_status_type_created ON listings (status, listing_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_listings_price ON listings (price);
CREATE INDEX IF NOT EXISTS idx_listings_level ON listings (account_level);
CREATE INDEX IF NOT EXISTS idx_listings_rank ON listings (rank);
CREATE INDEX IF NOT EXISTS idx_listings_user ON listings (user_id);
CREATE INDEX IF NOT EXISTS idx_images_listing ON listing_images (listing_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_messages_customer_created ON messages (customer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_unread ON messages (read_at) WHERE read_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions (expires_at);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_created ON payments (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_attachments_customer ON chat_attachments (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_attachments_message ON chat_attachments (message_id) WHERE message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_messages_attachment ON messages (attachment_id) WHERE attachment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payverif_status ON payment_verifications (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payaudit_attachment ON payment_audit_log (attachment_id, created_at);

-- ============================================================
-- SIDEBAR EXPANSION: WALLET / GIFT CARDS / WISHLIST
-- ============================================================

-- ---------- WALLET LEDGER (append-only; balance = SUM(amount)) ----------
-- Money NEVER enters the wallet automatically: the only paths are
--  - 'topup':        an admin VERIFIED a customer's top-up request
--  - 'admin_credit': an authorized admin manually credited (audited)
--  - 'admin_debit':  an authorized admin manually debited (audited)
CREATE TABLE IF NOT EXISTS wallet_transactions (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount      INTEGER NOT NULL,              -- PKR, signed: +credit / -debit
  kind        TEXT NOT NULL CHECK (kind IN ('topup', 'admin_credit', 'admin_debit')),
  note        TEXT,
  topup_id    INTEGER,                       -- set when kind = 'topup'
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,  -- admin actor
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_user ON wallet_transactions (user_id, created_at DESC);

-- ---------- WALLET TOP-UP REQUESTS ----------
-- Customer declares a JazzCash/EasyPaisa transfer using the SAME configured
-- payment workflow as every other deal; an admin must verify the request
-- (after checking the payment proof in the customer's chat thread) before
-- any balance is credited. Nothing here is ever auto-confirmed.
CREATE TABLE IF NOT EXISTS wallet_topups (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount      INTEGER NOT NULL CHECK (amount > 0),
  method      TEXT NOT NULL CHECK (method IN ('jazzcash', 'easypaisa')),
  sender_ref  TEXT NOT NULL,                 -- sender number / TRX ID declared by the customer
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  decided_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  decided_at  TIMESTAMPTZ,
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_wallet_topups_status ON wallet_topups (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_topups_user ON wallet_topups (user_id, created_at DESC);

-- ---------- GIFT CARDS (catalog + genuine code inventory) ----------
-- The catalog only ever shows REAL stock: the "available" count is derived
-- from unredeemed rows in gift_card_codes. Empty inventory means an empty
-- catalog — never fake stock.
CREATE TABLE IF NOT EXISTS gift_cards (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price       INTEGER NOT NULL DEFAULT 0 CHECK (price >= 0),
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS gift_card_codes (
  id          SERIAL PRIMARY KEY,
  card_id     INTEGER NOT NULL REFERENCES gift_cards(id) ON DELETE CASCADE,
  code        TEXT NOT NULL UNIQUE,          -- normalized (trimmed, uppercase)
  status      TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'redeemed', 'disabled')),
  redeemed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  redeemed_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gift_codes_card ON gift_card_codes (card_id, status);
CREATE INDEX IF NOT EXISTS idx_gift_codes_redeemer ON gift_card_codes (redeemed_by) WHERE redeemed_by IS NOT NULL;

-- ---------- WISHLIST (user-specific saved listings) ----------
CREATE TABLE IF NOT EXISTS wishlist (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id  INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, listing_id)
);
CREATE INDEX IF NOT EXISTS idx_wishlist_user ON wishlist (user_id, created_at DESC);
