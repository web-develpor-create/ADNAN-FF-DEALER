import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { getSessionUser, requireAdmin } from '@/lib/auth';
import { listingUpdateSchema, firstZodError } from '@/lib/validation';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

interface ListingRow {
  id: number;
  public_id: string;
  user_id: number;
  listing_type: string;
  title: string;
  price: number;
  account_level: number;
  rank: string;
  description: string;
  status: string;
  views: number;
  created_at: Date;
  updated_at: Date;
  seller_username: string;
  seller_created: Date;
}

async function findListing(idOrPublicId: string): Promise<ListingRow | null> {
  const isNumeric = /^\d+$/.test(idOrPublicId);
  const { rows } = await query<ListingRow>(
    `SELECT l.*, u.username AS seller_username, u.created_at AS seller_created
     FROM listings l JOIN users u ON u.id = l.user_id
     WHERE ${isNumeric ? 'l.id = $1' : 'l.public_id = $1'}
     LIMIT 1`,
    [isNumeric ? Number(idOrPublicId) : idOrPublicId]
  );
  return rows[0] ?? null;
}

/* ------------------------------------------------------------------ */
/* GET — full listing detail with image ids (public)                   */
/* ------------------------------------------------------------------ */
export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const listing = await findListing(id);
    if (!listing || listing.status === 'removed') {
      return jsonError('Listing not found', 404);
    }

    // Count the view (detail pages only)
    await query('UPDATE listings SET views = views + 1 WHERE id = $1', [listing.id]);

    const images = await query<{ id: number }>(
      'SELECT id FROM listing_images WHERE listing_id = $1 ORDER BY sort_order ASC, id ASC',
      [listing.id]
    );

    return jsonOk({
      listing: {
        id: listing.id,
        public_id: listing.public_id,
        listing_type: listing.listing_type,
        title: listing.title,
        price: listing.price,
        account_level: listing.account_level,
        rank: listing.rank,
        description: listing.description,
        status: listing.status,
        views: listing.views + 1,
        created_at: listing.created_at,
        seller_username: listing.seller_username,
        seller_since: listing.seller_created,
        image_ids: images.rows.map((r) => r.id)
      }
    });
  } catch (error) {
    console.error('[listing:GET] error:', error);
    return jsonError('Failed to load listing', 500);
  }
}

/* ------------------------------------------------------------------ */
/* PATCH — edit listing (admin only)                                   */
/* ------------------------------------------------------------------ */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const { id } = await ctx.params;
    const listing = await findListing(id);
    if (!listing) return jsonError('Listing not found', 404);

    const body = await readJson(req);
    if (!body) return jsonError('Invalid request body');

    const parsed = listingUpdateSchema.safeParse(body);
    if (!parsed.success) return jsonError(firstZodError(parsed.error));
    const data = parsed.data;

    await query(
      `UPDATE listings SET
         title = COALESCE($1, title),
         price = COALESCE($2, price),
         account_level = COALESCE($3, account_level),
         rank = COALESCE($4, rank),
         description = COALESCE($5, description),
         listing_type = COALESCE($6, listing_type),
         status = COALESCE($7, status),
         updated_at = NOW()
       WHERE id = $8`,
      [
        data.title ?? null,
        data.price ?? null,
        data.account_level ?? null,
        data.rank ?? null,
        data.description ?? null,
        data.listing_type ?? null,
        data.status ?? null,
        listing.id
      ]
    );

    return jsonOk({ message: 'Listing updated' });
  } catch (error) {
    console.error('[listing:PATCH] error:', error);
    return jsonError('Failed to update listing', 500);
  }
}

/* ------------------------------------------------------------------ */
/* DELETE — admin or listing owner                                     */
/* ------------------------------------------------------------------ */
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('Authentication required', 401);

    const { id } = await ctx.params;
    const listing = await findListing(id);
    if (!listing) return jsonError('Listing not found', 404);

    const isOwner = listing.user_id === user.id;
    const isAdmin = user.role === 'admin';
    if (!isOwner && !isAdmin) {
      return jsonError('You are not allowed to delete this listing', 403);
    }

    await query('DELETE FROM listings WHERE id = $1', [listing.id]);
    return jsonOk({ message: 'Listing deleted' });
  } catch (error) {
    console.error('[listing:DELETE] error:', error);
    return jsonError('Failed to delete listing', 500);
  }
}
