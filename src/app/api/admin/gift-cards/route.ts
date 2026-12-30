import { query } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { giftCardCreateSchema, firstZodError } from '@/lib/validation';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/* GET  /api/admin/gift-cards — admin inventory overview (real stock)  */
/* POST /api/admin/gift-cards — create a catalog card (admin only)     */
/* ------------------------------------------------------------------ */
export async function GET() {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const cards = await query<{
      id: number;
      name: string;
      description: string;
      price: number;
      active: boolean;
      created_at: Date;
      available: number;
      redeemed: number;
      disabled: number;
    }>(
      `SELECT g.id, g.name, g.description, g.price, g.active, g.created_at,
              COUNT(c.id) FILTER (WHERE c.status = 'available')::int AS available,
              COUNT(c.id) FILTER (WHERE c.status = 'redeemed')::int AS redeemed,
              COUNT(c.id) FILTER (WHERE c.status = 'disabled')::int AS disabled
       FROM gift_cards g
       LEFT JOIN gift_card_codes c ON c.card_id = g.id
       GROUP BY g.id ORDER BY g.created_at DESC LIMIT 100`
    );
    return jsonOk({ cards: cards.rows });
  } catch (error) {
    console.error('[admin:gift-cards] error:', error);
    return jsonError('Failed to load gift card inventory', 500);
  }
}

export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const raw = await readJson(req);
    if (!raw) return jsonError('Invalid request body', 400);
    const parsed = giftCardCreateSchema.safeParse(raw);
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
    const { name, description, price } = parsed.data;

    const created = await query<{ id: number }>(
      `INSERT INTO gift_cards (name, description, price, created_by)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [name, description || '', price, admin.id]
    );
    return jsonOk({ id: created.rows[0].id, message: 'Gift card created' }, 201);
  } catch (error) {
    console.error('[admin:gift-cards:create] error:', error);
    return jsonError('Failed to create the gift card', 500);
  }
}
