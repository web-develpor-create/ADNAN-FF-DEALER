import { query } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { giftCardUpdateSchema, firstZodError } from '@/lib/validation';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/* ------------------------------------------------------------------ */
/* PATCH /api/admin/gift-cards/[id] — activate/deactivate or edit      */
/* Deactivating a card hides it from the customer catalog without      */
/* touching its codes.                                                 */
/* ------------------------------------------------------------------ */
export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const { id } = await ctx.params;
    if (!/^\d+$/.test(id)) return jsonError('Invalid gift card id', 400);

    const raw = await readJson(req);
    if (!raw) return jsonError('Invalid request body', 400);
    const parsed = giftCardUpdateSchema.safeParse(raw);
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
    const { active, name, description, price, reward_value } = parsed.data;

    const updated = await query<{ id: number }>(
      `UPDATE gift_cards SET
         active = COALESCE($1, active),
         name = COALESCE($2, name),
         description = COALESCE($3, description),
         price = COALESCE($4, price),
         reward_value = COALESCE($5, reward_value)
       WHERE id = $6 RETURNING id`,
      [active ?? null, name ?? null, description ?? null, price ?? null, reward_value ?? null, Number(id)]
    );
    if (updated.rows.length === 0) return jsonError('Gift card not found', 404);
    return jsonOk({ message: 'Gift card updated' });
  } catch (error) {
    console.error('[admin:gift-cards:update] error:', error);
    return jsonError('Failed to update the gift card', 500);
  }
}
