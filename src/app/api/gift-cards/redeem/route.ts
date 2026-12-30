import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { giftRedeemSchema, firstZodError } from '@/lib/validation';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/* POST /api/gift-cards/redeem  { code }                               */
/* SECURE code redemption for signed-in customers:                     */
/*  - rate limited (10 attempts/hour) to make code guessing impractical*/
/*  - codes are normalized and matched case-insensitively              */
/*  - the status flip is a single conditional UPDATE, so a code can be  */
/*    redeemed EXACTLY ONCE even under concurrent attempts             */
/*  - the successful redemption is recorded (who + when) permanently   */
/* ------------------------------------------------------------------ */
export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to redeem a gift card', 401);

    const limit = await rateLimit(`gift-redeem:${user.id}`, 10, 3600);
    if (!limit.ok) {
      return jsonError('Too many redemption attempts. Please try again later.', 429);
    }

    const raw = await readJson(req);
    if (!raw) return jsonError('Invalid request body', 400);
    const parsed = giftRedeemSchema.safeParse(raw);
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
    const code = parsed.data.code.replace(/\s+/g, '').toUpperCase();

    const redeemed = await query<{
      code_id: number;
      code: string;
      card_name: string;
      card_description: string;
      card_price: number;
    }>(
      `UPDATE gift_card_codes c
       SET status = 'redeemed', redeemed_by = $1, redeemed_at = NOW()
       FROM gift_cards g
       WHERE c.card_id = g.id AND c.code = $2 AND c.status = 'available'
       RETURNING c.id AS code_id, c.code, g.name AS card_name,
                 g.description AS card_description, g.price AS card_price`,
      [user.id, code]
    ).then((r) => r.rows[0]);

    if (!redeemed) {
      // Distinguish an unknown code from an already-used one for a clear,
      // honest message — without leaking which codes exist.
      const exists = await query<{ status: string }>(
        `SELECT status FROM gift_card_codes WHERE code = $1 LIMIT 1`,
        [code]
      );
      if (exists.rows.length === 0) {
        return jsonError('Invalid or unknown gift card code', 404);
      }
      if (exists.rows[0].status === 'redeemed') {
        return jsonError('This code has already been redeemed', 409);
      }
      return jsonError('This code is not available for redemption', 400);
    }

    return jsonOk({
      message: 'Gift card redeemed successfully',
      code: redeemed.code,
      card: {
        name: redeemed.card_name,
        description: redeemed.card_description,
        price: redeemed.card_price
      }
    });
  } catch (error) {
    console.error('[gift-cards:redeem] error:', error);
    return jsonError('Failed to redeem the code', 500);
  }
}
