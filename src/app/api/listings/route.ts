import { NextRequest, NextResponse } from 'next/server';
import { query, withTransaction, isUniqueViolation } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { listingCreateSchema, firstZodError } from '@/lib/validation';
import { rateLimit, clientIp } from '@/lib/ratelimit';
import { validateUploadedImage, MAX_IMAGES_PER_LISTING, generatePublicListingId } from '@/lib/images';
import { buildSellNotificationBody, insertChatNotification } from '@/lib/chat';
import { jsonOk, jsonError } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PAGE_SIZE_DEFAULT = 24;
const PAGE_SIZE_MAX = 60;

/* ------------------------------------------------------------------ */
/* GET /api/listings — browse, search, filter (public)                 */
/* ------------------------------------------------------------------ */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const q = (sp.get('q') ?? '').trim().slice(0, 80);
    const type = sp.get('type');
    const minPrice = Number(sp.get('minPrice') ?? '');
    const maxPrice = Number(sp.get('maxPrice') ?? '');
    const minLevel = Number(sp.get('minLevel') ?? '');
    const rank = sp.get('rank');
    const sort = sp.get('sort') ?? 'newest';
    const page = Math.max(1, Number(sp.get('page') ?? '1') || 1);
    const pageSize = Math.min(
      PAGE_SIZE_MAX,
      Math.max(1, Number(sp.get('pageSize') ?? String(PAGE_SIZE_DEFAULT)) || PAGE_SIZE_DEFAULT)
    );

    const conditions: string[] = ["l.status = 'published'"];
    const params: unknown[] = [];
    const add = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (q.length > 0) {
      const idx = add(`%${q}%`);
      conditions.push(`(l.title ILIKE ${idx} OR l.description ILIKE ${idx})`);
    }
    if (type === 'buy' || type === 'sell') {
      conditions.push(`l.listing_type = ${add(type)}`);
    }
    if (Number.isFinite(minPrice) && minPrice > 0) {
      conditions.push(`l.price >= ${add(minPrice)}`);
    }
    if (Number.isFinite(maxPrice) && maxPrice > 0) {
      conditions.push(`l.price <= ${add(maxPrice)}`);
    }
    if (Number.isFinite(minLevel) && minLevel > 0) {
      conditions.push(`l.account_level >= ${add(minLevel)}`);
    }
    if (
      rank &&
      ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Mythic', 'Heroic', 'Grandmaster'].includes(rank)
    ) {
      conditions.push(`l.rank = ${add(rank)}`);
    }

    const orderBy = {
      newest: 'l.created_at DESC',
      'price-asc': 'l.price ASC',
      'price-desc': 'l.price DESC',
      'level-desc': 'l.account_level DESC'
    }[sort] ?? 'l.created_at DESC';

    const where = conditions.join(' AND ');

    const countResult = await query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM listings l WHERE ${where}`,
      params
    );
    const total = countResult.rows[0].n;

    params.push(pageSize);
    params.push((page - 1) * pageSize);
    const limitIdx = `$${params.length - 1}`;
    const offsetIdx = `$${params.length}`;

    const { rows } = await query(
      `SELECT l.id, l.public_id, l.listing_type, l.title, l.price, l.account_level,
              l.rank, l.status, l.views, l.created_at,
              u.username AS seller_username,
              (SELECT li.id FROM listing_images li
                WHERE li.listing_id = l.id ORDER BY li.sort_order ASC, li.id ASC LIMIT 1) AS cover_image_id,
              (SELECT COUNT(*)::int FROM listing_images li WHERE li.listing_id = l.id) AS image_count
       FROM listings l
       JOIN users u ON u.id = l.user_id
       WHERE ${where}
       ORDER BY ${orderBy}
       LIMIT ${limitIdx} OFFSET ${offsetIdx}`,
      params
    );

    return jsonOk({
      listings: rows,
      total,
      page,
      pageSize,
      pages: Math.max(1, Math.ceil(total / pageSize))
    });
  } catch (error) {
    console.error('[listings:GET] error:', error);
    return jsonError('Failed to load listings', 500);
  }
}

/* ------------------------------------------------------------------ */
/* POST /api/listings — submit listing with screenshots (multipart)    */
/* Valid submissions are published automatically.                      */
/* ------------------------------------------------------------------ */
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to submit a listing', 401);

    const limit = await rateLimit(`listing-create:${user.id}`, 10, 3600);
    if (!limit.ok) {
      return jsonError(
        `Submission limit reached. Please try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.`,
        429
      );
    }

    const form = await req.formData();

    const parsed = listingCreateSchema.safeParse({
      listing_type: form.get('listing_type'),
      title: form.get('title'),
      price: form.get('price'),
      account_level: form.get('account_level'),
      rank: form.get('rank'),
      description: form.get('description')
    });
    if (!parsed.success) return jsonError(firstZodError(parsed.error));

    const files = form.getAll('images').filter((f): f is File => f instanceof File);
    if (files.length === 0) {
      return jsonError('Please upload at least one screenshot');
    }
    if (files.length > MAX_IMAGES_PER_LISTING) {
      return jsonError(`You can upload up to ${MAX_IMAGES_PER_LISTING} screenshots`);
    }

    // Validate every image server-side (magic bytes + size)
    const buffers: { buffer: Buffer; mime: string }[] = [];
    for (const file of files) {
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const validation = validateUploadedImage(buffer);
      if (!validation.ok || !validation.mime) {
        return jsonError(validation.error ?? 'Invalid image file', 400);
      }
      buffers.push({ buffer, mime: validation.mime });
    }

    const data = parsed.data;

    // Insert listing + images atomically; publish immediately.
    // For SELL listings, an automated notification is appended to the
    // listing owner's existing admin chat IN THE SAME TRANSACTION —
    // publication and notification either both happen or neither does.
    const listing = await withTransaction(async (client) => {
      let publicId = generatePublicListingId();
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          const result = await client.query<{ id: number; public_id: string }>(
            `INSERT INTO listings
               (public_id, user_id, listing_type, title, price, account_level, rank, description, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'published')
             RETURNING id, public_id`,
            [publicId, user.id, data.listing_type, data.title, data.price, data.account_level, data.rank, data.description]
          );
          const created = result.rows[0];

          for (let i = 0; i < buffers.length; i++) {
            await client.query(
              `INSERT INTO listing_images (listing_id, mime_type, byte_size, data, sort_order)
               VALUES ($1, $2, $3, $4, $5)`,
              [created.id, buffers[i].mime, buffers[i].buffer.length, buffers[i].buffer, i]
            );
          }

          // Automated SELL notification → admin, in the owner's chat thread.
          // Only for customer-published SELL listings; the unique partial
          // index guarantees exactly one notification per listing.
          if (data.listing_type === 'sell' && user.role !== 'admin') {
            const admin = await client.query<{ id: number }>(
              "SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1"
            );
            const adminSenderId = admin.rows[0]?.id;
            if (adminSenderId) {
              await insertChatNotification(client, {
                customerId: user.id,
                adminSenderId,
                kind: 'sell_request',
                listingId: created.id,
                body: buildSellNotificationBody(
                  { id: user.id, username: user.username },
                  { public_id: created.public_id }
                )
              });
            }
          }

          return created;
        } catch (error) {
          if (isUniqueViolation(error) && attempt < 4) {
            publicId = generatePublicListingId();
            continue;
          }
          throw error;
        }
      }
      throw new Error('Could not generate a unique listing ID');
    });

    return NextResponse.json(
      {
        ok: true,
        message: 'Your listing has been published successfully.',
        listing: { id: listing.id, public_id: listing.public_id }
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('[listings:POST] error:', error);
    return jsonError('Failed to publish listing. Please try again.', 500);
  }
}
