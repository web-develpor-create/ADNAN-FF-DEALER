import { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { paymentCreateSchema, paymentUpdateSchema, firstZodError } from '@/lib/validation';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* GET /api/admin/payments — payment records (admin only) */
export async function GET(_req: NextRequest) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const { rows } = await query(
      `SELECT p.id, p.listing_id, p.buyer_name, p.seller_name, p.amount, p.method,
              p.status, p.notes, p.created_at,
              l.public_id AS listing_public_id, l.title AS listing_title
       FROM payments p
       LEFT JOIN listings l ON l.id = p.listing_id
       ORDER BY p.created_at DESC
       LIMIT 500`
    );

    return jsonOk({ payments: rows });
  } catch (error) {
    console.error('[admin:payments:GET] error:', error);
    return jsonError('Failed to load payments', 500);
  }
}

/* POST /api/admin/payments — record a real deal (admin only) */
export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const body = await readJson(req);
    if (!body) return jsonError('Invalid request body');

    const parsed = paymentCreateSchema.safeParse(body);
    if (!parsed.success) return jsonError(firstZodError(parsed.error));
    const data = parsed.data;

    if (data.listingId) {
      const exists = await query('SELECT id FROM listings WHERE id = $1', [data.listingId]);
      if (exists.rows.length === 0) return jsonError('Listing not found', 404);
    }

    const inserted = await query<{ id: number }>(
      `INSERT INTO payments (listing_id, buyer_name, seller_name, amount, method, status, notes, recorded_by)
       VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7)
       RETURNING id`,
      [
        data.listingId ?? null,
        data.buyerName,
        data.sellerName,
        data.amount,
        data.method,
        data.notes || null,
        admin.id
      ]
    );

    return jsonOk({ id: inserted.rows[0].id, message: 'Payment recorded' }, 201);
  } catch (error) {
    console.error('[admin:payments:POST] error:', error);
    return jsonError('Failed to record payment', 500);
  }
}

/* PATCH /api/admin/payments — update status / amount / notes (admin only) */
export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const body = await readJson(req);
    if (!body) return jsonError('Invalid request body');

    const paymentId = Number(body.paymentId);
    if (!Number.isInteger(paymentId) || paymentId <= 0) return jsonError('Invalid paymentId');

    const parsed = paymentUpdateSchema.safeParse({
      status: body.status,
      notes: body.notes,
      amount: body.amount
    });
    if (!parsed.success) return jsonError(firstZodError(parsed.error));
    const data = parsed.data;

    const exists = await query('SELECT id FROM payments WHERE id = $1', [paymentId]);
    if (exists.rows.length === 0) return jsonError('Payment record not found', 404);

    await query(
      `UPDATE payments SET
         status = COALESCE($1, status),
         notes = COALESCE($2, notes),
         amount = COALESCE($3, amount)
       WHERE id = $4`,
      [data.status ?? null, data.notes ?? null, data.amount ?? null, paymentId]
    );

    return jsonOk({ message: 'Payment updated' });
  } catch (error) {
    console.error('[admin:payments:PATCH] error:', error);
    return jsonError('Failed to update payment', 500);
  }
}

/* DELETE /api/admin/payments — remove a record (admin only) */
export async function DELETE(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const paymentId = Number(req.nextUrl.searchParams.get('paymentId') ?? '');
    if (!Number.isInteger(paymentId) || paymentId <= 0) return jsonError('Invalid paymentId');

    await query('DELETE FROM payments WHERE id = $1', [paymentId]);
    return jsonOk({ message: 'Payment record deleted' });
  } catch (error) {
    console.error('[admin:payments:DELETE] error:', error);
    return jsonError('Failed to delete payment record', 500);
  }
}
