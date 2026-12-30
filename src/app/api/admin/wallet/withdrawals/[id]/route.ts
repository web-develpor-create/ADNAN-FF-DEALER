import { query, withTransaction } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { withdrawalDecisionSchema, firstZodError } from '@/lib/validation';
import { insertAdminThreadMessage } from '@/lib/chat';
import { METHOD_LABEL } from '@/lib/format';
import { walletUserLock, appendLedger, getWalletSummary } from '@/lib/wallet';
import { sendAdminWhatsApp, buildWithdrawalPaidMessage } from '@/lib/whatsapp';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/* ------------------------------------------------------------------ */
/* POST /api/admin/wallet/withdrawals/[id]                              */
/* ADMIN-ONLY withdrawal decisions:                                     */
/*  - approve: pending -> approved (funds stay held).                   */
/*  - reject:  pending|approved -> rejected — the held amount is        */
/*             released back to the available balance automatically.    */
/*  - mark_paid: approved -> paid, AFTER the admin actually sent the    */
/*             money manually. Requires the outgoing payment reference, */
/*             debits the ledger exactly once (kind 'withdrawal') under */
/*             the wallet lock, and refuses a negative balance.         */
/* Every decision is audited and messaged to the customer in chat.      */
/* ------------------------------------------------------------------ */
export async function POST(req: Request, ctx: Ctx) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const { id } = await ctx.params;
    const withdrawalId = Number(id);
    if (!/^\d+$/.test(id) || !Number.isInteger(withdrawalId) || withdrawalId <= 0) {
      return jsonError('Invalid withdrawal request id', 400);
    }

    const raw = await readJson(req);
    if (!raw) return jsonError('Invalid request body', 400);
    const parsed = withdrawalDecisionSchema.safeParse(raw);
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
    const { action, payment_reference, note } = parsed.data;

    if (action === 'mark_paid' && !payment_reference) {
      return jsonError('Marking a withdrawal PAID requires the payment transaction ID of the outgoing payment', 400);
    }

    const outcome = await withTransaction(async (tx) => {
      const rows = await tx.query<{
        id: number;
        user_id: number;
        username: string;
        request_code: string;
        amount: number;
        method: string;
        status: string;
      }>(
        `SELECT w.id, w.user_id, u.username, w.request_code, w.amount, w.method, w.status
         FROM wallet_withdrawals w JOIN users u ON u.id = w.user_id
         WHERE w.id = $1 FOR UPDATE OF w LIMIT 1`,
        [withdrawalId]
      );
      const wd = rows.rows[0];
      if (!wd) return { status: 'missing' as const };

      await walletUserLock(tx, wd.user_id);

      if (action === 'approve') {
        if (wd.status !== 'pending') return { status: 'badState' as const, current: wd.status };
        await tx.query(
          `UPDATE wallet_withdrawals SET status = 'approved', decided_by = $1, decided_at = NOW(), admin_note = $2, updated_at = NOW() WHERE id = $3`,
          [admin.id, note || null, wd.id]
        );
        await tx.query(
          `INSERT INTO wallet_audit_log (actor_id, action, entity_type, entity_id, detail)
           VALUES ($1, 'withdrawal_approved', 'wallet_withdrawal', $2, $3)`,
          [admin.id, wd.id, JSON.stringify({ requestCode: wd.request_code, amount: wd.amount })]
        );
        await insertAdminThreadMessage(tx, {
          customerId: wd.user_id,
          adminSenderId: admin.id,
          body:
            `WITHDRAWAL APPROVED\n\nYour withdrawal of PKR ${wd.amount.toLocaleString('en-PK')} (${wd.request_code}) has been approved. ` +
            `The admin will send the payment to your ${METHOD_LABEL[wd.method] ?? wd.method} account manually and mark it PAID — the amount stays on hold until then.`
        });
        return { status: 'ok' as const, action, requestCode: wd.request_code, amount: wd.amount, method: wd.method, balance: null, reference: null };
      }

      if (action === 'reject') {
        if (wd.status !== 'pending' && wd.status !== 'approved') {
          return { status: 'badState' as const, current: wd.status };
        }
        // Rejection releases the hold automatically: the amount only counts
        // against available balance while status is pending/approved.
        await tx.query(
          `UPDATE wallet_withdrawals SET status = 'rejected', decided_by = $1, decided_at = NOW(), admin_note = $2, updated_at = NOW() WHERE id = $3`,
          [admin.id, note || null, wd.id]
        );
        const summary = await getWalletSummary(tx, wd.user_id);
        await tx.query(
          `INSERT INTO wallet_audit_log (actor_id, action, entity_type, entity_id, detail)
           VALUES ($1, 'withdrawal_rejected', 'wallet_withdrawal', $2, $3)`,
          [admin.id, wd.id, JSON.stringify({ requestCode: wd.request_code, amount: wd.amount, released: true })]
        );
        await insertAdminThreadMessage(tx, {
          customerId: wd.user_id,
          adminSenderId: admin.id,
          body:
            `WITHDRAWAL REJECTED\n\nYour withdrawal request ${wd.request_code} (PKR ${wd.amount.toLocaleString('en-PK')}) was not completed. ` +
            `The held amount has been released back to your available balance.\nAvailable balance: PKR ${summary.available.toLocaleString('en-PK')}.` +
            (note ? `\nReason: ${note}` : '')
        });
        return { status: 'ok' as const, action, requestCode: wd.request_code, amount: wd.amount, method: wd.method, balance: summary.available, reference: null };
      }

      // ---- mark_paid ----
      if (wd.status !== 'approved') {
        return { status: 'badState' as const, current: wd.status };
      }
      // Final guard: never push the ledger negative. The held amount covers
      // this withdrawal, but admin debits in the meantime could have eaten it.
      const summary = await getWalletSummary(tx, wd.user_id);
      if (summary.balance < wd.amount) {
        return { status: 'insufficient' as const };
      }
      const balance = await appendLedger(tx, {
        userId: wd.user_id,
        amount: -wd.amount,
        kind: 'withdrawal',
        note: `Withdrawal paid out (${wd.request_code}) via ${METHOD_LABEL[wd.method] ?? wd.method} — ref ${payment_reference}`,
        createdBy: admin.id
      });
      await tx.query(
        `UPDATE wallet_withdrawals
         SET status = 'paid', paid_by = $1, paid_at = NOW(), payment_reference = $2, admin_note = COALESCE($3, admin_note), updated_at = NOW()
         WHERE id = $4`,
        [admin.id, payment_reference, note || null, wd.id]
      );
      await tx.query(
        `INSERT INTO wallet_audit_log (actor_id, action, entity_type, entity_id, detail)
         VALUES ($1, 'withdrawal_paid', 'wallet_withdrawal', $2, $3)`,
        [admin.id, wd.id, JSON.stringify({ requestCode: wd.request_code, amount: wd.amount, reference: payment_reference, balanceAfter: balance })]
      );
      await insertAdminThreadMessage(tx, {
        customerId: wd.user_id,
        adminSenderId: admin.id,
        body:
          `WITHDRAWAL PAID\n\nPKR ${wd.amount.toLocaleString('en-PK')} has been sent to your ${METHOD_LABEL[wd.method] ?? wd.method} account (${wd.request_code}).\n` +
          `Payment reference: ${payment_reference}\nNew wallet balance: PKR ${balance.toLocaleString('en-PK')}.` +
          (note ? `\nNote: ${note}` : '')
      });
      return { status: 'ok' as const, action, requestCode: wd.request_code, amount: wd.amount, method: wd.method, balance, reference: payment_reference };
    });

    if (outcome.status === 'missing') return jsonError('Withdrawal request not found', 404);
    if (outcome.status === 'badState') {
      return jsonError(`This withdrawal is already "${outcome.current}" — ${action} is not applicable`, 409);
    }
    if (outcome.status === 'insufficient') {
      return jsonError('Refusing to mark PAID: the wallet balance can no longer cover this amount (no negative balances)', 409);
    }

    // Post-transaction WhatsApp notification to the admin (best-effort).
    if (outcome.action === 'mark_paid') {
      await sendAdminWhatsApp(
        'withdrawal_paid',
        'wallet_withdrawal',
        withdrawalId,
        buildWithdrawalPaidMessage(outcome.requestCode, outcome.amount, outcome.reference ?? '-')
      );
    }

    return jsonOk({
      message:
        outcome.action === 'approve'
          ? 'Withdrawal approved — amount remains held until you mark it PAID'
          : outcome.action === 'reject'
            ? 'Withdrawal rejected — held amount released back to the customer balance'
            : 'Withdrawal marked PAID — ledger debited, customer notified',
      requestCode: outcome.requestCode,
      balance: outcome.balance
    });
  } catch (error) {
    console.error('[admin:wallet:withdrawal] error:', error);
    return jsonError('Failed to process the withdrawal decision', 500);
  }
}
