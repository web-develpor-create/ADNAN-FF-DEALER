import { query } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { diamondPackageCreateSchema, firstZodError } from '@/lib/validation';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/* GET  /api/admin/topup-packages — full package list (admin view)     */
/* POST /api/admin/topup-packages — create a diamond package           */
/* Packages are the real catalog: customers can only order ACTIVE      */
/* packages, and orders are paid from the wallet at the package price. */
/* ------------------------------------------------------------------ */
export async function GET() {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const { rows } = await query<{
      id: number;
      name: string;
      diamonds: number;
      price: number;
      active: boolean;
      sort_order: number;
      created_at: Date;
      orders_total: number;
      orders_pending: number;
    }>(
      `SELECT p.id, p.name, p.diamonds, p.price, p.active, p.sort_order, p.created_at,
              COUNT(o.id)::int AS orders_total,
              COUNT(o.id) FILTER (WHERE o.status = 'pending')::int AS orders_pending
       FROM diamond_packages p
       LEFT JOIN topup_orders o ON o.package_id = p.id
       GROUP BY p.id
       ORDER BY p.sort_order ASC, p.created_at DESC LIMIT 200`
    );
    return jsonOk({ packages: rows });
  } catch (error) {
    console.error('[admin:topup-packages:GET] error:', error);
    return jsonError('Failed to load diamond packages', 500);
  }
}

export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const raw = await readJson(req);
    if (!raw) return jsonError('Invalid request body', 400);
    const parsed = diamondPackageCreateSchema.safeParse(raw);
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
    const { name, diamonds, price, sort_order } = parsed.data;

    const created = await query<{ id: number }>(
      `INSERT INTO diamond_packages (name, diamonds, price, sort_order, created_by)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [name, diamonds, price, sort_order ?? 0, admin.id]
    );
    return jsonOk({ id: created.rows[0].id, message: 'Diamond package created' }, 201);
  } catch (error) {
    console.error('[admin:topup-packages:POST] error:', error);
    return jsonError('Failed to create the diamond package', 500);
  }
}
