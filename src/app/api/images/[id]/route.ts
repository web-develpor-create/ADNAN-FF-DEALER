import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

/**
 * Serves screenshot images stored in PostgreSQL.
 * Public read access (published marketplace content); write access only
 * through the validated submission endpoint. Immutable caching.
 */
export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const imageId = Number(id);
    if (!Number.isInteger(imageId) || imageId <= 0) {
      return new NextResponse('Invalid image id', { status: 400 });
    }

    const { rows } = await query<{ mime_type: string; data: Buffer; status: string }>(
      `SELECT li.mime_type, li.data, l.status
       FROM listing_images li JOIN listings l ON l.id = li.listing_id
       WHERE li.id = $1 LIMIT 1`,
      [imageId]
    );

    if (rows.length === 0 || rows[0].status === 'removed') {
      return new NextResponse('Image not found', { status: 404 });
    }

    const row = rows[0];
    const body = new Uint8Array(row.data);

    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': row.mime_type,
        'Content-Length': String(body.byteLength),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff'
      }
    });
  } catch (error) {
    console.error('[images:GET] error:', error);
    return new NextResponse('Failed to load image', { status: 500 });
  }
}
