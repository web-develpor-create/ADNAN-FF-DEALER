import { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { jsonOk, jsonError } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/chat/threads — admin inbox.
 * One thread per customer: last message, unread count, customer online state.
 */
export async function GET(_req: NextRequest) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const { rows } = await query(
      `WITH thread_info AS (
         SELECT m.customer_id,
                COUNT(*) FILTER (WHERE m.sender_role = 'customer' AND m.read_at IS NULL)::int AS unread_count,
                COUNT(*) FILTER (WHERE m.sender_role = 'customer' AND m.attachment_id IS NOT NULL AND m.read_at IS NULL)::int AS unread_payments,
                MAX(m.id) AS last_message_id
         FROM messages m
         GROUP BY m.customer_id
       )
       SELECT ti.customer_id, ti.unread_count, ti.unread_payments,
              u.username, u.email, u.is_banned,
              u.last_active_at, u.created_at,
              lm.body AS last_message_body,
              lm.sender_role AS last_sender_role,
              lm.attachment_id IS NOT NULL AS last_has_attachment,
              lm.kind AS last_kind,
              lm.created_at AS last_message_at
       FROM thread_info ti
       JOIN users u ON u.id = ti.customer_id
       JOIN messages lm ON lm.id = ti.last_message_id
       ORDER BY lm.created_at DESC`
    );

    return jsonOk({
      threads: rows.map((r) => ({
        customerId: r.customer_id,
        username: r.username,
        email: r.email,
        isBanned: r.is_banned,
        lastActiveAt: r.last_active_at,
        memberSince: r.created_at,
        unreadCount: r.unread_count,
        unreadPayments: r.unread_payments,
        lastMessage: {
          body: r.last_has_attachment
            ? (r.last_message_body ? `[Screenshot] ${r.last_message_body}` : '[Screenshot]')
            : r.last_kind === 'buy_request'
              ? `[Buy Request] ${r.last_message_body ?? ''}`
              : r.last_kind === 'sell_request'
                ? `[Sell Request] ${r.last_message_body ?? ''}`
                : r.last_kind === 'wallet_topup'
                  ? `[Wallet Top-up] ${r.last_message_body ?? ''}`
                  : r.last_message_body,
          fromAdmin: r.last_sender_role === 'admin',
          hasAttachment: r.last_has_attachment,
          at: r.last_message_at
        }
      }))
    });
  } catch (error) {
    console.error('[chat:threads] error:', error);
    return jsonError('Failed to load inbox', 500);
  }
}
