import { query } from './db';
import { countActiveAdminSessions } from './auth';
import { getSettings } from './settings';
import { METHOD_LABEL } from './format';
import type { PoolClient } from 'pg';

export interface AdminStatus {
  online: boolean;
}

/**
 * Admin is ONLINE only when:
 *  - the admin_online setting is enabled, AND
 *  - an admin session has been active within the heartbeat window.
 */
export async function getAdminStatus(): Promise<AdminStatus> {
  const settings = await getSettings();
  if (settings.admin_online !== 'true') return { online: false };
  const activeAdmins = await countActiveAdminSessions();
  return { online: activeAdmins > 0 };
}

/**
 * Insert the offline auto-reply for a customer thread.
 * Only inserted when the newest message of the thread is not already
 * an unanswered auto-reply (prevents duplicate notices on repeat messages).
 */
export async function maybeSendOfflineAutoReply(
  customerId: number,
  adminSenderId: number
): Promise<void> {
  const status = await getAdminStatus();
  if (status.online) return;

  const settings = await getSettings();

  const { rows } = await query<{ is_auto_reply: boolean; sender_role: string }>(
    `SELECT is_auto_reply, sender_role FROM messages
     WHERE customer_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`,
    [customerId]
  );

  const last = rows[0];
  if (last && last.is_auto_reply && last.sender_role === 'admin') {
    // Auto-reply is already the latest message; do not spam duplicates.
    return;
  }

  await query(
    `INSERT INTO messages (customer_id, sender_role, sender_id, body, is_auto_reply)
     VALUES ($1, 'admin', $2, $3, TRUE)`,
    [customerId, adminSenderId, settings.offline_autoreply]
  );
}

export async function pickAdminSenderId(): Promise<number | null> {
  const { rows } = await query<{ id: number }>(
    "SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1"
  );
  return rows[0]?.id ?? null;
}

/* ------------------------------------------------------------------ */
/* AUTOMATED CHAT NOTIFICATIONS                                        */
/* System notifications live in the SAME messages table (no separate   */
/* chat system). kind is 'sell_request' | 'buy_request', listing_id    */
/* links the notification to the listing. A partial UNIQUE index on    */
/* (customer_id, kind, listing_id) makes duplicate notifications for   */
/* the same listing impossible even under concurrent requests.         */
/* Notifications are receipts of the customer's own action, so they    */
/* are stored already-read (read_at = NOW()) and never inflate the     */
/* customer's unread badge or the admin's inbox counters.              */
/* ------------------------------------------------------------------ */

export type ChatNotificationKind = 'sell_request' | 'buy_request' | 'wallet_topup' | 'wallet_withdrawal' | 'topup_order';

/** Any query runner with a pg-compatible query(): the pool client or an open transaction. */
type QueryFn = Pick<PoolClient, 'query'>;

export function buildSellNotificationBody(customer: { id: number; username: string }, listing: { public_id: string }): string {
  return [
    'NEW ID SELL REQUEST!',
    '',
    'A customer wants to sell a Free Fire ID.',
    '',
    `Customer Name: ${customer.username}`,
    `Customer ID: ${customer.id}`,
    `Listing ID: ${listing.public_id}`,
    'Status: Published',
    '',
    "Please check the customer's conversation."
  ].join('\n');
}

export function buildBuyNotificationBody(
  customer: { id: number; username: string },
  listing: { public_id: string; title: string; price: number; account_level: number; rank: string }
): string {
  return [
    'NEW ID BUY REQUEST!',
    '',
    'A customer wants to purchase a Free Fire ID.',
    '',
    `Customer Name: ${customer.username}`,
    `Customer ID: ${customer.id}`,
    `Listing ID: ${listing.public_id}`,
    `Listing Details: ${listing.title} — PKR ${listing.price.toLocaleString('en-PK')} · Level ${listing.account_level} · ${listing.rank}`,
    '',
    'Please contact this customer.'
  ].join('\n');
}

export function buildDepositNotificationBody(
  customer: { id: number; username: string },
  deposit: {
    requestCode: string;
    amount: number;
    method: string;
    senderName: string;
    trxRef: string;
    aiSummary: string;
  }
): string {
  return [
    'NEW DEPOSIT REQUEST!',
    '',
    `Request ID: ${deposit.requestCode}`,
    `Customer Name: ${deposit.senderName} (@${customer.username} #${customer.id})`,
    `Amount: PKR ${deposit.amount.toLocaleString('en-PK')}`,
    `Method: ${METHOD_LABEL[deposit.method] ?? deposit.method}`,
    `Transaction reference: ${deposit.trxRef}`,
    `Evidence: original payment screenshot attached to this request`,
    `AI verification: ${deposit.aiSummary}`,
    '',
    'Open Admin Dashboard > Wallet to review the screenshot and the AI report,',
    'verify the payment against the receiving account, then approve or reject.',
    'Nothing is credited automatically.'
  ].join('\n');
}

export function buildWithdrawalNotificationBody(
  customer: { id: number; username: string },
  withdrawal: {
    requestCode: string;
    amount: number;
    method: string;
    accountNumber: string;
    accountHolder: string;
  }
): string {
  return [
    'NEW WITHDRAWAL REQUEST!',
    '',
    `Request ID: ${withdrawal.requestCode}`,
    `Customer Name: ${customer.username}`,
    `Customer ID: ${customer.id}`,
    `Amount: PKR ${withdrawal.amount.toLocaleString('en-PK')} (HELD from the wallet)`,
    `Payout Method: ${METHOD_LABEL[withdrawal.method] ?? withdrawal.method}`,
    `Receiving Account: ${withdrawal.accountNumber}`,
    `Account Holder: ${withdrawal.accountHolder}`,
    '',
    'After the manual payout, mark the request PAID in Admin Dashboard > Wallet',
    'with the payment reference. Rejection releases the held amount.'
  ].join('\n');
}

export function buildTopupOrderNotificationBody(
  customer: { id: number; username: string },
  order: {
    requestCode: string;
    packageName: string;
    diamonds: number;
    price: number;
    ffUid: string;
    ffNickname: string;
    note: string;
  }
): string {
  return [
    'NEW DIAMOND TOP-UP ORDER!',
    '',
    `Order ID: ${order.requestCode}`,
    `Customer Name: ${customer.username}`,
    `Customer ID: ${customer.id}`,
    `Package: ${order.packageName} — ${order.diamonds.toLocaleString('en-PK')} diamonds`,
    `Amount Paid: PKR ${order.price.toLocaleString('en-PK')} (from wallet balance)`,
    `Free Fire UID: ${order.ffUid}`,
    `Free Fire Nickname: ${order.ffNickname}`,
    order.note ? `Customer Note: ${order.note}` : null,
    '',
    'Top up the diamonds on the UID above, then mark the order COMPLETED',
    'in Dashboard > Diamond Top-Ups. Rejecting refunds the customer automatically.'
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
}

/**
 * Insert an automated admin notification into a customer's thread.
 * listingId may be null for non-listing notifications (e.g. wallet top-up
 * requests and diamond top-up orders) — those rows fall outside the partial
 * unique index, so every request produces its own notification and dedupe
 * is guaranteed by the one-request-one-insert API flow itself.
 * Returns true when inserted, false when it already existed (duplicate
 * suppressed by the unique index). Safe inside a transaction.
 */
export async function insertChatNotification(
  qf: QueryFn,
  opts: {
    customerId: number;
    adminSenderId: number;
    kind: ChatNotificationKind;
    listingId: number | null;
    body: string;
  }
): Promise<boolean> {
  const result = await qf.query(
    `INSERT INTO messages
       (customer_id, sender_role, sender_id, body, is_auto_reply, read_at, kind, listing_id)
     VALUES ($1, 'admin', $2, $3, FALSE, NOW(), $4, $5)
     ON CONFLICT (customer_id, kind, listing_id) WHERE kind IS NOT NULL AND listing_id IS NOT NULL
     DO NOTHING`,
    [opts.customerId, opts.adminSenderId, opts.body, opts.kind, opts.listingId]
  );
  return (result.rowCount ?? 0) > 0;
}

/**
 * Insert a visible admin message into a customer's thread (used for wallet
 * top-up verify/reject outcomes). Unlike system notifications this is a
 * normal message: it intentionally counts towards the customer's unread
 * badge so the customer notices the decision.
 */
export async function insertAdminThreadMessage(
  qf: QueryFn,
  opts: { customerId: number; adminSenderId: number; body: string }
): Promise<void> {
  await qf.query(
    `INSERT INTO messages (customer_id, sender_role, sender_id, body, is_auto_reply)
     VALUES ($1, 'admin', $2, $3, FALSE)`,
    [opts.customerId, opts.adminSenderId, opts.body]
  );
}
