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

-- ============================================================
-- PAYMENTS V2: DEPOSITS WITH EVIDENCE / WITHDRAWALS / AI
-- VERIFICATION REPORTS / WHATSAPP OUTBOX / APPROVAL TOKENS
-- ============================================================

-- ---------- DEPOSIT SCREENSHOTS (secure storage inside PostgreSQL) ----------
-- Original payment screenshots live INSIDE PostgreSQL (BYTEA) and are served
-- only through the admin-only /api/admin/wallet/deposits/[id]/screenshot
-- route. `stored_name` is a server-generated random filename never exposed.
CREATE TABLE IF NOT EXISTS wallet_deposit_screenshots (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mime_type     TEXT NOT NULL,
  byte_size     INTEGER NOT NULL,
  original_name TEXT,                    -- display only; never trusted
  stored_name   TEXT NOT NULL,           -- server-generated random filename
  sha256        TEXT NOT NULL,           -- exact-bytes hash: reused-screenshot detection
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS wallet_deposit_screenshot_data (
  screenshot_id INTEGER PRIMARY KEY REFERENCES wallet_deposit_screenshots(id) ON DELETE CASCADE,
  data          BYTEA NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dep_screenshots_user ON wallet_deposit_screenshots (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dep_screenshots_sha ON wallet_deposit_screenshots (sha256);

-- ---------- TOP-UPS EXTENDED INTO FULL DEPOSIT REQUESTS ----------
-- The existing wallet_topups table (append-only, admin-verified) gains the
-- columns required by the manual-payment deposit workflow. Legacy rows keep
-- working: nullable columns + backfilled request codes.
ALTER TABLE wallet_topups ADD COLUMN IF NOT EXISTS request_code TEXT;
ALTER TABLE wallet_topups ADD COLUMN IF NOT EXISTS sender_name TEXT;
ALTER TABLE wallet_topups ADD COLUMN IF NOT EXISTS trx_ref_normalized TEXT;
ALTER TABLE wallet_topups ADD COLUMN IF NOT EXISTS screenshot_id INTEGER REFERENCES wallet_deposit_screenshots(id);
ALTER TABLE wallet_topups ADD COLUMN IF NOT EXISTS ai_status TEXT CHECK (ai_status IN ('unavailable','analyzed','failed'));
ALTER TABLE wallet_topups ADD COLUMN IF NOT EXISTS ai_report JSONB;
ALTER TABLE wallet_topups ADD COLUMN IF NOT EXISTS ai_confidence SMALLINT;
ALTER TABLE wallet_topups ADD COLUMN IF NOT EXISTS ai_risk_level TEXT CHECK (ai_risk_level IN ('low','medium','high','unknown'));
ALTER TABLE wallet_topups ADD COLUMN IF NOT EXISTS ai_analyzed_at TIMESTAMPTZ;
ALTER TABLE wallet_topups ADD COLUMN IF NOT EXISTS whatsapp_status TEXT;
ALTER TABLE wallet_topups ADD COLUMN IF NOT EXISTS whatsapp_sent_at TIMESTAMPTZ;

-- Normalize the legacy 'verified' deposit status to 'approved' (same
-- meaning — an admin confirmed the payment and credited the wallet) and
-- widen the status check to the payments-v2 vocabulary.
ALTER TABLE wallet_topups DROP CONSTRAINT IF EXISTS wallet_topups_status_check;
UPDATE wallet_topups SET status = 'approved' WHERE status = 'verified';
ALTER TABLE wallet_topups ADD CONSTRAINT wallet_topups_status_check
  CHECK (status IN ('pending', 'approved', 'rejected'));

-- Backfill public request codes + normalized transaction references for any
-- legacy rows (guarded, so re-running is always a no-op). Normalized refs are
-- only backfilled when UNIQUE across the table — pre-feature legacy rows may
-- legitimately share a reference and stay excluded from the unique index.
UPDATE wallet_topups SET request_code = 'DEP-' || LPAD(id::text, 6, '0') WHERE request_code IS NULL;
UPDATE wallet_topups t
SET trx_ref_normalized = UPPER(REGEXP_REPLACE(t.sender_ref, '[^A-Za-z0-9]', '', 'g'))
WHERE t.trx_ref_normalized IS NULL AND t.sender_ref IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM wallet_topups t2
    WHERE t2.id <> t.id
      AND UPPER(REGEXP_REPLACE(t2.sender_ref, '[^A-Za-z0-9]', '', 'g')) =
          UPPER(REGEXP_REPLACE(t.sender_ref, '[^A-Za-z0-9]', '', 'g'))
      AND UPPER(REGEXP_REPLACE(t.sender_ref, '[^A-Za-z0-9]', '', 'g')) <> ''
  );

CREATE UNIQUE INDEX IF NOT EXISTS uq_wallet_topups_code ON wallet_topups (request_code);
-- A real transaction reference can only ever be submitted once (all users,
-- all statuses). Rejected/fraudulent refs stay burned — no retry spam.
CREATE UNIQUE INDEX IF NOT EXISTS uq_wallet_topups_trx_ref
  ON wallet_topups (trx_ref_normalized)
  WHERE trx_ref_normalized IS NOT NULL AND trx_ref_normalized <> '';

-- ---------- WITHDRAWAL REQUESTS (amount is HELD until decided) ----------
-- Available balance = ledger SUM - SUM(pending+approved withdrawals), so a
-- requested amount can never be spent twice. The final ledger debit happens
-- only when the admin marks the withdrawal PAID after the real manual payout.
CREATE TABLE IF NOT EXISTS wallet_withdrawals (
  id                  SERIAL PRIMARY KEY,
  user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_code        TEXT UNIQUE NOT NULL,
  amount              INTEGER NOT NULL CHECK (amount > 0),
  method              TEXT NOT NULL CHECK (method IN ('jazzcash', 'easypaisa')),
  account_number      TEXT NOT NULL,
  account_holder_name TEXT NOT NULL,
  instructions        TEXT,
  status              TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'paid')),
  decided_by          INTEGER REFERENCES users(id) ON DELETE SET NULL,
  decided_at          TIMESTAMPTZ,
  paid_by             INTEGER REFERENCES users(id) ON DELETE SET NULL,
  paid_at             TIMESTAMPTZ,
  payment_reference   TEXT,              -- admin-entered TRX ID of the outgoing manual payment
  admin_note          TEXT,
  whatsapp_status     TEXT,              -- sent | failed | skipped_unconfigured (real outcome, never faked)
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_withdrawals_status ON wallet_withdrawals (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_withdrawals_user ON wallet_withdrawals (user_id, created_at DESC);

-- ---------- LEDGER: double-credit protection ----------
-- NOTE: the wallet_transactions kind vocabulary is widened once, at the END
-- of this file (gift_reward / topup_order / topup_order_refund included).
-- Never re-add a NARROWER kind constraint mid-file: on a populated database
-- that would reject rows written by the app with the newer kinds and fail
-- this idempotent migration (it runs at the start of every Netlify build).
-- DB-level idempotency for deposit credits: at most ONE ledger row per topup.
CREATE UNIQUE INDEX IF NOT EXISTS uq_wallet_tx_topup_credit
  ON wallet_transactions (topup_id) WHERE topup_id IS NOT NULL AND kind = 'topup';

-- ---------- SECURE ADMIN APPROVAL TOKENS (WhatsApp review links) ----------
-- Raw tokens are never stored: only the sha256 hash. Single-use + expiring
-- (enforced in code AND auditable here). Replay attempts are detectable.
CREATE TABLE IF NOT EXISTS admin_approval_tokens (
  id          SERIAL PRIMARY KEY,
  token_hash  TEXT UNIQUE NOT NULL,
  purpose     TEXT NOT NULL DEFAULT 'deposit_approval' CHECK (purpose IN ('deposit_approval')),
  deposit_id  INTEGER NOT NULL REFERENCES wallet_topups(id) ON DELETE CASCADE,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  used_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_approval_tokens_deposit ON admin_approval_tokens (deposit_id);

-- ---------- WHATSAPP OUTBOX (real delivery audit; no fake sends) ----------
-- Every attempt is recorded with its true outcome. Without configured
-- provider credentials rows are recorded as 'skipped_unconfigured' — the
-- system never pretends a message was delivered.
CREATE TABLE IF NOT EXISTS whatsapp_outbox (
  id                  SERIAL PRIMARY KEY,
  kind                TEXT NOT NULL,     -- deposit_request | withdrawal_request | deposit_approved | withdrawal_paid
  entity_type         TEXT NOT NULL,
  entity_id           INTEGER,
  recipient           TEXT NOT NULL,
  status              TEXT NOT NULL CHECK (status IN ('sent', 'failed', 'skipped_unconfigured')),
  provider_message_id TEXT,
  error               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_whatsapp_outbox_entity ON whatsapp_outbox (entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_whatsapp_outbox_status ON whatsapp_outbox (status, created_at DESC);

-- ---------- WALLET AUDIT LOG (append-only admin action trail) ----------
CREATE TABLE IF NOT EXISTS wallet_audit_log (
  id          SERIAL PRIMARY KEY,
  actor_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,             -- deposit_approved | deposit_rejected | fraud_confirmed | withdrawal_approved | withdrawal_rejected | withdrawal_paid
  entity_type TEXT NOT NULL,
  entity_id   INTEGER,
  detail      JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_wallet_audit_entity ON wallet_audit_log (entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_audit_action ON wallet_audit_log (action, created_at DESC);

-- ============================================================
-- ADDITIONAL FEATURES: GIFT CARD IMAGES / CODE EXPIRY /
-- REWARD CREDITING / DIAMOND TOP-UP ORDERS
-- ============================================================

-- ---------- GIFT CARD IMAGE (one replaceable image per card) ----------
-- Stored INSIDE PostgreSQL (BYTEA) like listing images; served through the
-- public /api/gift-cards/[id]/image route (product artwork only). The admin
-- upload endpoint replaces the row (UNIQUE card_id) — never duplicates it.
CREATE TABLE IF NOT EXISTS gift_card_images (
  id            SERIAL PRIMARY KEY,
  card_id       INTEGER NOT NULL UNIQUE REFERENCES gift_cards(id) ON DELETE CASCADE,
  mime_type     TEXT NOT NULL,
  byte_size     INTEGER NOT NULL,
  original_name TEXT,                    -- display only; never trusted
  stored_name   TEXT NOT NULL,           -- server-generated random filename
  sha256        TEXT NOT NULL,
  data          BYTEA NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------- CODE EXPIRY (optional per-code deadline) ----------
-- NULL = never expires. Expired codes are NOT redeemable and are excluded
-- from the real availability counts everywhere.
ALTER TABLE gift_card_codes ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_gift_codes_expiry ON gift_card_codes (card_id, status, expires_at);

-- ---------- CONFIGURED REWARD (PKR credited to the wallet on redemption) ----------
-- The reward is applied through the SAME append-only wallet ledger — no
-- second wallet, no duplicate balance. reward_value = 0 means the card's
-- value is the code itself (admin fulfils per the card description).
ALTER TABLE gift_cards ADD COLUMN IF NOT EXISTS reward_value INTEGER NOT NULL DEFAULT 0;
ALTER TABLE gift_cards DROP CONSTRAINT IF EXISTS gift_cards_reward_value_check;
ALTER TABLE gift_cards ADD CONSTRAINT gift_cards_reward_value_check CHECK (reward_value >= 0);

-- ---------- LEDGER: new kinds for gift rewards + diamond top-up orders ----------
ALTER TABLE wallet_transactions DROP CONSTRAINT IF EXISTS wallet_transactions_kind_check;
ALTER TABLE wallet_transactions ADD CONSTRAINT wallet_transactions_kind_check
  CHECK (kind IN ('topup', 'admin_credit', 'admin_debit', 'withdrawal',
                  'gift_reward', 'topup_order', 'topup_order_refund'));

-- ---------- DIAMOND TOP-UP PACKAGES (admin-configured catalog) ----------
CREATE TABLE IF NOT EXISTS diamond_packages (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  diamonds   INTEGER NOT NULL CHECK (diamonds > 0),
  price      INTEGER NOT NULL CHECK (price > 0),   -- PKR, paid from wallet balance
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_diamond_packages_active ON diamond_packages (active, sort_order);

-- ---------- DIAMOND TOP-UP ORDERS (paid from wallet, admin fulfilled) ----------
-- The wallet debit happens EXACTLY ONCE at order creation (inside the same
-- transaction, under the per-user advisory lock). A rejection refunds the
-- exact amount back through the ledger; a completion only flips the status.
CREATE TABLE IF NOT EXISTS topup_orders (
  id             SERIAL PRIMARY KEY,
  request_code   TEXT UNIQUE NOT NULL,              -- TOP-XXXXXXXX
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  package_id     INTEGER REFERENCES diamond_packages(id) ON DELETE SET NULL,
  package_name   TEXT NOT NULL,                     -- snapshot at purchase time
  diamonds       INTEGER NOT NULL,
  price          INTEGER NOT NULL CHECK (price > 0),
  ff_uid         TEXT NOT NULL,                     -- Free Fire account UID
  ff_nickname    TEXT,                              -- Free Fire in-game nickname (set at order time)
  note           TEXT,
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'rejected')),
  decided_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  decided_at     TIMESTAMPTZ,
  admin_note     TEXT,
  whatsapp_status TEXT,                             -- sent | failed | skipped_unconfigured
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_topup_orders_status ON topup_orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_topup_orders_user ON topup_orders (user_id, created_at DESC);
-- ff_nickname was added after the table first shipped; ADD COLUMN IF NOT EXISTS
-- keeps the single-file migration idempotent on databases created before it.
ALTER TABLE topup_orders ADD COLUMN IF NOT EXISTS ff_nickname TEXT;
