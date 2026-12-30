import crypto from 'node:crypto';
import { query } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { depositDecisionSchema, firstZodError } from '@/lib/validation';
import { decideDeposit, notifyDepositDecision } from '@/lib/deposit-decision';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/* POST /api/admin/approvals/deposit                                    */
/* Secure approval entry point for the WhatsApp review link.            */
/*                                                                      */
/* Identity chain:                                                      */
/*  1. requireAdmin() — an authenticated admin SESSION is mandatory.    */
/*     A WhatsApp link alone (or any free-text message) authorizes      */
/*     nothing: no session, no decision.                                */
/*  2. The single-use token is consumed ATOMICALLY as part of the       */
/*     decision transaction — replay and expired tokens are rejected.   */
/*  3. Approval additionally requires confirmedReceived=true.           */
/* Every decision is logged with the acting admin in the audit trail.   */
/* ------------------------------------------------------------------ */
export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required — sign in as the admin, then reopen the review link', 403);

    const raw = await readJson(req);
    if (!raw) return jsonError('Invalid request body', 400);
    const parsed = depositDecisionSchema.safeParse(raw);
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
    const { action, note, confirmedReceived, token } = parsed.data;

    if (!token) {
      return jsonError('Missing review token', 400);
    }
    if (action === 'approve' && confirmedReceived !== true) {
      return jsonError(
        'Approval requires your explicit confirmation that the payment was ACTUALLY received in the admin payment account (tick the confirmation box).',
        400
      );
    }

    // Resolve the token to its deposit BEFORE the decision transaction so we
    // can return precise errors. The token itself is consumed inside
    // decideDeposit() atomically (no replay window).
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const tokenRow = await query<{ id: number; deposit_id: number; expires_at: Date; used_at: Date | null }>(
      'SELECT id, deposit_id, expires_at, used_at FROM admin_approval_tokens WHERE token_hash = $1 LIMIT 1',
      [tokenHash]
    );
    if (tokenRow.rows.length === 0) return jsonError('Unknown or invalid review token', 404);
    const t = tokenRow.rows[0];
    if (t.used_at) return jsonError('This review link was already used (tokens are single-use)', 409);
    if (new Date(t.expires_at).getTime() < Date.now()) {
      return jsonError('This review link has expired. Decide the deposit from the admin dashboard instead.', 409);
    }

    const outcome = await decideDeposit(admin, {
      depositId: t.deposit_id,
      action,
      note: note || undefined,
      confirmedReceived,
      confirmedFraud: false,
      token
    });

    if (outcome.status === 'invalid_token') return jsonError('This review link is invalid, expired or was already used', 409);
    if (outcome.status === 'missing') return jsonError('Deposit request not found', 404);
    if (outcome.status === 'decided') {
      return jsonError('This deposit request was already decided (single decision per request)', 409);
    }

    await notifyDepositDecision(t.deposit_id, outcome);

    return jsonOk({
      message:
        outcome.action === 'approve'
          ? `Payment confirmed — deposit ${outcome.requestCode} credited exactly once`
          : `Deposit ${outcome.requestCode} rejected — nothing credited`,
      requestCode: outcome.requestCode,
      balance: outcome.balance
    });
  } catch (error) {
    console.error('[admin:approvals:deposit] error:', error);
    return jsonError('Failed to process the approval', 500);
  }
}
