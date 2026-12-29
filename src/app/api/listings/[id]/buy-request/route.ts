import { NextRequest } from 'next/server';
import { query, withTransaction } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import {
  buildBuyNotificationBody,
  insertChatNotification
} from '@/lib/chat';
import { jsonOk, jsonError } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/* ------------------------------------------------------------------ */
/* POST /api/listings/[id]/buy-request                                 */
/* Customer initiates the Buy ID process on a published SELL listing.  */
/* Server-side only: inserts an automated BUY notification into the    */
/* customer's existing admin chat thread (kind = 'buy_request').       */
/*  - Requires an authenticated customer (admins cannot buy).          */
/*  - Rate limited, listing validated (exists, published, for-sale,    */
/*    not the customer's own).                                         */
/*  - Exactly ONE notification per customer + listing: a partial       */
/*    UNIQUE index suppresses duplicates; repeat clicks are idempotent */
/*    and return { duplicate: true } without inserting again.          */
/*  - Customers can never forge this: sender_role='admin' rows are     */
/*    only written by server code, never by the chat POST endpoint.    */
/* ------------------------------------------------------------------ */
export async function POST(_req: NextRequest, ctx: Ctx) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to buy an ID', 401);
    if (user.role === 'admin') {
      return jsonError('Admins do not initiate buy requests', 403);
    }

    const limit = await rateLimit(`buy-request:${user.id}`, 10, 3600);
    if (!limit.ok) {
      return jsonError('Too many buy requests. Please try again later.', 429);
    }

    const { id } = await ctx.params;
    const isNumeric = /^\d+$/.test(id);
    const listings = await query<{
      id: number;
      public_id: string;
      title: string;
      price: number;
      account_level: number;
      rank: string;
      status: string;
      listing_type: string;
      user_id: number;
    }>(
      `SELECT id, public_id, title, price, account_level, rank, status, listing_type, user_id
       FROM listings WHERE ${isNumeric ? 'id = $1' : 'public_id = $1'} LIMIT 1`,
      [isNumeric ? Number(id) : id]
    );
    const listing = listings.rows[0];
    if (!listing || listing.status === 'removed') return jsonError('Listing not found', 404);

    if (listing.listing_type !== 'sell') {
      return jsonError('Buy requests apply to IDs listed for sale', 400);
    }
    if (listing.status !== 'published') {
      return jsonError('This listing is no longer available', 400);
    }
    if (listing.user_id === user.id) {
      return jsonError('You cannot buy your own listing', 400);
    }

    const body = buildBuyNotificationBody(
      { id: user.id, username: user.username },
      {
        public_id: listing.public_id,
        title: listing.title,
        price: listing.price,
        account_level: listing.account_level,
        rank: listing.rank
      }
    );

    // Admin sender id resolved inside the same transaction as the insert so
    // the notification is atomic and never references a missing admin.
    const inserted = await withTransaction(async (tx) => {
      const admin = await tx.query<{ id: number }>(
        "SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1"
      );
      const adminSenderId = admin.rows[0]?.id;
      if (!adminSenderId) return false; // no admin configured — nothing to notify
      return insertChatNotification(tx, {
        customerId: user.id,
        adminSenderId,
        kind: 'buy_request',
        listingId: listing.id,
        body
      });
    });

    return jsonOk({
      message: inserted
        ? 'Buy request sent — the admin has been notified in your chat.'
        : 'Your buy request for this listing was already sent to the admin.',
      duplicate: !inserted
    });
  } catch (error) {
    console.error('[listings:buy-request] error:', error);
    return jsonError('Failed to send the buy request', 500);
  }
}
