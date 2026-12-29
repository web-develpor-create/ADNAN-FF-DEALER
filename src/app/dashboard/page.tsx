import Link from 'next/link';
import { query } from '@/lib/db';
import { getAdminStatus } from '@/lib/chat';
import { formatPKR, timeAgo } from '@/lib/format';

export const dynamic = 'force-dynamic';

interface Stats {
  total_users: number;
  banned_users: number;
  total_listings: number;
  buy_listings: number;
  sell_listings: number;
  published_listings: number;
  sold_listings: number;
  total_views: number;
}

export default async function AdminOverviewPage() {
  const [totals, chat, payments, verifications, reports, trend, adminStatus, latest] = await Promise.all([
    query<Stats>(
      `SELECT
         (SELECT COUNT(*)::int FROM users WHERE role = 'user') AS total_users,
         (SELECT COUNT(*)::int FROM users WHERE role = 'user' AND is_banned) AS banned_users,
         (SELECT COUNT(*)::int FROM listings) AS total_listings,
         (SELECT COUNT(*)::int FROM listings WHERE listing_type = 'buy') AS buy_listings,
         (SELECT COUNT(*)::int FROM listings WHERE listing_type = 'sell') AS sell_listings,
         (SELECT COUNT(*)::int FROM listings WHERE status = 'published') AS published_listings,
         (SELECT COUNT(*)::int FROM listings WHERE status = 'sold') AS sold_listings,
         (SELECT COALESCE(SUM(views), 0)::int FROM listings) AS total_views`
    ),
    query<{ unread: number; customers: number; total_messages: number }>(
      `SELECT
         (SELECT COUNT(*)::int FROM messages WHERE sender_role = 'customer' AND read_at IS NULL) AS unread,
         (SELECT COUNT(DISTINCT customer_id)::int FROM messages) AS customers,
         (SELECT COUNT(*)::int FROM messages) AS total_messages`
    ),
    query<{ completed_sum: number; pending_sum: number; count: number }>(
      `SELECT COALESCE(SUM(amount) FILTER (WHERE status = 'completed'), 0)::int AS completed_sum,
              COALESCE(SUM(amount) FILTER (WHERE status = 'pending'), 0)::int AS pending_sum,
              COUNT(*)::int AS count
       FROM payments`
    ),
    query<{ pending: number; verified: number; rejected: number; total: number }>(
      `SELECT COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
              COUNT(*) FILTER (WHERE status = 'verified')::int AS verified,
              COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected,
              COUNT(*)::int AS total
       FROM payment_verifications`
    ),
    query<{ open: number }>("SELECT COUNT(*)::int AS open FROM reports WHERE status = 'open'"),
    query<{ day: string; n: number }>(
      `SELECT TO_CHAR(d.day, 'DD Mon') AS day, COUNT(l.id)::int AS n
       FROM generate_series(CURRENT_DATE - INTERVAL '6 days', CURRENT_DATE, INTERVAL '1 day') AS d(day)
       LEFT JOIN listings l ON DATE(l.created_at) = DATE(d.day)
       GROUP BY d.day, d.day ORDER BY d.day`
    ),
    getAdminStatus(),
    query<{ public_id: string; title: string; price: number; listing_type: string; status: string; created_at: Date; username: string }>(
      `SELECT l.public_id, l.title, l.price, l.listing_type, l.status, l.created_at, u.username
       FROM listings l JOIN users u ON u.id = l.user_id
       ORDER BY l.created_at DESC LIMIT 6`
    )
  ]);

  const s = totals.rows[0];
  const c = chat.rows[0];
  const p = payments.rows[0];
  const maxTrend = Math.max(1, ...trend.rows.map((r) => r.n));

  const cards = [
    { label: 'Total users', value: s.total_users, sub: `${s.banned_users} banned`, href: '/dashboard/users', color: 'from-brand-500 to-brand-700' },
    { label: 'Total listings', value: s.total_listings, sub: `${s.published_listings} published`, href: '/dashboard/listings', color: 'from-sky-500 to-sky-700' },
    { label: 'Buy listings', value: s.buy_listings, sub: 'wanted by buyers', href: '/dashboard/listings?type=buy', color: 'from-amber-500 to-amber-600' },
    { label: 'Sell listings', value: s.sell_listings, sub: `${s.sold_listings} sold`, href: '/dashboard/listings?type=sell', color: 'from-emerald-500 to-emerald-600' },
    { label: 'Unread messages', value: c.unread, sub: `${c.customers} chat customers`, href: '/dashboard/chat', color: 'from-violet-500 to-violet-700' },
    { label: 'Payments to verify', value: verifications.rows[0].pending, sub: `${verifications.rows[0].verified} verified · ${verifications.rows[0].rejected} rejected`, href: '/dashboard/chat', color: 'from-amber-500 to-orange-600' },
    { label: 'Open reports', value: reports.rows[0].open, sub: 'need review', href: '/dashboard/reports', color: 'from-rose-500 to-rose-600' }
  ];

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-hero font-black italic tracking-tight text-slate-900">Overview</h1>
          <p className="mt-1 text-sm text-slate-500">
            Live marketplace statistics and quick access to every tool.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold ${
            adminStatus.online
              ? 'bg-emerald-500/12 text-emerald-400 ring-1 ring-emerald-200'
              : 'bg-slate-100 text-slate-500 ring-1 ring-slate-200'
          }`}
        >
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              adminStatus.online ? 'animate-pulse-soft bg-emerald-500/120' : 'bg-slate-400'
            }`}
          />
          Admin {adminStatus.online ? 'online' : 'offline'}
        </span>
      </div>

      {/* Stat cards */}
      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        {cards.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="card-lift group relative overflow-hidden rounded-2xl border border-slate-100 bg-surface p-5 shadow-card"
          >
            <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${card.color}`} />
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {card.label}
            </div>
            <div className="mt-1.5 text-3xl font-black text-slate-900">{card.value}</div>
            <div className="mt-1 text-xs text-slate-400">{card.sub}</div>
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        {/* Trend chart (CSS bars) */}
        <div className="rounded-2xl border border-slate-100 bg-surface p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
              Listings — last 7 days
            </h2>
            <span className="text-xs text-slate-400">{s.total_views} total views</span>
          </div>
          <div className="mt-5 flex h-40 items-end gap-3">
            {trend.rows.map((row) => (
              <div key={row.day} className="flex flex-1 flex-col items-center gap-1.5">
                <span className="text-xs font-bold text-brand-700">{row.n}</span>
                <div
                  className="w-full rounded-t-lg bg-gradient-to-t from-brand-600 to-brand-400 transition-all hover:from-brand-700"
                  style={{ height: `${Math.max(4, (row.n / maxTrend) * 110)}px` }}
                  title={`${row.n} listings`}
                />
                <span className="text-[10px] font-semibold text-slate-400">{row.day}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Payments summary */}
        <div className="rounded-2xl border border-slate-100 bg-surface p-5 shadow-card">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Payments recorded
          </h2>
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between rounded-xl bg-emerald-500/12 p-4">
              <span className="text-sm font-semibold text-emerald-400">Completed</span>
              <span className="text-lg font-black text-emerald-400">{formatPKR(p.completed_sum)}</span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-amber-500/12 p-4">
              <span className="text-sm font-semibold text-amber-400">Pending</span>
              <span className="text-lg font-black text-amber-400">{formatPKR(p.pending_sum)}</span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 p-4">
              <span className="text-sm font-semibold text-slate-600">Records</span>
              <span className="text-lg font-black text-slate-700">{p.count}</span>
            </div>
            <Link
              href="/dashboard/payments"
              className="block rounded-xl bg-brand-600 py-3 text-center text-sm font-bold text-white transition-colors hover:bg-brand-700"
            >
              Manage payment records
            </Link>
          </div>
        </div>
      </div>

      {/* Latest listings */}
      <div className="mt-6 rounded-2xl border border-slate-100 bg-surface shadow-card">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Latest listings
          </h2>
          <Link href="/dashboard/listings" className="text-xs font-bold text-brand-600 hover:underline">
            Manage all
          </Link>
        </div>
        <div className="divide-y divide-slate-50">
          {latest.rows.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-400">No listings yet</p>
          ) : (
            latest.rows.map((l) => (
              <Link
                key={l.public_id}
                href={`/listings/${l.public_id}`}
                className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-slate-50"
              >
                <span
                  className={`rounded-md px-2 py-1 text-[10px] font-bold uppercase ${
                    l.listing_type === 'sell'
                      ? 'bg-emerald-500/12 text-emerald-400'
                      : 'bg-amber-500/12 text-amber-400'
                  }`}
                >
                  {l.listing_type}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">
                  {l.title}
                </span>
                <span className="hidden text-xs text-slate-400 sm:block">@{l.username}</span>
                <span className="text-sm font-bold text-brand-700">{formatPKR(l.price)}</span>
                <span className="w-16 text-right text-[11px] text-slate-400">{timeAgo(l.created_at)}</span>
              </Link>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
