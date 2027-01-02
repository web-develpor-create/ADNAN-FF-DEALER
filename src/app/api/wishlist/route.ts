import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { jsonOk, jsonError } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/* GET /api/wishlist — the signed-in user's saved listings (user-specific). */
/* ------------------------------------------------------------------ */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to view your wishlist', 401);

    const rows = await query<{ listing_id: number; public_id: string; title: string }>(
      `SELECT l.id AS listing_id, l.public_id, l.title
       FROM wishlist w
       JOIN listings l ON l.id = w.listing_id
       WHERE w.user_id = $1 AND l.status != 'removed'
       ORDER BY w.created_at DESC LIMIT 200`,
      [user.id]
    );
    return jsonOk({ items: rows.rows });
  } catch (error) {
    console.error('[wishlist] error:', error);
    return jsonError('Failed to load the wishlist', 500);
  }
}
