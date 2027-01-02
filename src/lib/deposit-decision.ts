/**
 * Shared ADMIN deposit-decision pipeline.
 * Used by:
 *  - POST /api/admin/wallet/deposits/[id]        (dashboard approval)
 *  - POST /api/admin/approvals/deposit           (WhatsApp review link)
 * Both require an authenticated admin session; the token path ADDITIONALLY
 * consumes a single-use expiring review token. See the route header comments
 * for the full safety chain (lock + row-lock + credit-once + audit).
 */
import crypto from 'node:crypto';
import { withTransaction } from '@/lib/db';
import { insertAdminThreadMessage } from '@/lib/chat';
import { METHOD_LABEL } from '@/lib/format';
import { walletUserLock, creditDepositOnce } from '@/lib/wallet';
import { sendAdminWhatsApp, buildDepositApprovedMessage } from '@/lib/whatsapp';
import type { SessionUser } from '@/lib/auth';

export interface DepositDecisionInput {
  depositId: number;
  action: 'approve' | 'reject';
  note?: string;
  confirmedReceived?: boolean;
  confirmedFraud?: boolean;
  /** Raw single-use review token (WhatsApp link) — optional. */
  token?: string;
}

export type DepositDecisionOutcome =
  | { status: 'ok'; action: 'approve' | 'reject'; requestCode: string; amount: number; balance: number | null; fraud: boolean }
  | { status: 'missing' }
  | { status: 'decided' }
  | { status: 'invalid_token' };

export async function decideDeposit(
  admin: SessionUser,
  input: DepositDecisionInput
): Promise<DepositDecisionOutcome> {
  const { depositId, action, note, confirmedReceived, confirmedFraud, token } = input;

  if (action === 'approve' && confirmedReceived !== true) {
    // Enforced before reaching here by the route validation; keep as a hard
    // internal guarantee as well.
    throw new Error('Approval requires confirmedReceived=true');
  }

  return withTransaction(async (tx) => {
    // 1) Consume the single-use review token when one was supplied.
    let tokenUsed = false;
    if (token) {
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const consumed = await tx.query<{ id: number; deposit_id: number }>(
        `UPDATE admin_approval_tokens
         SET used_at = NOW(), used_by = $1
         WHERE token_hash = $2 AND used_at IS NULL AND expires_at > NOW()
         RETURNING id, deposit_id`,
        [admin.id, tokenHash]
      );
      if (consumed.rows.length === 0 || consumed.rows[0].deposit_id !== depositId) {
        return { status: 'invalid_token' as const };
      }
      tokenUsed = true;
    }

    // 2) Row-locked read: concurrent double-decisions serialize here.
    const deposit = await tx.query<{
      id: number;
      user_id: number;
      username: string;
      request_code: string | null;
      amount: number;
      method: string;
      status: string;
      ai_risk_level: string | null;
    }>(
      `SELECT t.id, t.user_id, u.username, t.request_code, t.amount, t.method, t.status, t.ai_risk_level
       FROM wallet_topups t JOIN users u ON u.id = t.user_id
       WHERE t.id = $1 FOR UPDATE OF t LIMIT 1`,
      [depositId]
    );
    const dep = deposit.rows[0];
    if (!dep) return { status: 'missing' as const };
    if (dep.status !== 'pending') return { status: 'decided' as const };

    await walletUserLock(tx, dep.user_id);

    const requestCode = dep.request_code ?? `DEP-${String(dep.id).padStart(6, '0')}`;

    if (action === 'approve') {
      // 3) Credit exactly once (partial-UNIQUE-index backed).
      const credit = await creditDepositOnce(tx, {
        userId: dep.user_id,
        topupId: dep.id,
        amount: dep.amount,
        note: `Deposit approved (${requestCode}) — verified by admin`,
        createdBy: admin.id
      });
      if (credit.outcome === 'already') return { status: 'decided' as const };

      await tx.query(
        `UPDATE wallet_topups SET status = 'approved', decided_by = $1, decided_at = NOW(), note = $2 WHERE id = $3`,
        [admin.id, note || null, dep.id]
      );
      await tx.query(
        `INSERT INTO wallet_audit_log (actor_id, action, entity_type, entity_id, detail)
         VALUES ($1, 'deposit_approved', 'wallet_topup', $2, $3)`,
        [
          admin.id,
          dep.id,
          JSON.stringify({
            requestCode,
            amount: dep.amount,
            method: dep.method,
            aiRiskLevel: dep.ai_risk_level,
            tokenUsed,
            balanceAfter: credit.balance
          })
        ]
      );
      await insertAdminThreadMessage(tx, {
        customerId: dep.user_id,
        adminSenderId: admin.id,
        body:
          `DEPOSIT APPROVED — WALLET CREDITED\n\nYour ${METHOD_LABEL[dep.method] ?? dep.method} deposit of ` +
          `PKR ${dep.amount.toLocaleString('en-PK')} (${requestCode}) was verified against the receiving account and your wallet has been credited.\n` +
          `New wallet balance: PKR ${credit.balance.toLocaleString('en-PK')}.` +
          (note ? `\nNote: ${note}` : '')
      });
      return {
        status: 'ok' as const,
        action,
        requestCode,
        amount: dep.amount,
        balance: credit.balance,
        fraud: false
      };
    }

    // ---- reject ----
    await tx.query(
      `UPDATE wallet_topups SET status = 'rejected', decided_by = $1, decided_at = NOW(), note = $2 WHERE id = $3`,
      [admin.id, note || null, dep.id]
    );
    await tx.query(
      `INSERT INTO wallet_audit_log (actor_id, action, entity_type, entity_id, detail)
       VALUES ($1, $2, 'wallet_topup', $3, $4)`,
      [
        admin.id,
        confirmedFraud ? 'fraud_confirmed' : 'deposit_rejected',
        dep.id,
        JSON.stringify({
          requestCode,
          amount: dep.amount,
          method: dep.method,
          aiRiskLevel: dep.ai_risk_level,
          note: note || null,
          fraud: confirmedFraud === true
        })
      ]
    );
    await insertAdminThreadMessage(tx, {
      customerId: dep.user_id,
      adminSenderId: admin.id,
      body:
        `DEPOSIT REJECTED\n\nYour ${METHOD_LABEL[dep.method] ?? dep.method} deposit of ` +
        `PKR ${dep.amount.toLocaleString('en-PK')} (${requestCode}) was NOT verified and nothing was credited.` +
        (confirmedFraud
          ? '\nThis submission was recorded as confirmed payment fraud. Fake, edited or reused screenshots can lead to permanent account suspension after admin review.'
          : '') +
        (note ? `\nReason: ${note}` : '') +
        '\nIf you believe this decision is a mistake, you can appeal by replying in this chat — the admin will re-review the evidence.'
    });
    return {
      status: 'ok' as const,
      action,
      requestCode,
      amount: dep.amount,
      balance: null,
      fraud: confirmedFraud === true
    };
  });
}

/** Post-decision WhatsApp notification (best-effort, never blocks). */
export async function notifyDepositDecision(
  depositId: number,
  outcome: Extract<DepositDecisionOutcome, { status: 'ok' }>
): Promise<void> {
  if (outcome.action !== 'approve') return;
  await sendAdminWhatsApp(
    'deposit_approved',
    'wallet_topup',
    depositId,
    buildDepositApprovedMessage(outcome.requestCode, outcome.amount, outcome.balance ?? 0)
  );
}
