import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { jsonOk, jsonError } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/* GET /api/wallet                                                     */
/* Returns the signed-in customer's REAL wallet balance (the sum of    */
/* their append-only ledger) and their transaction history.            */
/* User-specific: a user can only ever see their own ledger.           */
/* ------------------------------------------------------------------ */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to view your wallet', 401);

    const balance = await query<{ total: number }>(
      'SELECT COALESCE(SUM(amount), 0)::int AS total FROM wallet_transactions WHERE user_id = $1',
      [user.id]
    );
    const txs = await query<{
      id: number;
      amount: number;
      kind: string;
      note: string | null;
      created_at: Date;
    }>(
      `SELECT id, amount, kind, note, created_at
       FROM wallet_transactions WHERE user_id = $1
       ORDER BY created_at DESC, id DESC LIMIT 100`,
      [user.id]
    );

    return jsonOk({
      balance: balance.rows[0].total,
      transactions: txs.rows.map((t) => ({
        id: t.id,
        amount: t.amount,
        kind: t.kind,
        note: t.note,
        createdAt: t.created_at
      }))
    });
  } catch (error) {
    console.error('[wallet] error:', error);
    return jsonError('Failed to load wallet', 500);
  }
}
