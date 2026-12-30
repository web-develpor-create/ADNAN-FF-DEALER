import { NextResponse } from 'next/server';
import { query } from '@/lib/db';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/gift-cards/[id]/image — serves the gift card artwork stored in
 * PostgreSQL. Product artwork only (never customer data); artwork is
 * replaceable by the admin so responses are not cached immutably.
 * Cards without an image return 404 so the UI can fall back to its gradient.
 */
export async function GET(_req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const cardId = Number(id);
    if (!Number.isInteger(cardId) || cardId <= 0) {
      return new NextResponse('Invalid gift card id', { status: 400 });
    }

    const { rows } = await query<{ mime_type: string; data: Buffer }>(
      'SELECT mime_type, data FROM gift_card_images WHERE card_id = $1 LIMIT 1',
      [cardId]
    );
    if (rows.length === 0) {
      return new NextResponse('Image not found', { status: 404 });
    }

    const body = new Uint8Array(rows[0].data);
    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': rows[0].mime_type,
        'Content-Length': String(body.byteLength),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      }
    });
  } catch (error) {
    console.error('[gift-cards:image:GET] error:', error);
    return new NextResponse('Failed to load image', { status: 500 });
  }
}
