import { NextRequest } from 'next/server';
import { query, withTransaction } from '@/lib/db';
import { getSessionUser, requireAdmin } from '@/lib/auth';
import { chatMessageSchema, firstZodError } from '@/lib/validation';
import { rateLimit } from '@/lib/ratelimit';
import { getAdminStatus, maybeSendOfflineAutoReply, pickAdminSenderId } from '@/lib/chat';
import {
  validateChatAttachment,
  generateStoredName,
  sanitizeOriginalName,
  sha256Hex,
  MAX_REQUEST_BYTES
} from '@/lib/chat-images';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MESSAGE_POLL_LIMIT = 200;

/* ------------------------------------------------------------------ */
/* GET — conversation messages                                         */
/*  - customer: own thread only                                        */
/*  - admin: any thread via ?customerId=                               */
/*  - payment-screenshot metadata (status, reason, linked listing)     */
/*    is embedded per message; bytes are NEVER included here.          */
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
              m.kind,
              m.read_at, m.created_at, u.username AS sender_username,
              ca.id AS attachment_id, ca.mime_type AS attachment_mime,
              ca.byte_size AS attachment_size, ca.original_name AS attachment_name,
              ca.created_at AS attachment_at,
              pv.status AS payment_status, pv.reason AS payment_reason,
              pv.decided_at AS payment_decided_at,
              l.public_id AS listing_public_id, l.title AS listing_title,
              l.price AS listing_price
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       LEFT JOIN chat_attachments ca ON ca.id = m.attachment_id
       LEFT JOIN payment_verifications pv ON pv.attachment_id = ca.id
       LEFT JOIN listings l ON l.id = ca.listing_id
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
/*  - JSON body: text message (existing behavior, unchanged)           */
/*  - multipart/form-data: customer payment-screenshot message         */
/*      image      — required file (JPG/JPEG/PNG/WebP, <= 5 MB)        */
/*      body       — optional caption                                  */
/*      listingRef — optional listing public_id (e.g. FF-A7X3K9)       */
/*  - admin: replies to a customer thread via customerId (text only)   */
/* Upload creates a pending payment verification + audit log entry.    */
/* ------------------------------------------------------------------ */
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('Authentication required', 401);

    const contentType = req.headers.get('content-type') ?? '';
    const isMultipart = contentType.startsWith('multipart/form-data');

    // Early body-size rejection before parsing (multipart margin includes
    // boundary/headers overhead on top of the 5 MB file limit).
    const contentLength = Number(req.headers.get('content-length') ?? '0');
    if (isMultipart && contentLength > MAX_REQUEST_BYTES) {
      return jsonError('Screenshot exceeds the 5 MB size limit', 413);
    }

    const isAdmin = user.role === 'admin';
    let body = '';
    let customerId: number;
    let imageBuffer: Buffer | null = null;
    let originalName: string | null = null;
    let listingRefRaw: string | null = null;

    if (isMultipart) {
      // Payment screenshots are customer-submitted proof — admins do not
      // upload through this path (they verify instead).
      if (isAdmin) {
        return jsonError('Admins verify payments; only customers upload screenshots', 403);
      }
      customerId = user.id;

      const limit = await rateLimit(`chat-upload:${user.id}`, 15, 60);
      if (!limit.ok) {
        return jsonError('Too many uploads. Please wait a moment and try again.', 429);
      }

      let form: FormData;
      try {
        form = await req.formData();
      } catch {
        return jsonError('Invalid upload. Please try again.', 400);
      }

      const file = form.get('image');
      if (file === null || typeof file === 'string') {
        return jsonError('Please attach a screenshot image', 400);
      }
      imageBuffer = Buffer.from(await file.arrayBuffer());
      originalName = sanitizeOriginalName(file.name);

      const caption = form.get('body');
      body = typeof caption === 'string' ? caption.trim().slice(0, 2000) : '';

      const ref = form.get('listingRef');
      listingRefRaw = typeof ref === 'string' ? ref.trim().toUpperCase().slice(0, 40) : null;
    } else {
      const parsedBody = await readJson(req);
      if (!parsedBody) return jsonError('Invalid request body');

      const parsed = chatMessageSchema.safeParse(parsedBody);
      if (!parsed.success) return jsonError(firstZodError(parsed.error));

      body = parsed.data.body;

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
    }

    if (!isAdmin && !imageBuffer) {
      const limit = await rateLimit(`chat-send:${user.id}`, 30, 60);
      if (!limit.ok) {
        return jsonError('You are sending messages too fast. Please slow down.', 429);
      }
    }

    if (!imageBuffer && body.length === 0) {
      return jsonError('Message cannot be empty');
    }

    // Optional listing link — validated against real listings only.
    let listingId: number | null = null;
    if (listingRefRaw) {
      const listing = await query<{ id: number }>(
        'SELECT id FROM listings WHERE UPPER(public_id) = $1 LIMIT 1',
        [listingRefRaw]
      );
      if (listing.rows.length === 0) {
        return jsonError(`No listing found with ID ${listingRefRaw}`);
      }
      listingId = listing.rows[0].id;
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

    let messageId = 0;
    let attachmentId: number | null = null;

    await withTransaction(async (tx) => {
      if (imageBuffer) {
        const validation = validateChatAttachment(imageBuffer);
        if (!validation.ok || !validation.mime) {
          // Abort the transaction with a client-facing error
          throw Object.assign(new Error(validation.error ?? 'Invalid screenshot'), {
            clientStatus: validation.error === 'Screenshot exceeds the 5 MB size limit' ? 413 : 400
          });
        }

        const storedName = generateStoredName(validation.mime);
        const inserted = await tx.query<{ id: number }>(
          `INSERT INTO chat_attachments
             (customer_id, listing_id, mime_type, byte_size, original_name, stored_name, sha256)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id`,
          [customerId, listingId, validation.mime, imageBuffer.byteLength, originalName, storedName, sha256Hex(imageBuffer)]
        );
        attachmentId = inserted.rows[0].id;

        await tx.query('INSERT INTO chat_attachment_data (attachment_id, data) VALUES ($1, $2)', [
          attachmentId,
          imageBuffer
        ]);

        // Verification starts as explicit PENDING — an upload never marks
        // a payment as successful; only an admin decision can change it.
        await tx.query('INSERT INTO payment_verifications (attachment_id) VALUES ($1)', [attachmentId]);
        await tx.query(
          `INSERT INTO payment_audit_log (attachment_id, action, from_status, to_status, actor_id, detail)
           VALUES ($1, 'uploaded', NULL, 'pending', $2, $3)`,
          [attachmentId, user.id, originalName]
        );
      }

      const sent = await tx.query<{ id: number }>(
        `INSERT INTO messages (customer_id, sender_role, sender_id, body, attachment_id)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [customerId, isAdmin ? 'admin' : 'customer', user.id, body, attachmentId]
      );
      messageId = sent.rows[0].id;

      if (attachmentId !== null) {
        await tx.query('UPDATE chat_attachments SET message_id = $1 WHERE id = $2', [messageId, attachmentId]);
      }
    });

    if (!isAdmin && !prevLastWasAutoReply) {
      await maybeSendOfflineAutoReply(customerId, (await pickAdminSenderId()) ?? user.id);
      await query('UPDATE users SET last_active_at = NOW() WHERE id = $1', [user.id]);
    }

    return jsonOk({
      message: 'Message sent',
      messageId,
      attachmentId,
      paymentStatus: attachmentId !== null ? 'pending' : undefined
    });
  } catch (error) {
    const status = (error as { clientStatus?: number }).clientStatus;
    if (status === 400 || status === 413) {
      return jsonError((error as Error).message, status);
    }
    console.error('[chat:POST] error:', error);
    return jsonError('Failed to send message', 500);
  }
}
