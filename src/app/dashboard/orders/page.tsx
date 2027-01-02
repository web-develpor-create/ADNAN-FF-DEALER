import Link from 'next/link';
import { redirect } from 'next/navigation';
import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { formatPKR, timeAgo } from '@/lib/format';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'My Orders' };

interface OrderRow {
  public_id: string;
  title: string;
  price: number;
  account_level: number;
  rank: string;
  status: string;
  requested_at: Date;
  username?: string;
}

/**
 * Real order records derived from the customer's actual buy requests
 * (the same system notifications the admin inbox receives), joined with
 * the live listing status. No invented order states:
 *  - listing published  -> "in progress" (deal being arranged with admin)
 *  - listing sold       -> "completed"
 *  - listing removed    -> "unavailable"
 */
export default async function OrdersPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/dashboard/orders');

  const isAdmin = user.role === 'admin';

  const orders = await query<OrderRow>(
    `SELECT l.public_id, l.title, l.price, l.account_level, l.rank, l.status,
            m.created_at AS requested_at${isAdmin ? ', cu.username' : ''}
     FROM messages m
     JOIN listings l ON l.id = m.listing_id
     JOIN users cu ON cu.id = m.customer_id
     WHERE m.kind = 'buy_request'${isAdmin ? '' : ' AND m.customer_id = $1'}
     ORDER BY m.created_at DESC
     LIMIT 100`,
    isAdmin ? [] : [user.id]
  );

  const rows = orders.rows;
  const completed = rows.filter((r) => r.status === 'sold').length;
  const inProgress = rows.filter((r) => r.status === 'published').length;

  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
        {isAdmin ? 'All customer orders' : 'My Orders'}
      </h1>
      <p className="mt-1 text-sm text-slate-500">
        {isAdmin
          ? 'Every buy request customers have sent, with the live listing status.'
          : 'Buy requests you have sent, with the current status of each listing.'}
      </p>

      {rows.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-3">
          <span className="rounded-full bg-brand-500/12 px-4 py-2 text-xs font-bold text-brand-700">
            {rows.length} request{rows.length === 1 ? '' : 's'}
          </span>
          <span className="rounded-full bg-emerald-500/12 px-4 py-2 text-xs font-bold text-emerald-500">
            {completed} completed
          </span>
          <span className="rounded-full bg-amber-500/12 px-4 py-2 text-xs font-bold text-amber-500">
            {inProgress} in progress
          </span>
        </div>
      )}

      <div className="mt-6 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        {rows.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-500/12 text-brand-600">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 2 4 6v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6l-2-4H6ZM4 6h16M16 10a4 4 0 0 1-8 0" />
              </svg>
            </span>
            <p className="mt-4 text-sm font-bold text-slate-700">No orders yet</p>
            <p className="mt-1 text-xs text-slate-400">
              When you request to buy an ID, the order appears here and the admin is notified in your chat.
            </p>
            <Link
              href="/listings"
              className="glow-accent mt-5 inline-block rounded-xl bg-brand-600 px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-brand-700"
            >
              Browse Free Fire IDs
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-slate-50">
            {rows.map((o) => (
              <Link
                key={o.public_id + o.requested_at}
                href={`/listings/${o.public_id}`}
                className="flex flex-wrap items-center gap-3 px-5 py-4 transition-colors hover:bg-slate-50/70"
              >
                <span
                  className={`rounded-md px-2.5 py-1 text-[10px] font-bold uppercase ${
                    o.status === 'sold'
                      ? 'bg-emerald-500/12 text-emerald-500'
                      : o.status === 'published'
                        ? 'bg-brand-500/12 text-brand-600'
                        : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {o.status === 'sold' ? 'completed' : o.status === 'published' ? 'in progress' : o.status}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-800">{o.title}</p>
                  <p className="text-[11px] text-slate-400">
                    {o.public_id} · Level {o.account_level} · {o.rank}
                    {isAdmin && o.username ? ` · requested by @${o.username}` : ''}
                  </p>
                </div>
                <span className="text-sm font-black text-brand-700">{formatPKR(o.price)}</span>
                <span className="text-[11px] text-slate-400">{timeAgo(o.requested_at)}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
