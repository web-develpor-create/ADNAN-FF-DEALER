import { query } from './db';
import { countActiveAdminSessions } from './auth';
import { getSettings } from './settings';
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

export type ChatNotificationKind = 'sell_request' | 'buy_request';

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

/**
 * Insert an automated admin notification into a customer's thread.
 * Returns true when inserted, false when it already existed (duplicate
 * suppressed by the unique index). Safe inside a transaction.
 */
export async function insertChatNotification(
  qf: QueryFn,
  opts: {
    customerId: number;
    adminSenderId: number;
    kind: ChatNotificationKind;
    listingId: number;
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
