import { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { getSessionUser, requireAdmin } from '@/lib/auth';
import { chatMessageSchema, firstZodError } from '@/lib/validation';
import { rateLimit } from '@/lib/ratelimit';
import { getAdminStatus, maybeSendOfflineAutoReply, pickAdminSenderId } from '@/lib/chat';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MESSAGE_POLL_LIMIT = 200;

/* ------------------------------------------------------------------ */
/* GET — conversation messages                                         */
/*  - customer: own thread only                                        */
/*  - admin: any thread via ?customerId=                               */
/* Marks incoming messages as read on fetch.                           */
/* ------------------------------------------------------------------ */
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('Authentication required', 401);

    const sp = req.nextUrl.searchParams;
    const after = Math.max(0, Number(sp.get('after') ?? '0') || 0);
    let customerId = user.id;
    let isAdminView = false;

    if (user.role === 'admin') {
      const requested = Number(sp.get('customerId') ?? '');
      if (Number.isInteger(requested) && requested > 0) {
        customerId = requested;
        isAdminView = true;
      }
    } else if (sp.get('customerId')) {
      // Non-admins may never read another user's conversation
      return jsonError('Access denied', 403);
    }

    const target = await query<{ id: number; username: string; email: string; last_active_at: Date | null; is_banned: boolean }>(
      'SELECT id, username, email, last_active_at, is_banned FROM users WHERE id = $1',
      [customerId]
    );
    if (target.rows.length === 0) return jsonError('Customer not found', 404);

    const { rows } = await query(
      `SELECT m.id, m.sender_role, m.sender_id, m.body, m.is_auto_reply,
              m.read_at, m.created_at, u.username AS sender_username
       FROM messages m JOIN users u ON u.id = m.sender_id
       WHERE m.customer_id = $1 AND m.id > $2
       ORDER BY m.created_at ASC, m.id ASC
       LIMIT ${MESSAGE_POLL_LIMIT}`,
      [customerId, after]
    );

    // Mark messages the viewer is allowed to read as read
    const markReadRole = isAdminView ? 'customer' : 'admin';
    await query(
      `UPDATE messages SET read_at = NOW()
       WHERE customer_id = $1 AND sender_role = $2 AND read_at IS NULL`,
      [customerId, markReadRole]
    );

    // For incremental polling: the customer view also needs the current
    // unread count and admin status; admin view needs customer online state.
    const status = await getAdminStatus();
    const unread = await query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM messages
       WHERE customer_id = $1 AND sender_role = $2 AND read_at IS NULL`,
      [customerId, isAdminView ? 'customer' : 'admin']
    );

    const t = target.rows[0];
    return jsonOk({
      messages: rows,
      customer: isAdminView
        ? { id: t.id, username: t.username, email: t.email, lastActiveAt: t.last_active_at, isBanned: t.is_banned }
        : { id: t.id, username: t.username },
      adminOnline: status.online,
      unreadCount: unread.rows[0]?.n ?? 0
    });
  } catch (error) {
    console.error('[chat:GET] error:', error);
    return jsonError('Failed to load messages', 500);
  }
}

/* ------------------------------------------------------------------ */
/* POST — send a message                                               */
/*  - customer: sends to own thread; offline auto-reply when needed    */
/*  - admin: sends to a customer thread via customerId                 */
/* ------------------------------------------------------------------ */
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('Authentication required', 401);

    const limit = await rateLimit(`chat-send:${user.id}`, 30, 60);
    if (!limit.ok) {
      return jsonError('You are sending messages too fast. Please slow down.', 429);
    }

    const body = await readJson(req);
    if (!body) return jsonError('Invalid request body');

    const parsed = chatMessageSchema.safeParse(body);
    if (!parsed.success) return jsonError(firstZodError(parsed.error));

    const isAdmin = user.role === 'admin';
    let customerId: number;

    if (isAdmin) {
      const requested = parsed.data.customerId;
      if (!requested) return jsonError('customerId is required for admin replies');
      const exists = await query("SELECT id FROM users WHERE id = $1 AND role = 'user'", [requested]);
      if (exists.rows.length === 0) return jsonError('Customer not found', 404);
      customerId = requested;
    } else {
      if (parsed.data.customerId) return jsonError('Access denied', 403);
      customerId = user.id;
    }

    // Capture thread state BEFORE inserting so we can decide about the
    // offline auto-reply without counting the message we are about to add.
    let prevLastWasAutoReply = false;
    if (!isAdmin) {
      const prev = await query<{ is_auto_reply: boolean }>(
        `SELECT is_auto_reply FROM messages
         WHERE customer_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`,
        [customerId]
      );
      prevLastWasAutoReply = prev.rows[0]?.is_auto_reply === true;
    }

    await query(
      `INSERT INTO messages (customer_id, sender_role, sender_id, body)
       VALUES ($1, $2, $3, $4)`,
      [customerId, isAdmin ? 'admin' : 'customer', user.id, parsed.data.body]
    );

    if (!isAdmin && !prevLastWasAutoReply) {
      await maybeSendOfflineAutoReply(customerId, (await pickAdminSenderId()) ?? user.id);
      await query('UPDATE users SET last_active_at = NOW() WHERE id = $1', [user.id]);
    }

    return jsonOk({ message: 'Message sent' });
  } catch (error) {
    console.error('[chat:POST] error:', error);
    return jsonError('Failed to send message', 500);
  }
}
