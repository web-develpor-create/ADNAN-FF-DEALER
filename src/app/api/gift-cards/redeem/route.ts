import { withTransaction } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { giftRedeemSchema, firstZodError } from '@/lib/validation';
import { appendLedger, walletUserLock } from '@/lib/wallet';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/* POST /api/gift-cards/redeem  { code }                               */
/* SECURE code redemption for signed-in customers:                     */
/*  - rate limited (10 attempts/hour) to make code guessing impractical*/
/*  - codes are normalized and matched case-insensitively              */
/*  - the status flip is a single conditional UPDATE (available + not  */
/*    expired), so a code can be redeemed EXACTLY ONCE even under      */
/*    concurrent attempts                                              */
/*  - EXPIRED codes are rejected with an honest message and are never  */
/*    counted as stock anywhere                                        */
/*  - the configured reward (gift_cards.reward_value, PKR) is credited */
/*    to the customer's EXISTING wallet ledger in the SAME transaction */
/*    as the code flip — a reward can never be lost or double-credited */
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

    const outcome = await withTransaction<
      | { ok: true; redeemed: { code: string; card_name: string; card_description: string; card_price: number; reward_value: number }; newBalance: number | null }
      | { ok: false; reason: 'unknown' | 'already' | 'expired' | 'unavailable' }
    >(async (tx) => {
      // Serialize per-user so reward credits cannot race other wallet moves.
      await walletUserLock(tx, user.id);

      const redeemed = await tx.query<{
        code: string;
        card_name: string;
        card_description: string;
        card_price: number;
        reward_value: number;
      }>(
        `UPDATE gift_card_codes c
         SET status = 'redeemed', redeemed_by = $1, redeemed_at = NOW()
         FROM gift_cards g
         WHERE c.card_id = g.id AND c.code = $2
           AND c.status = 'available'
           AND (c.expires_at IS NULL OR c.expires_at > NOW())
         RETURNING c.code, g.name AS card_name,
                   g.description AS card_description, g.price AS card_price,
                   g.reward_value`,
        [user.id, code]
      ).then((r) => r.rows[0]);

      if (redeemed) {
        // Apply the CONFIGURED reward: credit the existing wallet ledger
        // exactly once, atomically with the code flip above (there is no
        // second credit path). reward_value = 0 = the value is the code.
        let newBalance: number | null = null;
        if (redeemed.reward_value > 0) {
          newBalance = await appendLedger(tx, {
            userId: user.id,
            amount: redeemed.reward_value,
            kind: 'gift_reward',
            note: `Gift card reward: ${redeemed.code} (${redeemed.card_name})`
          });
        }
        return { ok: true, redeemed, newBalance };
      }

      // Nothing was redeemed — diagnose the committed state for an honest
      // message, without leaking which codes exist.
      const exists = await tx.query<{ status: string; expires_at: Date | null }>(
        'SELECT status, expires_at FROM gift_card_codes WHERE code = $1 LIMIT 1',
        [code]
      );
      if (exists.rows.length === 0) return { ok: false, reason: 'unknown' };
      const row = exists.rows[0];
      if (row.status === 'redeemed') return { ok: false, reason: 'already' };
      if (row.status === 'available' && row.expires_at && row.expires_at.getTime() <= Date.now()) {
        return { ok: false, reason: 'expired' };
      }
      return { ok: false, reason: 'unavailable' };
    });

    if (!outcome.ok) {
      const messages: Record<string, [string, number]> = {
        unknown: ['Invalid or unknown gift card code', 404],
        already: ['This code has already been redeemed', 409],
        expired: ['This code has expired and can no longer be redeemed', 410],
        unavailable: ['This code is not available for redemption', 400]
      };
      const [message, status] = messages[outcome.reason];
      return jsonError(message, status);
    }

    return jsonOk({
      message:
        outcome.redeemed.reward_value > 0
          ? 'Gift card redeemed successfully — the reward has been credited to your wallet'
          : 'Gift card redeemed successfully',
      code: outcome.redeemed.code,
      rewardCredited: outcome.redeemed.reward_value,
      newBalance: outcome.newBalance,
      card: {
        name: outcome.redeemed.card_name,
        description: outcome.redeemed.card_description,
        price: outcome.redeemed.card_price
      }
    });
  } catch (error) {
    console.error('[gift-cards:redeem] error:', error);
    return jsonError('Failed to redeem the code', 500);
  }
}
