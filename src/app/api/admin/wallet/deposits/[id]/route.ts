import { requireAdmin } from '@/lib/auth';
import { depositDecisionSchema, firstZodError } from '@/lib/validation';
import { decideDeposit, notifyDepositDecision } from '@/lib/deposit-decision';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/* ------------------------------------------------------------------ */
/* POST /api/admin/wallet/deposits/[id]                                 */
/* ADMIN-ONLY deposit decision { action: 'approve' | 'reject', ... }.   */
/*                                                                       */
/* Approval requires the admin's EXPLICIT confirmation that the payment  */
/* was actually received (confirmedReceived: true) — the screenshot and  */
/* the AI report are evidence only and can never credit a wallet.        */
/*                                                                       */
/* Safety chain (all inside ONE transaction — see deposit-decision.ts):  */
/*  1. Optional single-use review token is consumed atomically           */
/*     (hash lookup, expiry check, replay impossible).                   */
/*  2. Row-locked re-check: only PENDING deposits can be decided.        */
/*  3. Per-user advisory lock serializes every balance mutation.         */
/*  4. Credit exactly once — DB-level partial UNIQUE index.              */
/*  5. Immutable ledger row + audit log + customer chat confirmation.    */
/*  6. WhatsApp Cloud API notification to the admin (real outcome).      */
/* Customers can never reach this route: requireAdmin() gates it.        */
/* ------------------------------------------------------------------ */
export async function POST(req: Request, ctx: Ctx) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const { id } = await ctx.params;
    const depositId = Number(id);
    if (!/^\d+$/.test(id) || !Number.isInteger(depositId) || depositId <= 0) {
      return jsonError('Invalid deposit request id', 400);
    }

    const raw = await readJson(req);
    if (!raw) return jsonError('Invalid request body', 400);
    const parsed = depositDecisionSchema.safeParse(raw);
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
    const { action, note, confirmedReceived, confirmedFraud, token } = parsed.data;

    if (action === 'approve' && confirmedReceived !== true) {
      return jsonError(
        'Approval requires your explicit confirmation that the payment was ACTUALLY received in the admin payment account (tick the confirmation box).',
        400
      );
    }

    const outcome = await decideDeposit(admin, {
      depositId,
      action,
      note: note || undefined,
      confirmedReceived,
      confirmedFraud,
      token
    });

    if (outcome.status === 'invalid_token') {
      return jsonError(
        'This review link is invalid, expired or was already used. Decide the deposit from the admin dashboard instead.',
        409
      );
    }
    if (outcome.status === 'missing') return jsonError('Deposit request not found', 404);
    if (outcome.status === 'decided') {
      return jsonError('This deposit request was already decided (single decision per request)', 409);
    }

    await notifyDepositDecision(depositId, outcome);

    return jsonOk({
      message:
        outcome.action === 'approve'
          ? 'Payment confirmed — wallet credited exactly once, customer notified in chat'
          : outcome.fraud
            ? 'Deposit rejected and recorded as confirmed fraud in the audit log'
            : 'Deposit rejected — nothing credited, customer notified in chat',
      requestCode: outcome.requestCode,
      balance: outcome.balance
    });
  } catch (error) {
    console.error('[admin:wallet:deposit] error:', error);
    return jsonError('Failed to process the deposit decision', 500);
  }
}
