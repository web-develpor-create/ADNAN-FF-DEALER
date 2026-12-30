import { query, withTransaction } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { walletTopupSchema, firstZodError } from '@/lib/validation';
import { buildTopupNotificationBody, insertChatNotification } from '@/lib/chat';
import { METHOD_LABEL } from '@/lib/format';
import { getSettings } from '@/lib/settings';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/* POST /api/wallet/topup                                              */
/* Customer requests a wallet top-up using the EXISTING configured      */
/* payment workflow (JazzCash / EasyPaisa numbers set by the admin).    */
/* The request is stored as PENDING and an automated notification is    */
/* dropped into the customer's admin chat thread (same pattern as buy   */
/* requests). NOTHING is credited until an admin verifies the payment   */
/* proof in Admin Dashboard > Wallet. No invented confirmations.        */
/* ------------------------------------------------------------------ */
export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to top up your wallet', 401);
    if (user.role === 'admin') {
      return jsonError('Admins do not request wallet top-ups', 403);
    }

    const limit = await rateLimit(`wallet-topup:${user.id}`, 10, 3600);
    if (!limit.ok) {
      return jsonError('Too many top-up requests. Please try again later.', 429);
    }

    const raw = await readJson(req);
    if (!raw) return jsonError('Invalid request body', 400);
    const parsed = walletTopupSchema.safeParse(raw);
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
    const { amount, method, sender_ref } = parsed.data;

    // Only methods the admin actually configured are accepted.
    const settings = await getSettings();
    const configured = {
      jazzcash: Boolean(settings.jazzcash_number),
      easypaisa: Boolean(settings.easypaisa_number)
    };
    if (!configured[method]) {
      return jsonError(
        `${METHOD_LABEL[method]} is not currently available. Please contact the admin via chat.`,
        400
      );
    }

    const created = await withTransaction(async (tx) => {
      const topup = await tx.query<{ id: number }>(
        `INSERT INTO wallet_topups (user_id, amount, method, sender_ref)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [user.id, amount, method, sender_ref]
      );
      const topupId = topup.rows[0].id;

      const admin = await tx.query<{ id: number }>(
        "SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1"
      );
      const adminSenderId = admin.rows[0]?.id;
      if (adminSenderId) {
        await insertChatNotification(tx, {
          customerId: user.id,
          adminSenderId,
          kind: 'wallet_topup',
          listingId: null,
          body: buildTopupNotificationBody(
            { id: user.id, username: user.username },
            { id: topupId, amount, method, sender_ref }
          )
        });
      }
      return topupId;
    });

    return jsonOk({
      message:
        'Top-up request submitted. Send the payment using the displayed account details, then wait for the admin to verify it — the balance is updated only after verification.',
      topupId: created,
      status: 'pending'
    });
  } catch (error) {
    console.error('[wallet:topup] error:', error);
    return jsonError('Failed to submit the top-up request', 500);
  }
}
