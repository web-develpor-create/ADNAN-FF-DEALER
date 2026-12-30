import { query } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { jsonError } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/* ------------------------------------------------------------------ */
/* GET /api/admin/wallet/deposits/[id]/screenshot                       */
/* ADMIN-ONLY original deposit evidence. Bytes live in PostgreSQL;      */
/* served with no-store + private caching, generic filename. Customers  */
/* can never fetch another user's evidence: requireAdmin() gates it.    */
/* ------------------------------------------------------------------ */
export async function GET(_req: Request, ctx: Ctx) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const { id } = await ctx.params;
    const depositId = Number(id);
    if (!/^\d+$/.test(id) || !Number.isInteger(depositId) || depositId <= 0) {
      return jsonError('Invalid deposit request id', 400);
    }

    const { rows } = await query<{ mime_type: string; data: Buffer }>(
      `SELECT s.mime_type, d.data
       FROM wallet_topups t
       JOIN wallet_deposit_screenshots s ON s.id = t.screenshot_id
       JOIN wallet_deposit_screenshot_data d ON d.screenshot_id = s.id
       WHERE t.id = $1 LIMIT 1`,
      [depositId]
    );
    if (rows.length === 0) return jsonError('No screenshot attached to this deposit', 404);

    const bytes = Buffer.from(rows[0].data);
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'content-type': rows[0].mime_type,
        'content-length': String(bytes.length),
        'cache-control': 'private, no-store',
        'content-disposition': 'inline; filename="deposit-evidence"',
        'x-content-type-options': 'nosniff'
      }
    });
  } catch (error) {
    console.error('[admin:wallet:deposit:screenshot] error:', error);
    return jsonError('Failed to load the screenshot', 500);
  }
}
