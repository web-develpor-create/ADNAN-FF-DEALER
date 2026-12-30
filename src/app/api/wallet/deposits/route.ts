import { NextRequest } from 'next/server';
import crypto from 'node:crypto';
import { query, withTransaction, isUniqueViolation } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { depositSubmitSchema, firstZodError } from '@/lib/validation';
import { validateChatAttachment, generateStoredName, sanitizeOriginalName, sha256Hex, MAX_REQUEST_BYTES } from '@/lib/chat-images';
import { buildDepositNotificationBody, insertChatNotification, pickAdminSenderId } from '@/lib/chat';
import { METHOD_LABEL, formatDateTime } from '@/lib/format';
import { getSettings } from '@/lib/settings';
import { generateRequestCode, normalizeTrxRef } from '@/lib/wallet';
import { verifyDeposit } from '@/lib/ai-verification';
import { sendAdminWhatsApp, buildDepositRequestMessage, siteBaseUrl } from '@/lib/whatsapp';
import { jsonOk, jsonError } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const APPROVAL_TOKEN_TTL_MINUTES = 30;

class DuplicateDepositError extends Error {}

/* ------------------------------------------------------------------ */
/* GET /api/wallet/deposits — the signed-in customer's OWN deposit      */
/* requests (user-scoped by session; never exposes other users).        */
/* ------------------------------------------------------------------ */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to view your deposits', 401);

    const { rows } = await query<{
      id: number;
      request_code: string;
      amount: number;
      method: string;
      sender_name: string | null;
      sender_ref: string;
      status: string;
      ai_risk_level: string | null;
      ai_status: string | null;
      note: string | null;
      created_at: Date;
      decided_at: Date | null;
      has_screenshot: boolean;
    }>(
      `SELECT t.id, t.request_code, t.amount, t.method, t.sender_name, t.sender_ref,
              t.status, t.ai_risk_level, t.ai_status, t.note, t.created_at, t.decided_at,
              (t.screenshot_id IS NOT NULL) AS has_screenshot
       FROM wallet_topups t WHERE t.user_id = $1
       ORDER BY t.created_at DESC, t.id DESC LIMIT 50`,
      [user.id]
    );

    return jsonOk({
      deposits: rows.map((d) => ({
        id: d.id,
        requestCode: d.request_code,
        amount: d.amount,
        method: d.method,
        senderName: d.sender_name,
        trxRef: d.sender_ref,
        status: d.status,
        aiRiskLevel: d.ai_risk_level,
        aiStatus: d.ai_status,
        note: d.note,
        createdAt: d.created_at,
        decidedAt: d.decided_at,
        hasScreenshot: d.has_screenshot
      }))
    });
  } catch (error) {
    console.error('[wallet:deposits:GET] error:', error);
    return jsonError('Failed to load deposits', 500);
  }
}

/* ------------------------------------------------------------------ */
/* POST /api/wallet/deposits (multipart/form-data)                      */
/* Customer submits a manual JazzCash/EasyPaisa deposit with the        */
/* ORIGINAL payment screenshot. The request is stored PENDING with a    */
/* unique public request code. NOTHING is credited automatically:       */
/*  - duplicates (transaction reference, exact screenshot bytes) are    */
/*    rejected,                                                          */
/*  - the AI verification agent produces a structured report,           */
/*  - the admin gets an in-app chat notification AND a WhatsApp Cloud   */
/*    API alert (when credentials are configured — never faked),         */
/*  - a single-use expiring approval token is issued for the WhatsApp   */
/*    review link.                                                      */
/* ------------------------------------------------------------------ */
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to add funds', 401);
    if (user.role === 'admin') return jsonError('Admins do not submit deposits', 403);

    const limit = await rateLimit(`wallet-deposit:${user.id}`, 10, 3600);
    if (!limit.ok) {
      return jsonError('Too many deposit requests. Please try again later.', 429);
    }

    const contentType = req.headers.get('content-type') ?? '';
    if (!contentType.includes('multipart/form-data')) {
      return jsonError('The deposit must be submitted as multipart/form-data with the payment screenshot', 400);
    }
    const declaredLength = Number(req.headers.get('content-length') ?? '0');
    if (declaredLength > MAX_REQUEST_BYTES) {
      return jsonError('The screenshot exceeds the 5 MB size limit', 413);
    }

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return jsonError('Invalid form submission', 400);
    }

    const file = form.get('screenshot');
    if (!(file instanceof File) || file.size === 0) {
      return jsonError('Upload the ORIGINAL payment screenshot — it is required', 400);
    }
    const buffer = Buffer.from(await file.arrayBuffer());

    const parsed = depositSubmitSchema.safeParse({
      amount: form.get('amount'),
      method: form.get('method'),
      sender_name: form.get('sender_name'),
      trx_ref: form.get('trx_ref')
    });
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
    const { amount, method, sender_name, trx_ref } = parsed.data;

    // Only methods the admin actually configured are accepted — the customer
    // must always pay to the number shown on the form, never elsewhere.
    const settings = await getSettings();
    const configuredNumber = method === 'jazzcash' ? settings.jazzcash_number : settings.easypaisa_number;
    if (!configuredNumber) {
      return jsonError(
        `${METHOD_LABEL[method]} deposits are not currently available. Please contact the admin via chat.`,
        400
      );
    }

    // Screenshot validation: magic bytes, size limits — never trust the client.
    const validation = validateChatAttachment(buffer);
    if (!validation.ok) return jsonError(validation.error ?? 'Invalid screenshot', 400);
    const sha256 = sha256Hex(buffer);

    const trxNormalized = normalizeTrxRef(trx_ref);
    if (trxNormalized.length < 4) {
      return jsonError('The transaction reference must contain at least 4 letters/digits', 400);
    }

    // ---------- DUPLICATE PREVENTION (DB-level) ----------
    // 1) The same transaction reference can never be submitted twice by
    //    anyone (a partial UNIQUE index backs this up under concurrency).
    const refHit = await query<{ id: number; request_code: string | null }>(
      'SELECT id, request_code FROM wallet_topups WHERE trx_ref_normalized = $1 LIMIT 1',
      [trxNormalized]
    );
    if (refHit.rows.length > 0) {
      return jsonError(
        'This transaction reference has already been submitted. Each payment can be used for exactly one deposit request.',
        409
      );
    }

    // 2) The exact same screenshot bytes must never be reused — neither by
    //    this account nor by any other account. Chat payment screenshots are
    //    included in the check (they are payment evidence too).
    const shotSameUser = await query<{ n: number }>(
      'SELECT COUNT(*)::int AS n FROM wallet_deposit_screenshots WHERE sha256 = $1 AND user_id = $2',
      [sha256, user.id]
    );
    const shotOtherUser = await query<{ n: number }>(
      'SELECT COUNT(*)::int AS n FROM wallet_deposit_screenshots WHERE sha256 = $1 AND user_id <> $2',
      [sha256, user.id]
    );
    const chatShotSameUser = await query<{ n: number }>(
      'SELECT COUNT(*)::int AS n FROM chat_attachments WHERE sha256 = $1 AND customer_id = $2',
      [sha256, user.id]
    );
    if (shotSameUser.rows[0].n > 0 || chatShotSameUser.rows[0].n > 0 || shotOtherUser.rows[0].n > 0) {
      return jsonError(
        'This screenshot has already been submitted before. Only original screenshots of YOUR payment are accepted.',
        409
      );
    }

    // ---------- PERSIST (single transaction) ----------
    const requestCode = generateRequestCode('DEP');
    const inserted = await withTransaction(async (tx) => {
      const shot = await tx.query<{ id: number }>(
        `INSERT INTO wallet_deposit_screenshots (user_id, mime_type, byte_size, original_name, stored_name, sha256)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [user.id, validation.mime, buffer.length, sanitizeOriginalName(file.name), generateStoredName(validation.mime!), sha256]
      );
      // Bytes live in the side table (same pattern as chat attachments) so
      // list queries never drag BLOBs around.
      await tx.query(
        'INSERT INTO wallet_deposit_screenshot_data (screenshot_id, data) VALUES ($1, $2)',
        [shot.rows[0].id, buffer]
      );
      const deposit = await tx.query<{ id: number }>(
        `INSERT INTO wallet_topups
           (user_id, amount, method, sender_ref, sender_name, request_code, trx_ref_normalized, screenshot_id, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending') RETURNING id`,
        [user.id, amount, method, trx_ref, sender_name, requestCode, trxNormalized, shot.rows[0].id]
      );
      return { id: deposit.rows[0].id, requestCode };
    }).catch((error) => {
      // Concurrent duplicate submission lost the unique-index race.
      if (isUniqueViolation(error)) throw new DuplicateDepositError();
      throw error;
    });

    // ---------- AI VERIFICATION AGENT ----------
    let aiStatus: 'analyzed' | 'unavailable' | 'failed' = 'unavailable';
    let riskLevel: string = 'unknown';
    let reportSummary = {
      engine: 'deterministic-only',
      riskLevel: 'unknown',
      mismatches: 0,
      adminReviewRequired: true
    };
    try {
      const verification = await verifyDeposit({
        settings,
        screenshot: { buffer, mime: validation.mime!, sha256 },
        submitted: { amount, senderName: sender_name, trxRef: trx_ref, method },
        duplicates: {
          transactionRefReused: false, // reached here means the submission was NOT a duplicate
          screenshotReusedBySameUser: false,
          screenshotUsedByOtherUser: false,
          details: []
        }
      });
      aiStatus = verification.aiStatus;
      riskLevel = verification.report.riskLevel;
      reportSummary = {
        engine: verification.report.engine,
        riskLevel: verification.report.riskLevel,
        mismatches:
          verification.report.mismatches.length +
          verification.report.fraudRiskIndicators.filter((i) => i.severity === 'high').length,
        adminReviewRequired: true
      };
      await query(
        `UPDATE wallet_topups
         SET ai_status = $1, ai_report = $2, ai_confidence = $3, ai_risk_level = $4, ai_analyzed_at = NOW()
         WHERE id = $5`,
        [aiStatus, JSON.stringify(verification.report), verification.report.aiConfidence, verification.report.riskLevel, inserted.id]
      );
    } catch (aiError) {
      console.error('[wallet:deposits] AI verification failed:', aiError);
      aiStatus = 'failed';
      riskLevel = 'unknown';
    }

    // ---------- ADMIN CHAT NOTIFICATION (existing in-app workflow) ----------
    const adminSenderId = await pickAdminSenderId();
    if (adminSenderId) {
      await withTransaction(async (tx) => {
        await insertChatNotification(tx, {
          customerId: user.id,
          adminSenderId,
          kind: 'wallet_topup',
          listingId: null,
          body: buildDepositNotificationBody(
            { id: user.id, username: user.username },
            {
              requestCode: inserted.requestCode,
              amount,
              method,
              senderName: sender_name,
              trxRef: trx_ref,
              aiSummary:
                aiStatus === 'analyzed'
                  ? `AI analyzed · risk ${riskLevel}`
                  : aiStatus === 'failed'
                    ? 'AI analysis failed — manual review required'
                    : 'AI not configured — deterministic pre-checks done'
            }
          )
        });
      });
    }

    // ---------- SINGLE-USE APPROVAL TOKEN (WhatsApp review link) ----------
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    await query(
      `INSERT INTO admin_approval_tokens (token_hash, purpose, deposit_id, expires_at)
       VALUES ($1, 'deposit_approval', $2, NOW() + INTERVAL '30 minutes')`,
      [tokenHash, inserted.id]
    );

    // ---------- WHATSAPP CLOUD API ALERT (real send or honest skip) ----------
    const aiSummaryText =
      aiStatus === 'analyzed'
        ? `AI analyzed — risk ${riskLevel}`
        : aiStatus === 'failed'
          ? 'AI analysis failed — manual review required'
          : 'AI not configured — deterministic pre-checks passed, manual review required';
    const reviewUrl = `${siteBaseUrl()}/dashboard/approvals/${rawToken}`;
    const whatsappBody = buildDepositRequestMessage({
      requestCode: inserted.requestCode,
      customerName: user.username,
      customerId: user.id,
      customerEmail: user.email,
      amount,
      method: METHOD_LABEL[method],
      senderName: sender_name,
      trxRef: trx_ref,
      submittedAt: formatDateTime(new Date()),
      aiSummary: aiSummaryText,
      riskLevel,
      reviewUrl
    });
    const wa = await sendAdminWhatsApp('deposit_request', 'wallet_topup', inserted.id, whatsappBody);
    await query(`UPDATE wallet_topups SET whatsapp_status = $1, whatsapp_sent_at = NOW() WHERE id = $2`, [
      wa.status,
      inserted.id
    ]);

    return jsonOk({
      message:
        'Deposit request submitted. The admin verifies every payment against the receiving account before your wallet is credited — this is never done automatically.',
      requestCode: inserted.requestCode,
      status: 'pending',
      aiVerification: reportSummary,
      whatsappNotification: wa.status,
      // Test-only affordance: without WhatsApp credentials there is no message
      // carrying the review link, so environments that explicitly opt in via
      // E2E_ENABLE_REVIEW_PATH=1 receive the path here (the token authorizes
      // NOTHING without an authenticated admin session). Never enabled on
      // production deployments — the flag is unset there.
      ...(process.env.E2E_ENABLE_REVIEW_PATH === '1' && wa.status === 'skipped_unconfigured'
        ? { devReviewPath: `/dashboard/approvals/${rawToken}` }
        : {})
    });
  } catch (error) {
    if (error instanceof DuplicateDepositError) {
      return jsonError(
        'This transaction reference or screenshot was just submitted by another request. Each payment can be used exactly once.',
        409
      );
    }
    console.error('[wallet:deposits:POST] error:', error);
    return jsonError('Failed to submit the deposit request', 500);
  }
}
