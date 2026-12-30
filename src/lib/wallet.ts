/**
 * Core wallet operations shared by every money-moving route.
 *
 * Money rules enforced here (all inside DB transactions):
 *  - The ledger is append-only; a wallet balance is always SUM(amount).
 *  - Withdrawal requests HOLD funds: available = ledger SUM - held.
 *  - Every balance mutation takes a per-user PostgreSQL advisory lock so
 *    concurrent deposits/withdrawals/adjustments can never race a balance
 *    check (no double-spend, no negative balances).
 *  - Deposit credits are idempotent: at most ONE ledger row per top-up
 *    request, enforced by a partial UNIQUE index + row-locked re-check.
 */
import crypto from 'node:crypto';
import type { PoolClient, QueryResult, QueryResultRow } from 'pg';
import { isUniqueViolation } from './db';

/** Minimal query-runner shape shared by the pool, pool clients and transactions. */
export type QueryFn = {
  query: <T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[]
  ) => Promise<QueryResult<T>>;
};

/** Advisory-lock namespace for per-user wallet operations. */
const WALLET_LOCK_NS = 424242;

export function walletUserLock(tx: PoolClient, userId: number): Promise<void> {
  return tx.query('SELECT pg_advisory_xact_lock($1, $2)', [WALLET_LOCK_NS, userId]).then(() => undefined);
}

export type WalletLedgerKind =
  | 'topup'
  | 'admin_credit'
  | 'admin_debit'
  | 'withdrawal'
  | 'gift_reward'
  | 'topup_order'
  | 'topup_order_refund';

export interface WalletSummary {
  /** Ledger balance (verified credits - debits). */
  balance: number;
  /** Sum of deposit requests still PENDING (not yet credited, not held). */
  pendingDepositsCount: number;
  pendingDepositsSum: number;
  /** Sum of withdrawal requests PENDING or APPROVED — funds on hold. */
  heldWithdrawalsCount: number;
  heldWithdrawalsSum: number;
  /** Spendable funds right now = balance - held withdrawals. */
  available: number;
}

/** Read the real wallet state for one user (works with pool or tx clients). */
export async function getWalletSummary(
  qf: QueryFn,
  userId: number
): Promise<WalletSummary> {
  const ledger = await qf.query<{ total: number }>(
    'SELECT COALESCE(SUM(amount), 0)::int AS total FROM wallet_transactions WHERE user_id = $1',
    [userId]
  );
  const deposits = await qf.query<{ n: number; sum: number }>(
    "SELECT COUNT(*)::int AS n, COALESCE(SUM(amount), 0)::int AS sum FROM wallet_topups WHERE user_id = $1 AND status = 'pending'",
    [userId]
  );
  const holds = await qf.query<{ n: number; sum: number }>(
    "SELECT COUNT(*)::int AS n, COALESCE(SUM(amount), 0)::int AS sum FROM wallet_withdrawals WHERE user_id = $1 AND status IN ('pending','approved')",
    [userId]
  );
  const balance = ledger.rows[0].total;
  const heldSum = holds.rows[0].sum;
  return {
    balance,
    pendingDepositsCount: deposits.rows[0].n,
    pendingDepositsSum: deposits.rows[0].sum,
    heldWithdrawalsCount: holds.rows[0].n,
    heldWithdrawalsSum: heldSum,
    available: balance - heldSum
  };
}

/**
 * Append ONE credit/debit row to the append-only ledger.
 * Caller must already hold the wallet lock and be inside a transaction.
 * Returns the new balance after the insert.
 */
export async function appendLedger(
  tx: PoolClient,
  opts: {
    userId: number;
    amount: number; // signed: +credit / -debit
    kind: WalletLedgerKind;
    note: string;
    topupId?: number | null;
    createdBy?: number | null;
  }
): Promise<number> {
  await tx.query(
    `INSERT INTO wallet_transactions (user_id, amount, kind, note, topup_id, created_by)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [opts.userId, opts.amount, opts.kind, opts.note, opts.topupId ?? null, opts.createdBy ?? null]
  );
  const bal = await tx.query<{ total: number }>(
    'SELECT COALESCE(SUM(amount), 0)::int AS total FROM wallet_transactions WHERE user_id = $1',
    [opts.userId]
  );
  return bal.rows[0].total;
}

/**
 * Credit an approved deposit EXACTLY ONCE. Safe against double approval:
 *  - the caller re-checks status under the wallet lock, and
 *  - the partial UNIQUE index (topup_id + kind='topup') makes a second
 *    ledger row for the same deposit impossible at the DB level.
 * Returns 'credited' with the new balance, or 'already' when the deposit
 * was already credited (idempotent replay).
 */
export async function creditDepositOnce(
  tx: PoolClient,
  opts: { userId: number; topupId: number; amount: number; note: string; createdBy: number | null }
): Promise<{ outcome: 'credited' | 'already'; balance: number }> {
  const existing = await tx.query<{ id: number }>(
    "SELECT id FROM wallet_transactions WHERE topup_id = $1 AND kind = 'topup' LIMIT 1",
    [opts.topupId]
  );
  if (existing.rows.length > 0) {
    const bal = await tx.query<{ total: number }>(
      'SELECT COALESCE(SUM(amount), 0)::int AS total FROM wallet_transactions WHERE user_id = $1',
      [opts.userId]
    );
    return { outcome: 'already', balance: bal.rows[0].total };
  }
  try {
    const balance = await appendLedger(tx, {
      userId: opts.userId,
      amount: opts.amount,
      kind: 'topup',
      note: opts.note,
      topupId: opts.topupId,
      createdBy: opts.createdBy
    });
    return { outcome: 'credited', balance };
  } catch (error) {
    // Concurrent credit raced past the check: the unique index caught it.
    if (isUniqueViolation(error)) return { outcome: 'already', balance: -1 };
    throw error;
  }
}

const REQUEST_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no confusing chars

/** Public request code like DEP-7K2M9QXW / WD-7K2M9QXW / TOP-7K2M9QXW (crypto-random). */
export function generateRequestCode(prefix: 'DEP' | 'WD' | 'TOP'): string {
  const bytes = crypto.randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i++) code += REQUEST_ALPHABET[bytes[i] % REQUEST_ALPHABET.length];
  return `${prefix}-${code}`;
}

/** Normalize a transaction reference for duplicate detection. */
export function normalizeTrxRef(ref: string): string {
  return ref.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
