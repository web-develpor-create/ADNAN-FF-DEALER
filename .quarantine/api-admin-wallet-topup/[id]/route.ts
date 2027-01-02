import { query, withTransaction } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { topupDecisionSchema, firstZodError } from '@/lib/validation';
import { insertAdminThreadMessage } from '@/lib/chat';
import { METHOD_LABEL } from '@/lib/format';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/* ------------------------------------------------------------------ */
/* POST /api/admin/wallet/topup/[id]  { action: 'verify' | 'reject' }  */
/* ADMIN-ONLY top-up decision. verify() credits the wallet exactly ONCE */
/* inside a single transaction (top-up row transitioned pending ->      */
/* verified with a row-locked re-check, ledger row appended, customer   */
/* notified in chat). Duplicate decisions are rejected with 409.        */
/* Customers can NEVER reach this route: requireAdmin() gates it.       */
/* ------------------------------------------------------------------ */
export async function POST(req: Request, ctx: Ctx) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const { id } = await ctx.params;
    const topupId = Number(id);
    if (!/^\d+$/.test(id) || !Number.isInteger(topupId) || topupId <= 0) {
      return jsonError('Invalid top-up request id', 400);
    }

    const raw = await readJson(req);
    if (!raw) return jsonError('Invalid request body', 400);
    const parsed = topupDecisionSchema.safeParse(raw);
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
    const { action, note } = parsed.data;

    const outcome = await withTransaction(async (tx) => {
      // Row-locked read: concurrent double-decisions serialize here.
      const rows = await tx.query<{
        id: number;
        user_id: number;
        username: string;
        amount: number;
        method: string;
        status: string;
      }>(
        `SELECT t.id, t.user_id, u.username, t.amount, t.method, t.status
         FROM wallet_topups t JOIN users u ON u.id = t.user_id
         WHERE t.id = $1 FOR UPDATE OF t LIMIT 1`,
        [topupId]
      );
      const topup = rows.rows[0];
      if (!topup) return { status: 'missing' as const };
      if (topup.status !== 'pending') return { status: 'decided' as const };

      if (action === 'verify') {
        await tx.query(
          `UPDATE wallet_topups
           SET status = 'verified', decided_by = $1, decided_at = NOW(), note = $2
           WHERE id = $3`,
          [admin.id, note || null, topupId]
        );
        await tx.query(
          `INSERT INTO wallet_transactions (user_id, amount, kind, note, topup_id, created_by)
           VALUES ($1, $2, 'topup', $3, $4, $5)`,
          [topup.user_id, topup.amount, `Wallet top-up verified (#${topupId})`, topupId, admin.id]
        );
        const bal = await tx.query<{ total: number }>(
          'SELECT COALESCE(SUM(amount), 0)::int AS total FROM wallet_transactions WHERE user_id = $1',
          [topup.user_id]
        );
        await insertAdminThreadMessage(tx, {
          customerId: topup.user_id,
          adminSenderId: admin.id,
          body:
            `WALLET TOP-UP VERIFIED\n\nYour ${METHOD_LABEL[topup.method] ?? topup.method} top-up of ` +
            `PKR ${topup.amount.toLocaleString('en-PK')} (request #${topupId}) has been verified.` +
            `\nNew wallet balance: PKR ${bal.rows[0].total.toLocaleString('en-PK')}.` +
            (note ? `\nNote: ${note}` : '')
        });
        return { status: 'ok' as const, balance: bal.rows[0].total };
      }

      await tx.query(
        `UPDATE wallet_topups
         SET status = 'rejected', decided_by = $1, decided_at = NOW(), note = $2
         WHERE id = $3`,
        [admin.id, note || null, topupId]
      );
      await insertAdminThreadMessage(tx, {
        customerId: topup.user_id,
        adminSenderId: admin.id,
        body:
          `WALLET TOP-UP REJECTED\n\nYour ${METHOD_LABEL[topup.method] ?? topup.method} top-up of ` +
          `PKR ${topup.amount.toLocaleString('en-PK')} (request #${topupId}) was NOT verified and no balance was credited.` +
          (note ? `\nReason: ${note}` : '\nPlease contact the admin in this chat for details.')
      });
      return { status: 'ok' as const, balance: null };
    });

    if (outcome.status === 'missing') return jsonError('Top-up request not found', 404);
    if (outcome.status === 'decided') {
      return jsonError('This top-up request was already decided', 409);
    }
    return jsonOk({
      message: action === 'verify' ? 'Top-up verified and wallet credited' : 'Top-up rejected — nothing credited',
      balance: outcome.balance
    });
  } catch (error) {
    console.error('[admin:wallet:topup] error:', error);
    return jsonError('Failed to process the top-up decision', 500);
  }
}
