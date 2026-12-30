import { query } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { jsonOk, jsonError } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/* GET /api/admin/wallet                                               */
/* ADMIN-ONLY operational overview: pending top-up requests, customer  */
/* balances, recent ledger entries. Read-only inspection data.         */
/* ------------------------------------------------------------------ */
export async function GET() {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const pending = await query<{
      id: number;
      user_id: number;
      username: string;
      email: string;
      amount: number;
      method: string;
      sender_ref: string;
      created_at: Date;
    }>(
      `SELECT t.id, t.user_id, u.username, u.email, t.amount, t.method, t.sender_ref, t.created_at
       FROM wallet_topups t JOIN users u ON u.id = t.user_id
       WHERE t.status = 'pending'
       ORDER BY t.created_at ASC LIMIT 100`
    );

    const balances = await query<{ user_id: number; username: string; email: string; total: number }>(
      `SELECT u.id AS user_id, u.username, u.email,
              COALESCE(SUM(w.amount), 0)::int AS total
       FROM users u
       LEFT JOIN wallet_transactions w ON w.user_id = u.id
       WHERE u.role = 'user'
       GROUP BY u.id, u.username, u.email
       HAVING COALESCE(SUM(w.amount), 0) <> 0 OR EXISTS (SELECT 1 FROM wallet_transactions w2 WHERE w2.user_id = u.id)
       ORDER BY total DESC LIMIT 200`
    );

    const txs = await query<{
      id: number;
      amount: number;
      kind: string;
      note: string | null;
      created_at: Date;
      username: string;
      actor: string | null;
    }>(
      `SELECT w.id, w.amount, w.kind, w.note, w.created_at, u.username,
              a.username AS actor
       FROM wallet_transactions w
       JOIN users u ON u.id = w.user_id
       LEFT JOIN users a ON a.id = w.created_by
       ORDER BY w.created_at DESC, w.id DESC LIMIT 100`
    );

    const counts = await query<{ pending_topups: number; decisions: number }>(
      `SELECT
         (SELECT COUNT(*)::int FROM wallet_topups WHERE status = 'pending') AS pending_topups,
         (SELECT COUNT(*)::int FROM wallet_transactions) AS decisions`
    );

    return jsonOk({
      pendingTopups: pending.rows.map((t) => ({
        id: t.id,
        userId: t.user_id,
        username: t.username,
        email: t.email,
        amount: t.amount,
        method: t.method,
        senderRef: t.sender_ref,
        createdAt: t.created_at
      })),
      balances: balances.rows,
      transactions: txs.rows.map((t) => ({
        id: t.id,
        amount: t.amount,
        kind: t.kind,
        note: t.note,
        createdAt: t.created_at,
        username: t.username,
        actor: t.actor
      })),
      counts: counts.rows[0]
    });
  } catch (error) {
    console.error('[admin:wallet] error:', error);
    return jsonError('Failed to load wallet overview', 500);
  }
}
