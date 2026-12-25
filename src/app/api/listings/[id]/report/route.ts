import { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { reportCreateSchema, firstZodError } from '@/lib/validation';
import { rateLimit } from '@/lib/ratelimit';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to report a listing', 401);

    const limit = await rateLimit(`report:${user.id}`, 5, 3600);
    if (!limit.ok) {
      return jsonError('You have submitted too many reports. Please try again later.', 429);
    }

    const { id } = await ctx.params;
    const isNumeric = /^\d+$/.test(id);
    const listing = await query<{ id: number }>(
      `SELECT id FROM listings WHERE ${isNumeric ? 'id = $1' : 'public_id = $1'} LIMIT 1`,
      [isNumeric ? Number(id) : id]
    );
    if (listing.rows.length === 0) return jsonError('Listing not found', 404);

    const body = await readJson(req);
    if (!body) return jsonError('Invalid request body');

    const parsed = reportCreateSchema.safeParse(body);
    if (!parsed.success) return jsonError(firstZodError(parsed.error));

    await query(
      `INSERT INTO reports (listing_id, reporter_id, reason, details)
       VALUES ($1, $2, $3, $4)`,
      [listing.rows[0].id, user.id, parsed.data.reason, parsed.data.details || null]
    );

    return jsonOk({ message: 'Report submitted. Our admin will review it.' });
  } catch (error) {
    console.error('[report:POST] error:', error);
    return jsonError('Failed to submit report', 500);
  }
}
