/**
 * WhatsApp Business Cloud API client (official Meta Graph API).
 *
 * HARD RULES implemented here:
 *  - Official provider ONLY: posts to graph.facebook.com with a permanent
 *    access token. No browser automation, no unofficial bots, no session
 *    scraping, no free-text "commands".
 *  - Without configured credentials NOTHING is sent and the attempt is
 *    recorded in whatsapp_outbox as 'skipped_unconfigured'. The system
 *    never fakes a delivery.
 *  - Every real attempt (success or failure) is recorded in whatsapp_outbox
 *    with the provider message id or the provider error.
 *  - Incoming webhook payloads are never treated as payment authorization:
 *    free-text WhatsApp messages can NOT credit wallets or approve anything
 *    (see /api/webhooks/whatsapp — it only records delivery-status events).
 *
 * Required environment variables (Netlify → Site settings → Environment):
 *   WHATSAPP_CLOUD_TOKEN     permanent access token with whatsapp_business_messaging
 *   WHATSAPP_PHONE_NUMBER_ID numeric ID of the business phone number
 *   WHATSAPP_APP_SECRET      app secret for X-Hub-Signature-256 verification
 *   WHATSAPP_VERIFY_TOKEN    arbitrary secret for the GET webhook handshake
 */
import crypto from 'node:crypto';
import { query } from './db';
import { getSettings, adminWhatsAppTarget } from './settings';

export const WHATSAPP_GRAPH_VERSION = 'v21.0';

export function isWhatsAppConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_CLOUD_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

export interface WhatsAppSendResult {
  status: 'sent' | 'failed' | 'skipped_unconfigured';
  providerMessageId?: string;
  error?: string;
}

type OutboxKind =
  | 'deposit_request'
  | 'withdrawal_request'
  | 'deposit_approved'
  | 'deposit_rejected'
  | 'withdrawal_approved'
  | 'withdrawal_rejected'
  | 'withdrawal_paid'
  | 'topup_order'
  | 'topup_order_completed'
  | 'topup_order_rejected';

/**
 * Send a plain-text WhatsApp message to the configured admin number and
 * record the REAL outcome in whatsapp_outbox. Best-effort: never throws —
 * a WhatsApp outage must never block a deposit/withdrawal submission.
 */
export async function sendAdminWhatsApp(
  kind: OutboxKind,
  entityType: 'wallet_topup' | 'wallet_withdrawal' | 'topup_order',
  entityId: number,
  body: string
): Promise<WhatsAppSendResult> {
  const settings = await getSettings();
  const recipient = adminWhatsAppTarget(settings);

  if (!isWhatsAppConfigured() || !recipient) {
    const reason = !isWhatsAppConfigured()
      ? 'WhatsApp Cloud API credentials not configured (WHATSAPP_CLOUD_TOKEN / WHATSAPP_PHONE_NUMBER_ID)'
      : 'No admin WhatsApp number configured in settings';
    await query(
      `INSERT INTO whatsapp_outbox (kind, entity_type, entity_id, recipient, status, error)
       VALUES ($1, $2, $3, $4, 'skipped_unconfigured', $5)`,
      [kind, entityType, entityId, recipient ?? 'unknown', reason]
    );
    return { status: 'skipped_unconfigured', error: reason };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    const res = await fetch(
      `https://graph.facebook.com/${WHATSAPP_GRAPH_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
      {
        method: 'POST',
        headers: {
          'authorization': `Bearer ${process.env.WHATSAPP_CLOUD_TOKEN}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: recipient,
          type: 'text',
          text: { preview_url: true, body }
        }),
        signal: controller.signal
      }
    );
    clearTimeout(timeout);

    const payload = (await res.json().catch(() => null)) as
      | { messages?: { id: string }[]; error?: { message?: string } }
      | null;

    if (res.ok && payload?.messages?.[0]?.id) {
      const id = payload.messages[0].id;
      await query(
        `INSERT INTO whatsapp_outbox (kind, entity_type, entity_id, recipient, status, provider_message_id)
         VALUES ($1, $2, $3, $4, 'sent', $5)`,
        [kind, entityType, entityId, recipient, id]
      );
      return { status: 'sent', providerMessageId: id };
    }

    const error = payload?.error?.message || `HTTP ${res.status}`;
    await query(
      `INSERT INTO whatsapp_outbox (kind, entity_type, entity_id, recipient, status, error)
       VALUES ($1, $2, $3, $4, 'failed', $5)`,
      [kind, entityType, entityId, recipient, error.slice(0, 500)]
    );
    return { status: 'failed', error };
  } catch (err) {
    const error = err instanceof Error ? err.message : 'network error';
    await query(
      `INSERT INTO whatsapp_outbox (kind, entity_type, entity_id, recipient, status, error)
       VALUES ($1, $2, $3, $4, 'failed', $5)`,
      [kind, entityType, entityId, recipient, error.slice(0, 500)]
    );
    return { status: 'failed', error };
  }
}

/** Base URL for links embedded in messages (admin review links). */
export function siteBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.URL || // Netlify sets this at build/runtime
    'https://adnan-ff-dealer.netlify.app'
  );
}

/* ------------------------------------------------------------------ */
/* MESSAGE BUILDERS — never include passwords, tokens (except the      */
/* single-use review-link token, which additionally requires an        */
/* authenticated admin session) or other private secrets.              */
/* ------------------------------------------------------------------ */

export function buildDepositRequestMessage(opts: {
  requestCode: string;
  customerName: string;
  customerId: number;
  customerEmail: string;
  amount: number;
  method: string;
  senderName: string;
  trxRef: string;
  submittedAt: string;
  aiSummary: string;
  riskLevel: string;
  reviewUrl: string;
}): string {
  return [
    'NEW DEPOSIT REQUEST',
    '',
    `Customer Name: ${opts.customerName}`,
    `Customer ID: ${opts.customerId}`,
    `Registered Email: ${opts.customerEmail}`,
    `Deposit Request ID: ${opts.requestCode}`,
    `Requested Amount: PKR ${opts.amount.toLocaleString('en-PK')}`,
    `Payment Method: ${opts.method}`,
    `Sender Name: ${opts.senderName}`,
    `Transaction Reference: ${opts.trxRef}`,
    `Submission Time: ${opts.submittedAt}`,
    `AI Verification: ${opts.aiSummary}`,
    `Risk Level: ${opts.riskLevel}`,
    '',
    `Review & approve: ${opts.reviewUrl}`,
    '',
    'The screenshot and the full AI report are in the protected dashboard.'
  ].join('\n');
}

export function buildWithdrawalRequestMessage(opts: {
  requestCode: string;
  customerName: string;
  customerId: number;
  amount: number;
  method: string;
  accountNumber: string;
  accountHolder: string;
  submittedAt: string;
  reviewUrl: string;
}): string {
  return [
    'NEW WITHDRAWAL REQUEST',
    '',
    `Customer Name: ${opts.customerName}`,
    `Customer ID: ${opts.customerId}`,
    `Withdrawal Request ID: ${opts.requestCode}`,
    `Amount: PKR ${opts.amount.toLocaleString('en-PK')} (held from wallet)`,
    `Payout Method: ${opts.method}`,
    `Receiving Account: ${opts.accountNumber}`,
    `Account Holder: ${opts.accountHolder}`,
    `Submission Time: ${opts.submittedAt}`,
    '',
    `Review in dashboard: ${opts.reviewUrl}`
  ].join('\n');
}

export function buildDepositApprovedMessage(requestCode: string, amount: number, balance: number): string {
  return [
    'DEPOSIT APPROVED — WALLET CREDITED',
    '',
    `Deposit Request ID: ${requestCode}`,
    `Amount credited: PKR ${amount.toLocaleString('en-PK')}`,
    `Customer balance now: PKR ${balance.toLocaleString('en-PK')}`,
    '',
    'The customer has been notified in-app.'
  ].join('\n');
}

export function buildWithdrawalPaidMessage(requestCode: string, amount: number, reference: string): string {
  return [
    'WITHDRAWAL PAID',
    '',
    `Withdrawal Request ID: ${requestCode}`,
    `Amount paid out: PKR ${amount.toLocaleString('en-PK')}`,
    `Payment reference: ${reference}`,
    '',
    'The wallet ledger and the customer record are updated.'
  ].join('\n');
}

export function buildTopupOrderMessage(opts: {
  requestCode: string;
  customerName: string;
  customerId: number;
  packageName: string;
  diamonds: number;
  amount: number;
  ffUid: string;
  ffNickname: string;
  note: string;
  submittedAt: string;
  reviewUrl: string;
}): string {
  return [
    'NEW DIAMOND TOP-UP ORDER',
    '',
    `Order ID: ${opts.requestCode}`,
    `Customer Name: ${opts.customerName}`,
    `Customer ID: ${opts.customerId}`,
    `Package: ${opts.packageName} — ${opts.diamonds.toLocaleString('en-PK')} diamonds`,
    `Amount Paid: PKR ${opts.amount.toLocaleString('en-PK')} (from wallet balance)`,
    `Free Fire UID: ${opts.ffUid}`,
    `Free Fire Nickname: ${opts.ffNickname}`,
    opts.note ? `Customer Note: ${opts.note}` : null,
    `Submission Time: ${opts.submittedAt}`,
    '',
    `Fulfil in dashboard: ${opts.reviewUrl}`
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
}

/* ------------------------------------------------------------------ */
/* WEBHOOK SIGNATURE VERIFICATION                                      */
/* ------------------------------------------------------------------ */

/**
 * Verify Meta's X-Hub-Signature-256 header against the raw request body.
 * Constant-time comparison. Returns false on any mismatch/malformation.
 */
export function verifyWhatsAppSignature(rawBody: string, signatureHeader: string | null): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return false; // no secret configured -> refuse to trust payloads
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const received = signatureHeader.slice('sha256='.length).trim();
  const expected = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  const a = Buffer.from(received, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
