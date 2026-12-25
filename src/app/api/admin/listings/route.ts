import { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { jsonOk, jsonError } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/listings — every listing (all statuses) for management.
 * Supports ?q= &status= &type= filters.
 */
export async function GET(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const sp = req.nextUrl.searchParams;
    const q = (sp.get('q') ?? '').trim().slice(0, 80);
    const status = sp.get('status');
    const type = sp.get('type');

    const conditions: string[] = ['1=1'];
    const params: unknown[] = [];
    const add = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (q.length > 0) {
      conditions.push(`(l.title ILIKE ${add(`%${q}%`)} OR l.public_id ILIKE ${add(`%${q}%`)})`);
    }
    if (status && ['published', 'sold', 'removed'].includes(status)) {
      conditions.push(`l.status = ${add(status)}`);
    }
    if (type && ['buy', 'sell'].includes(type)) {
      conditions.push(`l.listing_type = ${add(type)}`);
    }

    const { rows } = await query(
      `SELECT l.id, l.public_id, l.listing_type, l.title, l.price, l.account_level,
              l.rank, l.status, l.views, l.created_at,
              u.username AS seller_username,
              (SELECT li.id FROM listing_images li WHERE li.listing_id = l.id
                ORDER BY li.sort_order ASC, li.id ASC LIMIT 1) AS cover_image_id,
              (SELECT COUNT(*)::int FROM listing_images li WHERE li.listing_id = l.id) AS image_count
       FROM listings l JOIN users u ON u.id = l.user_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY l.created_at DESC
       LIMIT 300`,
      params
    );

    return jsonOk({ listings: rows });
  } catch (error) {
    console.error('[admin:listings] error:', error);
    return jsonError('Failed to load listings', 500);
  }
}
