import { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { getAdminStatus } from '@/lib/chat';
import { jsonOk, jsonError } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/admin/stats — dashboard aggregates (admin only). */
export async function GET(_req: NextRequest) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const totals = await query<{
      total_users: number;
      banned_users: number;
      total_listings: number;
      buy_listings: number;
      sell_listings: number;
      published_listings: number;
      sold_listings: number;
      total_views: number;
    }>(
      `SELECT
         (SELECT COUNT(*)::int FROM users WHERE role = 'user') AS total_users,
         (SELECT COUNT(*)::int FROM users WHERE role = 'user' AND is_banned) AS banned_users,
         (SELECT COUNT(*)::int FROM listings) AS total_listings,
         (SELECT COUNT(*)::int FROM listings WHERE listing_type = 'buy') AS buy_listings,
         (SELECT COUNT(*)::int FROM listings WHERE listing_type = 'sell') AS sell_listings,
         (SELECT COUNT(*)::int FROM listings WHERE status = 'published') AS published_listings,
         (SELECT COUNT(*)::int FROM listings WHERE status = 'sold') AS sold_listings,
         (SELECT COALESCE(SUM(views), 0)::int FROM listings) AS total_views`
    );

    const chat = await query<{ unread: number; customers: number; total_messages: number }>(
      `SELECT
         (SELECT COUNT(*)::int FROM messages WHERE sender_role = 'customer' AND read_at IS NULL) AS unread,
         (SELECT COUNT(DISTINCT customer_id)::int FROM messages) AS customers,
         (SELECT COUNT(*)::int FROM messages) AS total_messages`
    );

    const payments = await query<{ completed_sum: number; pending_sum: number; count: number }>(
      `SELECT
         COALESCE(SUM(amount) FILTER (WHERE status = 'completed'), 0)::int AS completed_sum,
         COALESCE(SUM(amount) FILTER (WHERE status = 'pending'), 0)::int AS pending_sum,
         COUNT(*)::int AS count
       FROM payments`
    );

    // Payment-screenshot verification queue (from live chat uploads)
    const verifications = await query<{ pending: number; verified: number; rejected: number; total: number }>(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
         COUNT(*) FILTER (WHERE status = 'verified')::int AS verified,
         COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected,
         COUNT(*)::int AS total
       FROM payment_verifications`
    );

    const reports = await query<{ open: number }>(
      "SELECT COUNT(*)::int AS open FROM reports WHERE status = 'open'"
    );

    // listings per day, last 7 days
    const trend = await query<{ day: string; n: number }>(
      `SELECT TO_CHAR(d.day, 'Mon DD') AS day, COUNT(l.id)::int AS n
       FROM generate_series(CURRENT_DATE - INTERVAL '6 days', CURRENT_DATE, INTERVAL '1 day') AS d(day)
       LEFT JOIN listings l ON DATE(l.created_at) = DATE(d.day)
       GROUP BY d.day ORDER BY d.day`
    );

    const status = await getAdminStatus();

    return jsonOk({
      stats: totals.rows[0],
      chat: chat.rows[0],
      payments: payments.rows[0],
      paymentVerifications: verifications.rows[0],
      openReports: reports.rows[0].open,
      trend: trend.rows,
      adminOnline: status.online
    });
  } catch (error) {
    console.error('[admin:stats] error:', error);
    return jsonError('Failed to load stats', 500);
  }
}
