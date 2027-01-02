import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/**
 * PRIVATE payment-screenshot delivery.
 * - Session required (401 otherwise).
 * - Only the owning customer or an admin may read the bytes (403 otherwise).
 * - Served from PostgreSQL BYTEA with no-store/private caching: there are no
 *   public image URLs and nothing is cacheable by shared proxies or browsers.
 * - Content-Type always comes from the server-side magic-byte sniff performed
 *   at upload; X-Content-Type-Options: nosniff prevents content-type confusion.
 */
export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const user = await getSessionUser();
    if (!user) return new NextResponse('Authentication required', { status: 401 });

    const { id } = await ctx.params;
    const attachmentId = Number(id);
    if (!Number.isInteger(attachmentId) || attachmentId <= 0) {
      return new NextResponse('Invalid attachment id', { status: 400 });
    }

    const { rows } = await query<{ customer_id: number; mime_type: string; byte_size: number; stored_name: string; data: Buffer }>(
      `SELECT ca.customer_id, ca.mime_type, ca.byte_size, ca.stored_name, d.data
       FROM chat_attachments ca
       JOIN chat_attachment_data d ON d.attachment_id = ca.id
       WHERE ca.id = $1
       LIMIT 1`,
      [attachmentId]
    );

    if (rows.length === 0) {
      return new NextResponse('Attachment not found', { status: 404 });
    }

    const row = rows[0];
    const isOwner = row.customer_id === user.id;
    if (!isOwner && user.role !== 'admin') {
      return new NextResponse('Access denied', { status: 403 });
    }

    const body = new Uint8Array(row.data);
    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': row.mime_type,
        'Content-Length': String(body.byteLength),
        'Cache-Control': 'no-store, private, max-age=0, must-revalidate',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': `inline; filename="${row.stored_name}"`,
        'Referrer-Policy': 'no-referrer'
      }
    });
  } catch (error) {
    console.error('[chat-attachments:GET] error:', error);
    return new NextResponse('Failed to load attachment', { status: 500 });
  }
}
