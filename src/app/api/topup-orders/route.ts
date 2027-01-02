import { query, withTransaction } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { topupOrderCreateSchema, firstZodError } from '@/lib/validation';
import { buildTopupOrderNotificationBody, insertChatNotification, pickAdminSenderId } from '@/lib/chat';
import { formatDateTime } from '@/lib/format';
import { appendLedger, generateRequestCode, getWalletSummary, walletUserLock } from '@/lib/wallet';
import { sendAdminWhatsApp, buildTopupOrderMessage, siteBaseUrl } from '@/lib/whatsapp';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/* GET /api/topup-orders — the signed-in customer's OWN top-up orders  */
/* ------------------------------------------------------------------ */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to view your top-up orders', 401);

    const { rows } = await query<{
      id: number;
      request_code: string;
      package_name: string;
      diamonds: number;
      price: number;
      ff_uid: string;
      ff_nickname: string | null;
      status: string;
      admin_note: string | null;
      created_at: Date;
      decided_at: Date | null;
    }>(
      `SELECT id, request_code, package_name, diamonds, price, ff_uid, ff_nickname, status,
              admin_note, created_at, decided_at
       FROM topup_orders WHERE user_id = $1
       ORDER BY created_at DESC, id DESC LIMIT 50`,
      [user.id]
    );

    return jsonOk({
      orders: rows.map((o) => ({
        id: o.id,
        requestCode: o.request_code,
        packageName: o.package_name,
        diamonds: o.diamonds,
        price: o.price,
        ffUid: o.ff_uid,
        ffNickname: o.ff_nickname,
        status: o.status,
        adminNote: o.admin_note,
        createdAt: o.created_at,
        decidedAt: o.decided_at
      }))
    });
  } catch (error) {
    console.error('[topup-orders:GET] error:', error);
    return jsonError('Failed to load top-up orders', 500);
  }
}

/* ------------------------------------------------------------------ */
/* POST /api/topup-orders  { packageId, ff_uid, ff_nickname, note? }    */
/* Customer orders a diamond top-up and pays from the wallet balance:  */
/*  - the package must exist and be ACTIVE (row-locked for the tx)     */
/*  - the REAL available balance is checked under the per-user         */
/*    advisory lock — no double-spend, no negative balance             */
/*  - the wallet debit + the order insert happen in ONE transaction    */
/*    (the debit happens exactly once, at order creation)              */
/*  - the admin is notified in chat + WhatsApp Cloud API (if set up)   */
/*  - an admin later fulfils the top-up on the given FF UID and marks  */
/*    the order COMPLETED; rejection refunds the wallet automatically  */
/* ------------------------------------------------------------------ */
export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to order a top-up', 401);
    if (user.role === 'admin') return jsonError('Admins do not place top-up orders', 403);

    const limit = await rateLimit(`topup-order:${user.id}`, 10, 3600);
    if (!limit.ok) {
      return jsonError('Too many top-up orders. Please try again later.', 429);
    }

    const raw = await readJson(req);
    if (!raw) return jsonError('Invalid request body', 400);
    const parsed = topupOrderCreateSchema.safeParse(raw);
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
    const { packageId, ff_uid, ff_nickname, note } = parsed.data;

    const result = await withTransaction<
      | { ok: true; id: number; requestCode: string; packageName: string; diamonds: number; price: number; newBalance: number }
      | { ok: false; error: string }
    >(async (tx) => {
      await walletUserLock(tx, user.id);

      // Lock the package row so it cannot be deactivated/edited mid-order.
      const pkg = await tx.query<{ id: number; name: string; diamonds: number; price: number }>(
        `SELECT id, name, diamonds, price FROM diamond_packages
         WHERE id = $1 AND active = TRUE LIMIT 1 FOR SHARE`,
        [packageId]
      );
      if (pkg.rows.length === 0) {
        return { ok: false, error: 'This diamond package is not available' };
      }
      const pkgRow = pkg.rows[0];

      const summary = await getWalletSummary(tx, user.id);
      if (summary.available < pkgRow.price) {
        return {
          ok: false,
          error:
            `Insufficient available balance. Available: PKR ${summary.available.toLocaleString('en-PK')}, ` +
            `package price: PKR ${pkgRow.price.toLocaleString('en-PK')}. Add funds to your wallet first.`
        };
      }

      const requestCode = generateRequestCode('TOP');
      const created = await tx.query<{ id: number }>(
        `INSERT INTO topup_orders
           (request_code, user_id, package_id, package_name, diamonds, price, ff_uid, ff_nickname, note, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending') RETURNING id`,
        [requestCode, user.id, pkgRow.id, pkgRow.name, pkgRow.diamonds, pkgRow.price, ff_uid, ff_nickname, note || null]
      );

      const newBalance = await appendLedger(tx, {
        userId: user.id,
        amount: -pkgRow.price,
        kind: 'topup_order',
        note: `Diamond top-up order ${requestCode} (${pkgRow.name})`
      });

      return {
        ok: true,
        id: created.rows[0].id,
        requestCode,
        packageName: pkgRow.name,
        diamonds: pkgRow.diamonds,
        price: pkgRow.price,
        newBalance
      };
    });

    if (!result.ok) return jsonError(result.error, 400);

    // Notifications (best-effort, never block the order itself).
    const adminSenderId = await pickAdminSenderId();
    if (adminSenderId) {
      await withTransaction(async (tx) => {
        await insertChatNotification(tx, {
          customerId: user.id,
          adminSenderId,
          kind: 'topup_order',
          listingId: null,
          body: buildTopupOrderNotificationBody(
            { id: user.id, username: user.username },
            {
              requestCode: result.requestCode,
              packageName: result.packageName,
              diamonds: result.diamonds,
              price: result.price,
              ffUid: ff_uid,
              ffNickname: ff_nickname,
              note: note || ''
            }
          )
        });
      });
    }
    const wa = await sendAdminWhatsApp(
      'topup_order',
      'topup_order',
      result.id,
      buildTopupOrderMessage({
        requestCode: result.requestCode,
        customerName: user.username,
        customerId: user.id,
        packageName: result.packageName,
        diamonds: result.diamonds,
        amount: result.price,
        ffUid: ff_uid,
        ffNickname: ff_nickname,
        note: note || '',
        submittedAt: formatDateTime(new Date()),
        reviewUrl: `${siteBaseUrl()}/dashboard/topup`
      })
    );
    await query(`UPDATE topup_orders SET whatsapp_status = $1 WHERE id = $2`, [wa.status, result.id]);

    return jsonOk({
      message:
        'Top-up order placed and paid from your wallet. The admin will top up the diamonds on your UID — you will see the status here and in chat.',
      id: result.id,
      requestCode: result.requestCode,
      packageName: result.packageName,
      diamonds: result.diamonds,
      price: result.price,
      newBalance: result.newBalance,
      status: 'pending',
      whatsappNotification: wa.status
    });
  } catch (error) {
    console.error('[topup-orders:POST] error:', error);
    return jsonError('Failed to place the top-up order', 500);
  }
}
