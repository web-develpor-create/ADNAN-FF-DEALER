import { redirect } from 'next/navigation';
import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { getWalletSummary } from '@/lib/wallet';
import { formatPKR, formatDateTime } from '@/lib/format';
import TopupOrderForm from '@/components/TopupOrderForm';
import AdminTopupPanel from '@/components/AdminTopupPanel';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Diamond Top-Up' };

const STATUS_BADGE: Record<string, string> = {
  pending: 'bg-amber-500/12 text-amber-500',
  completed: 'bg-emerald-500/12 text-emerald-500',
  rejected: 'bg-red-500/12 text-red-500'
};

/**
 * Role-aware Diamond Top-Up page:
 *  - customers order REAL admin-configured packages, paid instantly from
 *    their own wallet balance (single transaction, no negative balance)
 *  - admins fulfil the orders (complete after the real in-game delivery,
 *    or reject with an automatic wallet refund) and manage the catalog
 */
export default async function TopupPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/dashboard/topup');

  if (user.role === 'admin') {
    const [orders, packages] = await Promise.all([
      query<{
        id: number;
        request_code: string;
        username: string;
        package_name: string;
        diamonds: number;
        price: number;
        ff_uid: string;
        ff_nickname: string | null;
        note: string | null;
        status: string;
        admin_note: string | null;
        created_at: Date;
      }>(
        `SELECT o.id, o.request_code, u.username, o.package_name, o.diamonds, o.price,
                o.ff_uid, o.ff_nickname, o.note, o.status, o.admin_note, o.created_at
         FROM topup_orders o JOIN users u ON u.id = o.user_id
         ORDER BY (o.status = 'pending') DESC, o.created_at DESC, o.id DESC LIMIT 200`
      ),
      query<{
        id: number;
        name: string;
        diamonds: number;
        price: number;
        active: boolean;
        orders_total: number;
      }>(
        `SELECT p.id, p.name, p.diamonds, p.price, p.active,
                COUNT(o.id)::int AS orders_total
         FROM diamond_packages p
         LEFT JOIN topup_orders o ON o.package_id = p.id
         GROUP BY p.id ORDER BY p.sort_order ASC, p.created_at DESC LIMIT 100`
      )
    ]);

    return (
      <div className="animate-fade-in">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Diamond Top-Ups</h1>
        <p className="mt-1 text-sm text-slate-500">
          Customer top-up orders paid from their wallet balance. Deliver the diamonds on the Free Fire
          UID, then mark the order completed — rejection refunds the customer automatically.
        </p>
        <div className="mt-6">
          <AdminTopupPanel
            orders={orders.rows.map((o) => ({
              id: o.id,
              requestCode: o.request_code,
              customerName: o.username,
              packageName: o.package_name,
              diamonds: o.diamonds,
              price: o.price,
              ffUid: o.ff_uid,
              ffNickname: o.ff_nickname,
              note: o.note,
              status: o.status,
              adminNote: o.admin_note,
              createdAt: o.created_at.toISOString()
            }))}
            packages={packages.rows.map((p) => ({
              id: p.id,
              name: p.name,
              diamonds: p.diamonds,
              price: p.price,
              active: p.active,
              ordersTotal: p.orders_total
            }))}
          />
        </div>
      </div>
    );
  }

  const [packages, orders, summary] = await Promise.all([
    query<{ id: number; name: string; diamonds: number; price: number }>(
      `SELECT id, name, diamonds, price FROM diamond_packages
       WHERE active = TRUE
       ORDER BY sort_order ASC, price ASC LIMIT 50`
    ),
    query<{
      id: number;
      request_code: string;
      package_name: string;
      diamonds: number;
      price: number;
      status: string;
      admin_note: string | null;
      created_at: Date;
    }>(
      `SELECT id, request_code, package_name, diamonds, price, status, admin_note, created_at
       FROM topup_orders WHERE user_id = $1
       ORDER BY created_at DESC, id DESC LIMIT 20`,
      [user.id]
    ),
    getWalletSummary({ query }, user.id)
  ]);

  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Diamond Top-Up</h1>
      <p className="mt-1 text-sm text-slate-500">
        Order Free Fire diamonds directly to your UID — paid instantly from your wallet balance. The
        admin delivers them in-game and your order status updates here and in chat.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.05fr_1fr]">
        <TopupOrderForm
          packages={packages.rows}
          available={summary.available}
        />

        <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            My top-up orders
          </h2>
          <div className="mt-3 divide-y divide-slate-50">
            {orders.rows.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-400">No top-up orders yet</p>
            ) : (
              orders.rows.map((o) => (
                <div key={o.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-800">
                      {o.diamonds.toLocaleString('en-PK')} diamonds{' '}
                      <span className="text-xs font-semibold text-slate-400">
                        · {o.package_name} · <span className="font-mono">{o.request_code}</span>
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {formatPKR(o.price)} · {formatDateTime(o.created_at)}
                      {o.admin_note ? ` · ${o.admin_note}` : ''}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${
                      STATUS_BADGE[o.status] ?? 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {o.status}
                  </span>
                </div>
              ))
            )}
          </div>
          <div className="mt-4 rounded-xl bg-brand-500/8 px-4 py-3 text-[11px] leading-relaxed text-slate-600">
            How it works: pick a package → enter your Free Fire UID → the price is paid from your
            wallet → the admin tops up your UID and marks the order completed. Rejected orders are
            refunded to your wallet automatically.
          </div>
        </div>
      </div>
    </div>
  );
}
