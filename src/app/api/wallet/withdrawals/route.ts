import { query, withTransaction } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { withdrawalCreateSchema, firstZodError } from '@/lib/validation';
import { buildWithdrawalNotificationBody, insertChatNotification, pickAdminSenderId } from '@/lib/chat';
import { METHOD_LABEL, formatDateTime } from '@/lib/format';
import { getSettings, withdrawalLimits } from '@/lib/settings';
import { generateRequestCode, getWalletSummary, walletUserLock } from '@/lib/wallet';
import { sendAdminWhatsApp, buildWithdrawalRequestMessage, siteBaseUrl } from '@/lib/whatsapp';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/* GET /api/wallet/withdrawals — the signed-in customer's OWN requests  */
/* ------------------------------------------------------------------ */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to view your withdrawals', 401);

    const { rows } = await query<{
      id: number;
      request_code: string;
      amount: number;
      method: string;
      account_number: string;
      account_holder_name: string;
      status: string;
      admin_note: string | null;
      payment_reference: string | null;
      created_at: Date;
      decided_at: Date | null;
      paid_at: Date | null;
    }>(
      `SELECT id, request_code, amount, method, account_number, account_holder_name,
              status, admin_note, payment_reference, created_at, decided_at, paid_at
       FROM wallet_withdrawals WHERE user_id = $1
       ORDER BY created_at DESC, id DESC LIMIT 50`,
      [user.id]
    );

    return jsonOk({
      withdrawals: rows.map((w) => ({
        id: w.id,
        requestCode: w.request_code,
        amount: w.amount,
        method: w.method,
        accountNumber: w.account_number,
        accountHolderName: w.account_holder_name,
        status: w.status,
        adminNote: w.admin_note,
        paymentReference: w.payment_reference,
        createdAt: w.created_at,
        decidedAt: w.decided_at,
        paidAt: w.paid_at
      }))
    });
  } catch (error) {
    console.error('[wallet:withdrawals:GET] error:', error);
    return jsonError('Failed to load withdrawals', 500);
  }
}

/* ------------------------------------------------------------------ */
/* POST /api/wallet/withdrawals                                         */
/* Customer requests a payout to their own JazzCash/EasyPaisa account.  */
/*  - validates the admin-configured min/max limits,                    */
/*  - checks the REAL available balance (ledger minus holds) under a    */
/*    per-user advisory lock — no double-spend, no negative balance,    */
/*  - creates the request and HOLDS the amount (it counts against       */
/*    available balance until an admin decides),                        */
/*  - notifies the admin in chat + WhatsApp Cloud API (if configured).  */
/* The actual money movement happens only when the admin marks the      */
/* request PAID after the real manual payout.                           */
/* ------------------------------------------------------------------ */
export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to withdraw funds', 401);
    if (user.role === 'admin') return jsonError('Admins do not request withdrawals', 403);

    const limit = await rateLimit(`wallet-withdraw:${user.id}`, 10, 3600);
    if (!limit.ok) {
      return jsonError('Too many withdrawal requests. Please try again later.', 429);
    }

    const raw = await readJson(req);
    if (!raw) return jsonError('Invalid request body', 400);
    const parsed = withdrawalCreateSchema.safeParse(raw);
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
    const { amount, method, account_number, account_holder_name, instructions } = parsed.data;

    const settings = await getSettings();
    const limits = withdrawalLimits(settings);
    if (amount < limits.min) {
      return jsonError(`Minimum withdrawal is PKR ${limits.min.toLocaleString('en-PK')}`, 400);
    }
    if (amount > limits.max) {
      return jsonError(`Maximum withdrawal is PKR ${limits.max.toLocaleString('en-PK')}`, 400);
    }

    const result = await withTransaction(async (tx) => {
      await walletUserLock(tx, user.id); // serialize balance checks for this user
      const summary = await getWalletSummary(tx, user.id);
      if (summary.available < amount) {
        return {
          ok: false as const,
          error: `Insufficient available balance. Available: PKR ${summary.available.toLocaleString('en-PK')}` +
            (summary.heldWithdrawalsSum > 0 ? ` (PKR ${summary.heldWithdrawalsSum.toLocaleString('en-PK')} is on hold for earlier withdrawals)` : '')
        };
      }
      const requestCode = generateRequestCode('WD');
      const created = await tx.query<{ id: number; request_code: string }>(
        `INSERT INTO wallet_withdrawals
           (user_id, request_code, amount, method, account_number, account_holder_name, instructions, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending') RETURNING id, request_code`,
        [user.id, requestCode, amount, method, account_number, account_holder_name, instructions || null]
      );
      return { ok: true as const, id: created.rows[0].id, requestCode: created.rows[0].request_code };
    });

    if (!result.ok) return jsonError(result.error, 400);

    // Notifications (best-effort, never block the request itself).
    const adminSenderId = await pickAdminSenderId();
    if (adminSenderId) {
      await withTransaction(async (tx) => {
        await insertChatNotification(tx, {
          customerId: user.id,
          adminSenderId,
          kind: 'wallet_withdrawal',
          listingId: null,
          body: buildWithdrawalNotificationBody(
            { id: user.id, username: user.username },
            { requestCode: result.requestCode, amount, method, accountNumber: account_number, accountHolder: account_holder_name }
          )
        });
      });
    }
    const wa = await sendAdminWhatsApp(
      'withdrawal_request',
      'wallet_withdrawal',
      result.id,
      buildWithdrawalRequestMessage({
        requestCode: result.requestCode,
        customerName: user.username,
        customerId: user.id,
        amount,
        method: METHOD_LABEL[method],
        accountNumber: account_number,
        accountHolder: account_holder_name,
        submittedAt: formatDateTime(new Date()),
        reviewUrl: `${siteBaseUrl()}/dashboard/wallet/admin`
      })
    );
    await query(`UPDATE wallet_withdrawals SET whatsapp_status = $1 WHERE id = $2`, [wa.status, result.id]);

    return jsonOk({
      message:
        'Withdrawal request submitted. The amount is now on hold. The admin reviews it, sends the payment manually and marks it PAID — you will see the status here and in chat.',
      requestCode: result.requestCode,
      status: 'pending',
      whatsappNotification: wa.status
    });
  } catch (error) {
    console.error('[wallet:withdrawals:POST] error:', error);
    return jsonError('Failed to submit the withdrawal request', 500);
  }
}
