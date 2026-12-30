import { query } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { giftCardCodesSchema, firstZodError } from '@/lib/validation';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/** Normalize a code: trim, collapse inner whitespace, uppercase. */
function normalizeCode(raw: string): string {
  return raw.trim().replace(/\s+/g, '').toUpperCase();
}

/* ------------------------------------------------------------------ */
/* POST /api/admin/gift-cards/[id]/codes  { codes: "A-1\nA-2\n..." }   */
/* ADMIN-ONLY inventory loading. Codes are normalized, de-duplicated   */
/* (within the batch and against existing UNIQUE rows) and stored as   */
/* available. Real stock only — nothing is faked or auto-redeemed.     */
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

    // Insert one-by-one so pre-existing duplicates are counted, not fatal.
    let inserted = 0;
    let duplicates = batchDuplicates;
    for (const code of normalized) {
      const res = await query(
        `INSERT INTO gift_card_codes (card_id, code) VALUES ($1, $2)
         ON CONFLICT (code) DO NOTHING`,
        [cardId, code]
      );
      if ((res.rowCount ?? 0) > 0) inserted++;
      else duplicates++;
    }

    return jsonOk({
      message: `Added ${inserted} new code${inserted === 1 ? '' : 's'}${duplicates ? `, skipped ${duplicates} duplicate${duplicates === 1 ? '' : 's'}` : ''}`,
      inserted,
      duplicates
    });
  } catch (error) {
    console.error('[admin:gift-cards:codes] error:', error);
    return jsonError('Failed to add codes', 500);
  }
}
