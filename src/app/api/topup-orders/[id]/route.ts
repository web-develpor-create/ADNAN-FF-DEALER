import { withTransaction } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { topupDecisionSchema, firstZodError } from '@/lib/validation';
import { appendLedger, walletUserLock } from '@/lib/wallet';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/* ------------------------------------------------------------------ */
/* PATCH /api/topup-orders/[id]  { action: complete | reject, note? }  */
/* ADMIN-ONLY fulfilment decisions on a PENDING order:                 */
/*  - complete: the admin has ACTUALLY topped up the diamonds on the   */
/*    customer's Free Fire UID — flips the status exactly once         */
/*  - reject: flips the status AND refunds the exact price back to the */
/*    customer's wallet ledger in the SAME transaction (a rejection    */
/*    and its refund can never be split)                               */
/*  - the row is locked FOR UPDATE and only a PENDING row can be       */
/*    decided — a decided order can never be decided or refunded again */
/* ------------------------------------------------------------------ */
export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const admin = await getSessionUser();
    if (!admin || admin.role !== 'admin') {
      return jsonError('Admin access required', 403);
    }

    const { id } = await ctx.params;
    if (!/^\d+$/.test(id)) return jsonError('Invalid order id', 400);
    const orderId = Number(id);

    const raw = await readJson(req);
    if (!raw) return jsonError('Invalid request body', 400);
    const parsed = topupDecisionSchema.safeParse(raw);
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
    const { action, note } = parsed.data;

    const outcome = await withTransaction<
      | { ok: true; action: 'complete' | 'reject'; requestCode: string; refunded: number | null; newBalance: number | null }
      | { ok: false; reason: 'not_found' | 'already_decided' }
    >(async (tx) => {
      // Lock the order row and only ever decide a PENDING order.
      const pending = await tx.query<{
        user_id: number;
        request_code: string;
        price: number;
      }>(
        `SELECT user_id, request_code, price FROM topup_orders
         WHERE id = $1 AND status = 'pending' LIMIT 1 FOR UPDATE`,
        [orderId]
      );

      if (pending.rows.length === 0) {
        const current = await tx.query<{ status: string }>(
          'SELECT status FROM topup_orders WHERE id = $1 LIMIT 1',
          [orderId]
        );
        if (current.rows.length === 0) return { ok: false, reason: 'not_found' };
        return { ok: false, reason: 'already_decided' };
      }
      const order = pending.rows[0];

      if (action === 'complete') {
        await tx.query(
          `UPDATE topup_orders
           SET status = 'completed', decided_by = $1, decided_at = NOW(),
               admin_note = COALESCE($2, admin_note), updated_at = NOW()
           WHERE id = $3`,
          [admin.id, note || null, orderId]
        );
        return {
          ok: true,
          action: 'complete',
          requestCode: order.request_code,
          refunded: null,
          newBalance: null
        };
      }

      // reject: serialize with other wallet moves, flip status + refund
      // in this same transaction.
      await walletUserLock(tx, order.user_id);
      await tx.query(
        `UPDATE topup_orders
         SET status = 'rejected', decided_by = $1, decided_at = NOW(),
             admin_note = COALESCE($2, admin_note), updated_at = NOW()
         WHERE id = $3`,
        [admin.id, note || null, orderId]
      );
      const newBalance = await appendLedger(tx, {
        userId: order.user_id,
        amount: order.price,
        kind: 'topup_order_refund',
        note: `Refund for rejected diamond top-up order ${order.request_code}`
      });
      return {
        ok: true,
        action: 'reject',
        requestCode: order.request_code,
        refunded: order.price,
        newBalance
      };
    });

    if (!outcome.ok) {
      if (outcome.reason === 'not_found') return jsonError('Top-up order not found', 404);
      return jsonError('This order has already been decided', 409);
    }

    return jsonOk({
      message:
        outcome.action === 'complete'
          ? 'Order marked as completed — the customer can see the status in their dashboard'
          : `Order rejected and PKR ${outcome.refunded?.toLocaleString('en-PK')} refunded to the customer's wallet`,
      action: outcome.action,
      requestCode: outcome.requestCode,
      refunded: outcome.refunded,
      newBalance: outcome.newBalance
    });
  } catch (error) {
    console.error('[topup-orders:PATCH] error:', error);
    return jsonError('Failed to process the top-up order', 500);
  }
}
