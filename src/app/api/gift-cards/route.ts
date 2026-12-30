import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { jsonOk, jsonError } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/* GET /api/gift-cards                                                 */
/* Catalog of ACTIVE gift cards with their REAL availability derived   */
/* from unredeemed codes. An empty inventory shows an empty catalog —  */
/* stock counts are never invented.                                    */
/* ------------------------------------------------------------------ */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to view gift cards', 401);

    const cards = await query<{
      id: number;
      name: string;
      description: string;
      price: number;
      reward_value: number;
      has_image: boolean;
      available: number;
    }>(
      `SELECT g.id, g.name, g.description, g.price, g.reward_value,
              EXISTS (SELECT 1 FROM gift_card_images gi WHERE gi.card_id = g.id) AS has_image,
              COUNT(c.id) FILTER (
                WHERE c.status = 'available'
                  AND (c.expires_at IS NULL OR c.expires_at > NOW())
              )::int AS available
       FROM gift_cards g
       LEFT JOIN gift_card_codes c ON c.card_id = g.id
       WHERE g.active = TRUE
       GROUP BY g.id
       HAVING COUNT(c.id) FILTER (
                WHERE c.status = 'available'
                  AND (c.expires_at IS NULL OR c.expires_at > NOW())
              ) > 0
       ORDER BY g.created_at DESC LIMIT 100`
    );

    return jsonOk({ cards: cards.rows });
  } catch (error) {
    console.error('[gift-cards] error:', error);
    return jsonError('Failed to load gift cards', 500);
  }
}
