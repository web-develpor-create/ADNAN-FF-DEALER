import { NextRequest } from 'next/server';
import { query, withTransaction } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/chat/attachments/[id]/verify — admin payment decision.
 * Body: { status: 'verified' | 'rejected', reason?: string }
 *  - rejection requires a non-empty reason (1-500 chars)
 *  - only a pending screenshot can be decided; decided ones return 409
 *    (prevents duplicate/contradictory verification)
 *  - every decision is appended to the append-only payment_audit_log
 * An upload never marks a payment successful — this endpoint is the only
 * path that can, and it requires an authenticated admin.
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const { id } = await ctx.params;
    const attachmentId = Number(id);
    if (!Number.isInteger(attachmentId) || attachmentId <= 0) {
      return jsonError('Invalid attachment id', 400);
    }

    const body = await readJson(req);
    if (!body) return jsonError('Invalid request body');

    const status = body.status;
    if (status !== 'verified' && status !== 'rejected') {
      return jsonError("status must be 'verified' or 'rejected'");
    }

    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
    if (status === 'rejected' && reason.length === 0) {
      return jsonError('A rejection reason is required');
    }

    const exists = await query<{ id: number }>(
      'SELECT id FROM chat_attachments WHERE id = $1 LIMIT 1',
      [attachmentId]
    );
    if (exists.rows.length === 0) return jsonError('Attachment not found', 404);

    let decidedAt: Date | null = null;

    await withTransaction(async (tx) => {
      // Lock the verification row so two admins deciding concurrently
      // cannot both transition the same screenshot.
      const current = await tx.query<{ status: string; decided_at: Date | null }>(
        `SELECT status, decided_at FROM payment_verifications
         WHERE attachment_id = $1 FOR UPDATE`,
        [attachmentId]
      );

      if (current.rows.length === 0) {
        throw Object.assign(new Error('Verification record missing'), { clientStatus: 404 });
      }

      if (current.rows[0].status !== 'pending') {
        throw Object.assign(
          new Error(`This payment was already ${current.rows[0].status} — duplicate verification is not allowed`),
          { clientStatus: 409 }
        );
      }

      const updated = await tx.query<{ status: string; decided_at: Date }>(
        `UPDATE payment_verifications
         SET status = $1, decided_by = $2, reason = $3, decided_at = NOW()
         WHERE attachment_id = $4
         RETURNING status, decided_at`,
        [status, admin.id, status === 'rejected' ? reason : null, attachmentId]
      );
      decidedAt = updated.rows[0].decided_at;

      await tx.query(
        `INSERT INTO payment_audit_log (attachment_id, action, from_status, to_status, actor_id, detail)
         VALUES ($1, $2, 'pending', $3, $4, $5)`,
        [attachmentId, status, status, admin.id, status === 'rejected' ? reason : null]
      );
    });

    return jsonOk({
      message: status === 'verified' ? 'Payment verified' : 'Payment rejected',
      attachmentId,
      paymentStatus: status,
      reason: status === 'rejected' ? reason : null,
      decidedAt
    });
  } catch (error) {
    const status = (error as { clientStatus?: number }).clientStatus;
    if (status === 404 || status === 409) {
      return jsonError((error as Error).message, status);
    }
    console.error('[chat-attachments:verify] error:', error);
    return jsonError('Failed to record verification', 500);
  }
}
