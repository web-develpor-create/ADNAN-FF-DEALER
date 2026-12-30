import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { getWalletSummary } from '@/lib/wallet';
import { jsonOk, jsonError } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/* GET /api/wallet                                                     */
/* Returns the signed-in customer's REAL wallet state: the ledger       */
/* balance, the spendable amount (balance minus withdrawal holds), the  */
/* pending deposit/withdrawal counts, and the transaction history.      */
/* User-specific: a user can only ever see their own ledger.            */
/* ------------------------------------------------------------------ */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to view your wallet', 401);

    const summary = await getWalletSummary({ query }, user.id);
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
      balance: summary.balance,
      available: summary.available,
      pendingDeposits: { count: summary.pendingDepositsCount, sum: summary.pendingDepositsSum },
      heldWithdrawals: { count: summary.heldWithdrawalsCount, sum: summary.heldWithdrawalsSum },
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
