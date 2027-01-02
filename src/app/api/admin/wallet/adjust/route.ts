import { withTransaction } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { walletAdjustSchema, firstZodError } from '@/lib/validation';
import { insertAdminThreadMessage } from '@/lib/chat';
import { getWalletSummary, walletUserLock } from '@/lib/wallet';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/* POST /api/admin/wallet/adjust  { userId, amount (+/-), note }       */
/* ADMIN-ONLY manual wallet operation. Appends an audited ledger row   */
/* ('admin_credit' / 'admin_debit') inside a transaction. Debits that  */
/* would overdraw the wallet are rejected. Customers can never modify  */
/* their own balance — this route requires the admin role.             */
/* ------------------------------------------------------------------ */
export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const raw = await readJson(req);
    if (!raw) return jsonError('Invalid request body', 400);
    const parsed = walletAdjustSchema.safeParse(raw);
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
    const { userId, amount, note } = parsed.data;

    const result = await withTransaction(async (tx) => {
      const users = await tx.query<{ id: number; username: string; role: string }>(
        'SELECT id, username, role FROM users WHERE id = $1 LIMIT 1',
        [userId]
      );
      const target = users.rows[0];
      if (!target || target.role !== 'user') {
        return { status: 'missing' as const };
      }

      await walletUserLock(tx, userId);

      if (amount < 0) {
        // Overdraw guard includes withdrawal holds: the admin can never
        // debit money that is already reserved for a pending payout.
        const summary = await getWalletSummary(tx, userId);
        if (summary.available + amount < 0) {
          return { status: 'overdraw' as const, balance: summary.available };
        }
      }

      await tx.query(
        `INSERT INTO wallet_transactions (user_id, amount, kind, note, created_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [userId, amount, amount > 0 ? 'admin_credit' : 'admin_debit', note, admin.id]
      );
      const bal = await tx.query<{ total: number }>(
        'SELECT COALESCE(SUM(amount), 0)::int AS total FROM wallet_transactions WHERE user_id = $1',
        [userId]
      );
      await insertAdminThreadMessage(tx, {
        customerId: userId,
        adminSenderId: admin.id,
        body:
          `WALLET ${amount > 0 ? 'CREDIT' : 'DEBIT'}\n\n` +
          `An amount of PKR ${Math.abs(amount).toLocaleString('en-PK')} was ` +
          `${amount > 0 ? 'added to' : 'deducted from'} your wallet.\n` +
          `Reason: ${note}\nNew wallet balance: PKR ${bal.rows[0].total.toLocaleString('en-PK')}.`
      });
      return { status: 'ok' as const, username: target.username, balance: bal.rows[0].total };
    });

    if (result.status === 'missing') return jsonError('Customer account not found', 404);
    if (result.status === 'overdraw') {
      return jsonError(
        `Debit exceeds the available balance (PKR ${result.balance}).`,
        400
      );
    }
    return jsonOk({
      message: `Wallet updated for ${result.username}`,
      balance: result.balance
    });
  } catch (error) {
    console.error('[admin:wallet:adjust] error:', error);
    return jsonError('Failed to adjust the wallet', 500);
  }
}
