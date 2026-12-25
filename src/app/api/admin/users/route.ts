import { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { requireAdmin, destroyAllSessionsForUser } from '@/lib/auth';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* GET /api/admin/users?q= — user list with activity (admin only) */
export async function GET(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const q = (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 60);
    const params: unknown[] = [];
    let where = "u.role = 'user'";
    if (q.length > 0) {
      params.push(`%${q}%`);
      where += ` AND (u.username ILIKE $1 OR u.email ILIKE $1)`;
    }

    const { rows } = await query(
      `SELECT u.id, u.username, u.email, u.contact, u.is_banned, u.created_at,
              u.last_active_at,
              (SELECT COUNT(*)::int FROM listings l WHERE l.user_id = u.id) AS listing_count
       FROM users u
       WHERE ${where}
       ORDER BY u.created_at DESC
       LIMIT 200`,
      params
    );

    return jsonOk({ users: rows });
  } catch (error) {
    console.error('[admin:users:GET] error:', error);
    return jsonError('Failed to load users', 500);
  }
}

/* PATCH /api/admin/users — ban / unban (admin only) */
export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const body = await readJson(req);
    if (!body) return jsonError('Invalid request body');

    const userId = Number(body.userId);
    const action = body.action;
    if (!Number.isInteger(userId) || userId <= 0) return jsonError('Invalid userId');
    if (action !== 'ban' && action !== 'unban') return jsonError('Invalid action');

    const target = await query<{ id: number; role: string }>(
      'SELECT id, role FROM users WHERE id = $1',
      [userId]
    );
    if (target.rows.length === 0) return jsonError('User not found', 404);
    if (target.rows[0].role === 'admin') {
      return jsonError('Admin accounts cannot be banned from here', 400);
    }

    const banned = action === 'ban';
    await query('UPDATE users SET is_banned = $1 WHERE id = $2', [banned, userId]);

    // Banning immediately revokes all sessions of that user
    if (banned) {
      await destroyAllSessionsForUser(userId);
    }

    return jsonOk({ message: banned ? 'User banned' : 'User unbanned' });
  } catch (error) {
    console.error('[admin:users:PATCH] error:', error);
    return jsonError('Failed to update user', 500);
  }
}
