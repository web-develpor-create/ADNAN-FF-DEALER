import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { jsonOk, jsonError } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ listingId: string }> };

/* ------------------------------------------------------------------ */
/* POST   /api/wishlist/[listingId] — save a listing (idempotent)      */
/* DELETE /api/wishlist/[listingId] — remove a saved listing           */
/* Server-validated, user-specific: rows are always scoped to the      */
/* session user via ON CONFLICT (user_id, listing_id).                 */
/* ------------------------------------------------------------------ */
export async function POST(_req: Request, ctx: Ctx) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to save listings', 401);

    const { listingId } = await ctx.params;
    if (!/^\d+$/.test(listingId)) return jsonError('Invalid listing id', 400);

    const listings = await query<{ id: number }>(
      "SELECT id FROM listings WHERE id = $1 AND status != 'removed' LIMIT 1",
      [Number(listingId)]
    );
    if (listings.rows.length === 0) return jsonError('Listing not found', 404);

    const inserted = await query(
      `INSERT INTO wishlist (user_id, listing_id) VALUES ($1, $2)
       ON CONFLICT (user_id, listing_id) DO NOTHING`,
      [user.id, Number(listingId)]
    );
    const duplicate = (inserted.rowCount ?? 0) === 0;

    return jsonOk({
      message: duplicate ? 'Already in your wishlist' : 'Saved to your wishlist',
      duplicate
    });
  } catch (error) {
    console.error('[wishlist:add] error:', error);
    return jsonError('Failed to save the listing', 500);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to update your wishlist', 401);

    const { listingId } = await ctx.params;
    if (!/^\d+$/.test(listingId)) return jsonError('Invalid listing id', 400);

    const removed = await query(
      'DELETE FROM wishlist WHERE user_id = $1 AND listing_id = $2',
      [user.id, Number(listingId)]
    );
    const existed = (removed.rowCount ?? 0) > 0;
    return jsonOk({
      message: existed ? 'Removed from your wishlist' : 'Not in your wishlist',
      existed
    });
  } catch (error) {
    console.error('[wishlist:remove] error:', error);
    return jsonError('Failed to remove the listing', 500);
  }
}
