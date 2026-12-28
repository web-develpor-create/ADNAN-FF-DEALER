import { NextRequest } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { jsonOk } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return jsonOk({ user: null, unreadCount: 0 });
  }

  // Customers: unread admin replies in their own thread.
  // Admins: unread customer messages across ALL threads (inbox badge),
  // plus how many of those unread messages carry a payment screenshot.
  const unreadSql =
    user.role === 'admin'
      ? `SELECT
           COUNT(*)::int AS n,
           COUNT(*) FILTER (WHERE attachment_id IS NOT NULL)::int AS payments
         FROM messages
         WHERE sender_role = 'customer' AND read_at IS NULL`
      : `SELECT COUNT(*)::int AS n, 0::int AS payments FROM messages
         WHERE customer_id = $1 AND sender_role = 'admin' AND read_at IS NULL`;

  const { rows } = await query<{ n: number; payments: number }>(unreadSql, user.role === 'admin' ? [] : [user.id]);

  return jsonOk({
    user: { id: user.id, username: user.username, email: user.email, role: user.role },
    unreadCount: rows[0]?.n ?? 0,
    unreadPayments: rows[0]?.payments ?? 0
  });
}
