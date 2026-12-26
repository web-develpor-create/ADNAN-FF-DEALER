import { query } from './db';
import { countActiveAdminSessions } from './auth';
import { getSettings } from './settings';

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
