import Link from 'next/link';
import { query } from '@/lib/db';
import { getAdminStatus } from '@/lib/chat';
import { getSessionUser } from '@/lib/auth';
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

export default async function DashboardPage() {
  const me = await getSessionUser();
  if (me?.role === 'admin') return <AdminOverview username={me.username} />;
  return <CustomerOverview username={me?.username ?? 'Customer'} />;
}

/* ------------------------------------------------------------------ */
/* Shared GamerCave-style welcome header                               */
/* ------------------------------------------------------------------ */
function greetingFor(): { greeting: string; today: string } {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good Morning' : hour < 18 ? 'Good Afternoon' : 'Good Evening';
  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
  return { greeting, today };
}

function WelcomeCard({
  username,
  badge,
  badgeClasses,
  actions
}: {
  username: string;
  badge: string;
  badgeClasses: string;
  actions: React.ReactNode;
}) {
  const { greeting, today } = greetingFor();
  return (
    <div className="card-lift flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card">
      <div className="flex min-w-0 items-center gap-4">
        <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 text-lg font-black text-white shadow-md">
          {(username ?? 'A').charAt(0).toUpperCase()}
          <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface bg-emerald-500" />
        </span>
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            {greeting}, {username}!
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${badgeClasses}`}
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
              </svg>
              {badge}
            </span>
          </h1>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
            {today}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  href,
  tile,
  icon
}: {
  label: string;
  value: string | number;
  sub?: string;
  href: string;
  tile: string;
  icon: string;
}) {
  return (
    <Link
      href={href}
      className="card-lift flex items-center gap-3.5 rounded-2xl border border-line bg-surface p-4 shadow-card"
    >
      <span className={`tile h-12 w-12 ${tile}`}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={icon} />
        </svg>
      </span>
      <span className="min-w-0">
        <span className="block text-2xl font-black leading-tight text-slate-900">{value}</span>
        <span className="block truncate text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {label}
        </span>
        {sub && <span className="block truncate text-[11px] text-slate-400">{sub}</span>}
      </span>
    </Link>
  );
}

/* ------------------------------------------------------------------ */
/* ADMIN OVERVIEW (unchanged behavior, real admin data)                */
/* ------------------------------------------------------------------ */
async function AdminOverview({ username }: { username: string }) {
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
    { label: 'Total users', value: s.total_users, sub: `${s.banned_users} banned`, href: '/dashboard/users', tile: 'tile-blue', icon: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm14 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' },
    { label: 'Total listings', value: s.total_listings, sub: `${s.published_listings} published`, href: '/dashboard/listings', tile: 'tile-sky', icon: 'M4 6h16M4 12h16M4 18h10' },
    { label: 'Buy listings', value: s.buy_listings, sub: 'wanted by buyers', href: '/dashboard/listings?type=buy', tile: 'tile-amber', icon: 'M3 3h7v7H3V3Zm11 0h7v7h-7V3ZM3 14h7v7H3v-7Zm11 0h7v7h-7v-7Z' },
    { label: 'Sell listings', value: s.sell_listings, sub: `${s.sold_listings} sold`, href: '/dashboard/listings?type=sell', tile: 'tile-green', icon: 'M12 16V8m0 0 3 3m-3-3-3 3M4 20h16a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1Z' },
    { label: 'Unread messages', value: c.unread, sub: `${c.customers} chat customers`, href: '/dashboard/chat', tile: 'tile-violet', icon: 'M21 12a8 8 0 1 0-3.5 6.6L21 21l-1.2-3.4A7.97 7.97 0 0 0 21 12Z' },
    { label: 'Payments to verify', value: verifications.rows[0].pending, sub: `${verifications.rows[0].verified} verified · ${verifications.rows[0].rejected} rejected`, href: '/dashboard/chat', tile: 'tile-amber', icon: 'M2 7h20v12H2zM2 11h20M6 15h4' },
    { label: 'Open reports', value: reports.rows[0].open, sub: 'need review', href: '/dashboard/reports', tile: 'tile-rose', icon: 'M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z' }
  ];

  return (
    <div className="animate-fade-in">
      <WelcomeCard
        username={username}
        badge="Administrator"
        badgeClasses="bg-emerald-500/12 text-emerald-600"
        actions={
          <>
            <span
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold ${
                adminStatus.online
                  ? 'bg-emerald-500/12 text-emerald-600 ring-1 ring-emerald-200'
                  : 'bg-slate-100 text-slate-500 ring-1 ring-slate-200'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  adminStatus.online ? 'animate-pulse-soft bg-emerald-500' : 'bg-slate-400'
                }`}
              />
              Admin {adminStatus.online ? 'online' : 'offline'}
            </span>
            <Link
              href="/dashboard/chat"
              className="glow-accent inline-flex items-center gap-2 rounded-full bg-brand-600 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-brand-700"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 12a8 8 0 1 0-3.5 6.6L21 21l-1.2-3.4A7.97 7.97 0 0 0 21 12Z" />
              </svg>
              Chat Inbox
            </Link>
            <Link
              href="/dashboard/listings"
              className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm font-bold text-slate-700 transition-colors hover:border-brand-300 hover:text-brand-700"
            >
              Manage Listings
            </Link>
          </>
        }
      />

      {/* Stat cards */}
      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map((card) => (
          <StatCard key={card.label} {...card} />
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

/* ------------------------------------------------------------------ */
/* CUSTOMER OVERVIEW — every number is the signed-in customer's OWN    */
/* real data: their buy requests, their wallet ledger, their wishlist.  */
/* ------------------------------------------------------------------ */
async function CustomerOverview({ username }: { username: string }) {
  const me = await getSessionUser();
  const userId = me?.id ?? 0;

  const [orders, wallet, wishlist, unread, recentOrders] = await Promise.all([
    query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM messages
       WHERE customer_id = $1 AND kind = 'buy_request'`,
      [userId]
    ),
    query<{ total: number }>(
      'SELECT COALESCE(SUM(amount), 0)::int AS total FROM wallet_transactions WHERE user_id = $1',
      [userId]
    ),
    query<{ n: number }>(
      `SELECT COUNT(*)::int AS n
       FROM wishlist w JOIN listings l ON l.id = w.listing_id
       WHERE w.user_id = $1 AND l.status != 'removed'`,
      [userId]
    ),
    query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM messages
       WHERE customer_id = $1 AND sender_role = 'admin' AND read_at IS NULL`,
      [userId]
    ),
    query<{ public_id: string; title: string; price: number; status: string; requested_at: Date }>(
      `SELECT l.public_id, l.title, l.price, l.status, m.created_at AS requested_at
       FROM messages m JOIN listings l ON l.id = m.listing_id
       WHERE m.customer_id = $1 AND m.kind = 'buy_request'
       ORDER BY m.created_at DESC LIMIT 3`,
      [userId]
    )
  ]);

  return (
    <div className="animate-fade-in">
      <WelcomeCard
        username={username}
        badge="Customer"
        badgeClasses="bg-brand-500/12 text-brand-600"
        actions={
          <>
            <Link
              href="/listings"
              className="glow-accent inline-flex items-center gap-2 rounded-full bg-brand-600 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-brand-700"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 6h16M4 12h16M4 18h10" />
              </svg>
              Browse IDs
            </Link>
            <Link
              href="/dashboard/wallet"
              className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm font-bold text-slate-700 transition-colors hover:border-brand-300 hover:text-brand-700"
            >
              Top Up Wallet
            </Link>
          </>
        }
      />

      {/* Real customer stats */}
      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="My Orders"
          value={orders.rows[0].n}
          sub="buy requests sent"
          href="/dashboard/orders"
          tile="tile-blue"
          icon="M6 2 4 6v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6l-2-4H6ZM4 6h16M16 10a4 4 0 0 1-8 0"
        />
        <StatCard
          label="Wallet balance"
          value={formatPKR(wallet.rows[0].total)}
          sub="verified funds only"
          href="/dashboard/wallet"
          tile="tile-green"
          icon="M3 7h18a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Zm0 4h18M16 15h2"
        />
        <StatCard
          label="Wishlist"
          value={wishlist.rows[0].n}
          sub="saved listings"
          href="/dashboard/wishlist"
          tile="tile-rose"
          icon="M12 21s-8-4.6-10-9.5C.7 8 2.6 4.5 6.2 4.5c2.3 0 4.2 1.3 5.8 3.3 1.6-2 3.5-3.3 5.8-3.3 3.6 0 5.5 3.5 4.2 7-2 4.9-10 9.5-10 9.5Z"
        />
        <StatCard
          label="Unread replies"
          value={unread.rows[0].n}
          sub="from admin chat"
          href="/chat"
          tile="tile-violet"
          icon="M21 12a8 8 0 1 0-3.5 6.6L21 21l-1.2-3.4A7.97 7.97 0 0 0 21 12Z"
        />
      </div>

      {/* Recent orders */}
      <div className="mt-6 rounded-2xl border border-slate-100 bg-surface shadow-card">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">Recent orders</h2>
          <Link href="/dashboard/orders" className="text-xs font-bold text-brand-600 hover:underline">
            View all
          </Link>
        </div>
        <div className="divide-y divide-slate-50">
          {recentOrders.rows.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm font-semibold text-slate-600">No orders yet</p>
              <p className="mt-1 text-xs text-slate-400">
                Browse the marketplace and request an ID — it will appear here.
              </p>
              <Link
                href="/listings"
                className="mt-4 inline-block rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-brand-700"
              >
                Browse Free Fire IDs
              </Link>
            </div>
          ) : (
            recentOrders.rows.map((o) => (
              <Link
                key={o.public_id}
                href={`/listings/${o.public_id}`}
                className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-slate-50"
              >
                <span
                  className={`rounded-md px-2 py-1 text-[10px] font-bold uppercase ${
                    o.status === 'sold'
                      ? 'bg-emerald-500/12 text-emerald-500'
                      : o.status === 'published'
                        ? 'bg-brand-500/12 text-brand-600'
                        : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {o.status === 'sold' ? 'completed' : o.status === 'published' ? 'in progress' : o.status}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">
                  {o.title}
                </span>
                <span className="text-sm font-bold text-brand-700">{formatPKR(o.price)}</span>
                <span className="w-16 text-right text-[11px] text-slate-400">{timeAgo(o.requested_at)}</span>
              </Link>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
