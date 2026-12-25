import { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* GET /api/admin/reports — listing reports queue (admin only) */
export async function GET(_req: NextRequest) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const { rows } = await query(
      `SELECT r.id, r.reason, r.details, r.status, r.created_at,
              r.listing_id, l.public_id AS listing_public_id, l.title AS listing_title,
              l.status AS listing_status,
              u.username AS reporter_username
       FROM reports r
       LEFT JOIN listings l ON l.id = r.listing_id
       LEFT JOIN users u ON u.id = r.reporter_id
       ORDER BY r.created_at DESC
       LIMIT 300`
    );

    return jsonOk({ reports: rows });
  } catch (error) {
    console.error('[admin:reports:GET] error:', error);
    return jsonError('Failed to load reports', 500);
  }
}

/* PATCH /api/admin/reports — resolve / dismiss / reopen (admin only) */
export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const body = await readJson(req);
    if (!body) return jsonError('Invalid request body');

    const reportId = Number(body.reportId);
    const status = body.status;
    if (!Number.isInteger(reportId) || reportId <= 0) return jsonError('Invalid reportId');
    if (status !== 'open' && status !== 'resolved' && status !== 'dismissed') {
      return jsonError('Invalid status');
    }

    await query('UPDATE reports SET status = $1 WHERE id = $2', [status, reportId]);
    return jsonOk({ message: 'Report updated' });
  } catch (error) {
    console.error('[admin:reports:PATCH] error:', error);
    return jsonError('Failed to update report', 500);
  }
}
