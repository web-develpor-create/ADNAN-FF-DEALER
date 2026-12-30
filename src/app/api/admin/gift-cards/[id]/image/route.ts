import crypto from 'node:crypto';
import { query } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { detectImageMimeType, validateUploadedImage, MAX_IMAGE_BYTES } from '@/lib/images';
import { jsonOk, jsonError } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/* ------------------------------------------------------------------ */
/* POST /api/admin/gift-cards/[id]/image — upload or REPLACE the card  */
/* image (multipart/form-data, field name "image").                    */
/*  - admin-only, gift card must exist                                 */
/*  - type verified by MAGIC BYTES (jpeg/png/webp), 4 MB hard limit    */
/*  - stored INSIDE PostgreSQL (BYTEA); the UNIQUE(card_id) upsert     */
/*    means a card always has at most ONE image — uploading replaces   */
/*    the previous artwork atomically.                                 */
/* DELETE removes the image.                                           */
/* ------------------------------------------------------------------ */
export async function POST(req: Request, ctx: Ctx) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const { id } = await ctx.params;
    if (!/^\d+$/.test(id)) return jsonError('Invalid gift card id', 400);
    const cardId = Number(id);

    const card = await query<{ id: number }>(
      'SELECT id FROM gift_cards WHERE id = $1 LIMIT 1',
      [cardId]
    );
    if (card.rows.length === 0) return jsonError('Gift card not found', 404);

    const form = await req.formData().catch(() => null);
    if (!form) return jsonError('Invalid upload — expected multipart form data', 400);
    const file = form.get('image');
    if (!(file instanceof File)) return jsonError('Attach the image in the "image" field', 400);
    if (file.size > MAX_IMAGE_BYTES) return jsonError('Image exceeds the 4 MB size limit', 400);

    const buffer = Buffer.from(await file.arrayBuffer());
    const validation = validateUploadedImage(buffer);
    if (!validation.ok || !validation.mime) {
      return jsonError(validation.error ?? 'Unsupported image file', 400);
    }
    const mime = detectImageMimeType(buffer);
    if (!mime) return jsonError('Unsupported image file', 400);

    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const storedName = `giftcard-${cardId}-${crypto.randomBytes(12).toString('hex')}`;

    // UNIQUE(card_id) upsert: replace any previous artwork.
    const saved = await query<{ id: number }>(
      `INSERT INTO gift_card_images
         (card_id, mime_type, byte_size, original_name, stored_name, sha256, data)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (card_id) DO UPDATE SET
         mime_type = EXCLUDED.mime_type,
         byte_size = EXCLUDED.byte_size,
         original_name = EXCLUDED.original_name,
         stored_name = EXCLUDED.stored_name,
         sha256 = EXCLUDED.sha256,
         data = EXCLUDED.data,
         created_at = NOW()
       RETURNING id`,
      [
        cardId,
        mime,
        buffer.byteLength,
        (file.name || '').slice(0, 120) || null,
        storedName,
        sha256,
        buffer
      ]
    );

    return jsonOk({
      message: 'Gift card image saved',
      imageId: saved.rows[0].id,
      byteSize: buffer.byteLength,
      mime
    });
  } catch (error) {
    console.error('[admin:gift-cards:image:POST] error:', error);
    return jsonError('Failed to save the gift card image', 500);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const { id } = await ctx.params;
    if (!/^\d+$/.test(id)) return jsonError('Invalid gift card id', 400);

    const removed = await query(
      'DELETE FROM gift_card_images WHERE card_id = $1',
      [Number(id)]
    );
    if ((removed.rowCount ?? 0) === 0) return jsonError('No image to remove', 404);
    return jsonOk({ message: 'Gift card image removed' });
  } catch (error) {
    console.error('[admin:gift-cards:image:DELETE] error:', error);
    return jsonError('Failed to remove the gift card image', 500);
  }
}
