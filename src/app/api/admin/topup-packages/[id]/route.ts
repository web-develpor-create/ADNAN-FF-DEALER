import { query } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { diamondPackageUpdateSchema, firstZodError } from '@/lib/validation';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/* ------------------------------------------------------------------ */
/* PATCH /api/admin/topup-packages/[id] — edit name/diamonds/price,    */
/* enable/disable. Deactivating hides the package from customers;      */
/* pending orders already paid are unaffected.                         */
/* ------------------------------------------------------------------ */
export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const { id } = await ctx.params;
    if (!/^\d+$/.test(id)) return jsonError('Invalid package id', 400);

    const raw = await readJson(req);
    if (!raw) return jsonError('Invalid request body', 400);
    const parsed = diamondPackageUpdateSchema.safeParse(raw);
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
    const { name, diamonds, price, active, sort_order } = parsed.data;

    const updated = await query<{ id: number }>(
      `UPDATE diamond_packages SET
         name = COALESCE($1, name),
         diamonds = COALESCE($2, diamonds),
         price = COALESCE($3, price),
         active = COALESCE($4, active),
         sort_order = COALESCE($5, sort_order)
       WHERE id = $6 RETURNING id`,
      [name ?? null, diamonds ?? null, price ?? null, active ?? null, sort_order ?? null, Number(id)]
    );
    if (updated.rows.length === 0) return jsonError('Diamond package not found', 404);
    return jsonOk({ message: 'Diamond package updated' });
  } catch (error) {
    console.error('[admin:topup-packages:PATCH] error:', error);
    return jsonError('Failed to update the diamond package', 500);
  }
}
