import { query } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { giftCardCodesSchema, giftCardCodeManageSchema, firstZodError } from '@/lib/validation';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/** Normalize a code: trim, collapse inner whitespace, uppercase. */
function normalizeCode(raw: string): string {
  return raw.trim().replace(/\s+/g, '').toUpperCase();
}

/* ------------------------------------------------------------------ */
/* POST /api/admin/gift-cards/[id]/codes  { codes: "A-1\nA-2\n...",     */
/*                                        expires_at?: "2026-03-01T00:00" }
/* ADMIN-ONLY inventory loading. Codes are normalized, de-duplicated   */
/* (within the batch and against existing UNIQUE rows) and stored as   */
/* available. An optional batch-wide expiry can be set; expired codes  */
/* are never redeemable and never counted as stock. Real stock only —  */
/* nothing is faked or auto-redeemed.                                  */
/* PATCH /api/admin/gift-cards/[id]/codes { codeId, action }           */
/* Admin code management: disable (takes an available code off sale)   */
/* or re-enable it. Redeemed codes are immutable records.              */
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

    const raw = await readJson(req);
    if (!raw) return jsonError('Invalid request body', 400);
    const parsed = giftCardCodesSchema.safeParse(raw);
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);

    const normalized: string[] = [];
    const seen = new Set<string>();
    let batchDuplicates = 0;
    for (const line of parsed.data.codes.split(/\r?\n/)) {
      const code = normalizeCode(line);
      if (!code) continue;
      if (code.length < 3 || code.length > 120) {
        return jsonError(`Code "${code.slice(0, 24)}" must be 3-120 characters`, 400);
      }
      if (seen.has(code)) {
        batchDuplicates++;
      } else {
        seen.add(code);
        normalized.push(code);
      }
    }
    if (normalized.length === 0) return jsonError('No valid codes found', 400);
    if (normalized.length > 1000) return jsonError('Add at most 1000 codes per batch', 400);

    const expiresAt = parsed.data.expires_at
      ? new Date(parsed.data.expires_at)
      : null;

    // Insert one-by-one so pre-existing duplicates are counted, not fatal.
    let inserted = 0;
    let duplicates = batchDuplicates;
    for (const code of normalized) {
      const res = await query(
        `INSERT INTO gift_card_codes (card_id, code, expires_at) VALUES ($1, $2, $3)
         ON CONFLICT (code) DO NOTHING`,
        [cardId, code, expiresAt]
      );
      if ((res.rowCount ?? 0) > 0) inserted++;
      else duplicates++;
    }

    return jsonOk({
      message: `Added ${inserted} new code${inserted === 1 ? '' : 's'}${duplicates ? `, skipped ${duplicates} duplicate${duplicates === 1 ? '' : 's'}` : ''}${expiresAt ? ` (expires ${expiresAt.toISOString()})` : ''}`,
      inserted,
      duplicates
    });
  } catch (error) {
    console.error('[admin:gift-cards:codes] error:', error);
    return jsonError('Failed to add codes', 500);
  }
}

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const { id } = await ctx.params;
    if (!/^\d+$/.test(id)) return jsonError('Invalid gift card id', 400);

    const raw = await readJson(req);
    if (!raw) return jsonError('Invalid request body', 400);
    const parsed = giftCardCodeManageSchema.safeParse(raw);
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
    const { codeId, action } = parsed.data;

    // The code must belong to this card. Redeemed codes are immutable.
    const nextStatus = action === 'disable' ? 'disabled' : 'available';
    const updated = await query<{ id: number }>(
      `UPDATE gift_card_codes
       SET status = $1
       WHERE id = $2 AND card_id = $3 AND status <> 'redeemed'
       RETURNING id`,
      [nextStatus, codeId, Number(id)]
    );
    if (updated.rows.length === 0) {
      const code = await query<{ status: string }>(
        'SELECT status FROM gift_card_codes WHERE id = $1 AND card_id = $2 LIMIT 1',
        [codeId, Number(id)]
      );
      if (code.rows.length === 0) return jsonError('Code not found on this card', 404);
      return jsonError('Redeemed codes cannot be changed — they are permanent records', 400);
    }
    return jsonOk({ message: action === 'disable' ? 'Code disabled' : 'Code re-enabled', status: nextStatus });
  } catch (error) {
    console.error('[admin:gift-cards:codes:PATCH] error:', error);
    return jsonError('Failed to update the code', 500);
  }
}
