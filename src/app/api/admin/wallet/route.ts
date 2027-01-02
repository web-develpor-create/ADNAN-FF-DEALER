import { query } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { isAiVerificationConfigured } from '@/lib/ai-verification';
import { isWhatsAppConfigured } from '@/lib/whatsapp';
import { jsonOk, jsonError } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/* GET /api/admin/wallet                                                */
/* ADMIN-ONLY payment operations overview:                              */
/*  - pending deposit requests (with AI report summary + evidence flag) */
/*  - decided deposits (approved/rejected history)                      */
/*  - pending + decided withdrawals                                     */
/*  - fraud flags (high-risk AI reports + confirmed fraud decisions)    */
/*  - audit log, customer balances, full ledger                         */
/* Read-only inspection data; decisions happen on the POST routes.       */
/* ------------------------------------------------------------------ */
export async function GET() {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    // ---- deposit requests (pending first, then recently decided) ----
    const deposits = await query<{
      id: number;
      user_id: number;
      username: string;
      email: string;
      request_code: string | null;
      amount: number;
      method: string;
      sender_name: string | null;
      sender_ref: string;
      status: string;
      note: string | null;
      created_at: Date;
      decided_at: Date | null;
      ai_status: string | null;
      ai_risk_level: string | null;
      ai_confidence: number | null;
      ai_report: Record<string, unknown> | null;
      whatsapp_status: string | null;
      has_screenshot: boolean;
    }>(
      `SELECT t.id, t.user_id, u.username, u.email, t.request_code, t.amount, t.method,
              t.sender_name, t.sender_ref, t.status, t.note, t.created_at, t.decided_at,
              t.ai_status, t.ai_risk_level, t.ai_confidence, t.ai_report, t.whatsapp_status,
              (t.screenshot_id IS NOT NULL) AS has_screenshot
       FROM wallet_topups t JOIN users u ON u.id = t.user_id
       ORDER BY (t.status = 'pending') DESC, t.created_at DESC, t.id DESC
       LIMIT 100`
    );

    // ---- withdrawals ----
    const withdrawals = await query<{
      id: number;
      user_id: number;
      username: string;
      email: string;
      request_code: string;
      amount: number;
      method: string;
      account_number: string;
      account_holder_name: string;
      instructions: string | null;
      status: string;
      admin_note: string | null;
      payment_reference: string | null;
      decided_at: Date | null;
      paid_at: Date | null;
      created_at: Date;
    }>(
      `SELECT w.id, w.user_id, u.username, u.email, w.request_code, w.amount, w.method,
              w.account_number, w.account_holder_name, w.instructions, w.status,
              w.admin_note, w.payment_reference, w.decided_at, w.paid_at, w.created_at
       FROM wallet_withdrawals w JOIN users u ON u.id = w.user_id
       ORDER BY (w.status IN ('pending','approved')) DESC, w.created_at DESC, w.id DESC
       LIMIT 100`
    );

    // ---- balances + full ledger (existing views) ----
    const balances = await query<{ user_id: number; username: string; email: string; total: number; held: number }>(
      `SELECT u.id AS user_id, u.username, u.email,
              COALESCE(SUM(w.amount), 0)::int AS total,
              COALESCE((SELECT SUM(h.amount)::int FROM wallet_withdrawals h
                        WHERE h.user_id = u.id AND h.status IN ('pending','approved')), 0) AS held
       FROM users u
       LEFT JOIN wallet_transactions w ON w.user_id = u.id
       WHERE u.role = 'user'
       GROUP BY u.id, u.username, u.email
       HAVING COALESCE(SUM(w.amount), 0) <> 0 OR EXISTS (SELECT 1 FROM wallet_transactions w2 WHERE w2.user_id = u.id)
       ORDER BY total DESC LIMIT 200`
    );

    const txs = await query<{
      id: number;
      amount: number;
      kind: string;
      note: string | null;
      created_at: Date;
      username: string;
      actor: string | null;
    }>(
      `SELECT w.id, w.amount, w.kind, w.note, w.created_at, u.username,
              a.username AS actor
       FROM wallet_transactions w
       JOIN users u ON u.id = w.user_id
       LEFT JOIN users a ON a.id = w.created_by
       ORDER BY w.created_at DESC, w.id DESC LIMIT 100`
    );

    // ---- fraud flags: high-risk AI reports + confirmed fraud decisions ----
    const fraudFlags = await query<{
      id: number;
      entity_id: number;
      request_code: string | null;
      username: string;
      source: string;
      amount: number;
      method: string | null;
      detail: string | null;
      created_at: Date;
    }>(
      `(SELECT t.id, t.id AS entity_id, t.request_code, u.username, 'ai_high_risk' AS source,
              t.amount, t.method, t.ai_risk_level AS detail, COALESCE(t.ai_analyzed_at, t.created_at) AS created_at
       FROM wallet_topups t JOIN users u ON u.id = t.user_id
       WHERE t.ai_risk_level = 'high'
       ORDER BY COALESCE(t.ai_analyzed_at, t.created_at) DESC LIMIT 50)
       UNION ALL
       (SELECT a.id, a.entity_id, NULL, u.username, a.action AS source,
              NULL, NULL, a.detail::text, a.created_at
       FROM wallet_audit_log a LEFT JOIN users u ON u.id = a.actor_id
       WHERE a.action = 'fraud_confirmed'
       ORDER BY a.created_at DESC LIMIT 50)
       LIMIT 80`
    );

    // ---- audit log ----
    const audit = await query<{
      id: number;
      action: string;
      entity_type: string;
      entity_id: number;
      detail: Record<string, unknown> | null;
      created_at: Date;
      actor: string | null;
    }>(
      `SELECT a.id, a.action, a.entity_type, a.entity_id, a.detail, a.created_at, u.username AS actor
       FROM wallet_audit_log a LEFT JOIN users u ON u.id = a.actor_id
       ORDER BY a.created_at DESC, a.id DESC LIMIT 80`
    );

    const counts = await query<{
      pending_deposits: number;
      pending_withdrawals: number;
      approved_withdrawals: number;
      high_risk: number;
      fraud_confirmed: number;
    }>(
      `SELECT
         (SELECT COUNT(*)::int FROM wallet_topups WHERE status = 'pending') AS pending_deposits,
         (SELECT COUNT(*)::int FROM wallet_withdrawals WHERE status = 'pending') AS pending_withdrawals,
         (SELECT COUNT(*)::int FROM wallet_withdrawals WHERE status = 'approved') AS approved_withdrawals,
         (SELECT COUNT(*)::int FROM wallet_topups WHERE ai_risk_level = 'high' AND status = 'pending') AS high_risk,
         (SELECT COUNT(*)::int FROM wallet_audit_log WHERE action = 'fraud_confirmed') AS fraud_confirmed`
    );

    const outbox = await query<{ status: string; n: number }>(
      'SELECT status, COUNT(*)::int AS n FROM whatsapp_outbox GROUP BY status'
    );

    return jsonOk({
      deposits: deposits.rows.map((d) => ({
        id: d.id,
        userId: d.user_id,
        username: d.username,
        email: d.email,
        requestCode: d.request_code,
        amount: d.amount,
        method: d.method,
        senderName: d.sender_name,
        trxRef: d.sender_ref,
        status: d.status,
        note: d.note,
        createdAt: d.created_at,
        decidedAt: d.decided_at,
        aiStatus: d.ai_status,
        aiRiskLevel: d.ai_risk_level,
        aiConfidence: d.ai_confidence,
        aiReport: d.ai_report,
        whatsappStatus: d.whatsapp_status,
        hasScreenshot: d.has_screenshot
      })),
      withdrawals: withdrawals.rows.map((w) => ({
        id: w.id,
        userId: w.user_id,
        username: w.username,
        email: w.email,
        requestCode: w.request_code,
        amount: w.amount,
        method: w.method,
        accountNumber: w.account_number,
        accountHolderName: w.account_holder_name,
        instructions: w.instructions,
        status: w.status,
        adminNote: w.admin_note,
        paymentReference: w.payment_reference,
        decidedAt: w.decided_at,
        paidAt: w.paid_at,
        createdAt: w.created_at
      })),
      balances: balances.rows,
      transactions: txs.rows.map((t) => ({
        id: t.id,
        amount: t.amount,
        kind: t.kind,
        note: t.note,
        createdAt: t.created_at,
        username: t.username,
        actor: t.actor
      })),
      fraudFlags: fraudFlags.rows,
      audit: audit.rows.map((a) => ({
        id: a.id,
        action: a.action,
        entityType: a.entity_type,
        entityId: a.entity_id,
        detail: a.detail,
        createdAt: a.created_at,
        actor: a.actor
      })),
      counts: counts.rows[0],
      whatsappOutbox: outbox.rows,
      integrations: {
        whatsapp: isWhatsAppConfigured(),
        aiVerification: isAiVerificationConfigured()
      }
    });
  } catch (error) {
    console.error('[admin:wallet] error:', error);
    return jsonError('Failed to load wallet overview', 500);
  }
}
