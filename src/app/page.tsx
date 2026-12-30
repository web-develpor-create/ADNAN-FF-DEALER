import Link from 'next/link';
import { query } from '@/lib/db';
import { getSettings } from '@/lib/settings';
import { RANKS } from '@/lib/validation';
import ListingCard from '@/components/ListingCard';
import { EmptyState } from '@/components/ui';

interface HomeListing {
  id: number;
  public_id: string;
  listing_type: string;
  title: string;
  price: number;
  account_level: number;
  rank: string;
  status: string;
  views: number;
  created_at: Date;
  cover_image_id: number | null;
  image_count: number;
}

const LISTING_COLS = `l.id, l.public_id, l.listing_type, l.title, l.price, l.account_level,
  l.rank, l.status, l.views, l.created_at,
  (SELECT li.id FROM listing_images li WHERE li.listing_id = l.id
    ORDER BY li.sort_order ASC, li.id ASC LIMIT 1) AS cover_image_id,
  (SELECT COUNT(*)::int FROM listing_images li WHERE li.listing_id = l.id) AS image_count`;

async function getHomeData() {
  try {
    const [latest, trending, counts, rankCounts, settings] = await Promise.all([
      query<HomeListing>(
        `SELECT ${LISTING_COLS} FROM listings l
         WHERE l.status = 'published'
         ORDER BY l.created_at DESC
         LIMIT 8`
      ),
      query<HomeListing>(
        `SELECT ${LISTING_COLS} FROM listings l
         WHERE l.status = 'published'
         ORDER BY l.views DESC, l.created_at DESC
         LIMIT 4`
      ),
      query<{ listings: number; users: number; deals: number }>(
        `SELECT
           (SELECT COUNT(*)::int FROM listings WHERE status = 'published') AS listings,
           (SELECT COUNT(*)::int FROM users) AS users,
           (SELECT COUNT(*)::int FROM listings WHERE status = 'sold') AS deals
       `
      ),
      query<{ rank: string; count: number }>(
        `SELECT rank, COUNT(*)::int AS count FROM listings
         WHERE status = 'published'
         GROUP BY rank`
      ),
      getSettings()
    ]);
    const rankMap = new Map(rankCounts.rows.map((r) => [r.rank, r.count]));
    return {
      listings: latest.rows,
      trending: trending.rows,
      counts: counts.rows[0],
      rankMap,
      error: false,
      settings
    };
  } catch {
    return {
      listings: [] as HomeListing[],
      trending: [] as HomeListing[],
      counts: { listings: 0, users: 0, deals: 0 },
      rankMap: new Map<string, number>(),
      error: true,
      settings: null
    };
  }
}

/* Gold crown used across the hero badge, categories and brand moments */
function CrownIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 16" fill="rgb(250 204 21)" className={className} aria-hidden="true">
      <path d="M2 13 4 5l4.5 3.5L12 2l3.5 6.5L20 5l2 8Z" />
    </svg>
  );
}

/* Real rank taxonomy → sidebar icon + tint (per-rank, decorative variety) */
const RANK_ICONS: Record<string, { icon: string; color: string }> = {
  Bronze: { icon: 'M12 8v8m-4-4h8M7 21h10M6 3h12l-2 6H8L6 3Z', color: 'text-amber-600' },
  Silver: { icon: 'm12 3 2.4 5.2 5.6.6-4.2 3.9 1.2 5.6L12 15.5 7 18.3l1.2-5.6L4 8.8l5.6-.6L12 3Z', color: 'text-n-500' },
  Gold: { icon: 'M2 13 4 5l4.5 3.5L12 2l3.5 6.5L20 5l2 8Zm0 2h20v2H2Z', color: 'text-gold' },
  Platinum: { icon: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z', color: 'text-sky-600' },
  Diamond: { icon: 'M6 3h12l4 6-10 12L2 9l4-6Zm0 6h12M9 3l-3 6 6 12m3-18 3 6-6 12', color: 'text-sky-600' },
  Mythic: { icon: 'M13 2 3 14h7l-1 8 10-12h-7l1-8Z', color: 'text-fuchsia-600' },
  Heroic: { icon: 'M13 2 3 14h7l-1 8 10-12h-7l1-8Zm-1 3 6.5 8M12 21v-7', color: 'text-brand-600' },
  Grandmaster: { icon: 'M6 9H4.5a2.5 2.5 0 0 1 0-5H6m12 5h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M6 2v12a6 6 0 0 0 12 0V2', color: 'text-rose-600' }
};

const SERVICES = [
  {
    title: '100% Safe',
    sub: 'Transactions',
    tile: 'tile-green',
    icon: (
      <>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
        <path d="m9 12 2 2 4-4" />
      </>
    )
  },
  {
    title: 'Instant',
    sub: 'Publishing',
    tile: 'tile-amber',
    icon: <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8Z" />
  },
  {
    title: 'Live Chat',
    sub: 'Support',
    tile: 'tile-sky',
    icon: (
      <>
        <path d="M21 12a8 8 0 1 0-3.5 6.6L21 21l-1.2-3.4A7.97 7.97 0 0 0 21 12Z" />
        <path d="M8 12h.01M11 15h.01" />
      </>
    )
  },
  {
    title: 'Trusted',
    sub: 'Platform',
    tile: 'tile-blue',
    icon: (
      <>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
        <path d="m9 12 2 2 4-4" />
      </>
    )
  },
  {
    title: 'Best',
    sub: 'Prices',
    tile: 'tile-violet',
    icon: (
      <path d="m12 3 2.4 5.2 5.6.6-4.2 3.9 1.2 5.6L12 15.5 7 18.3l1.2-5.6L4 8.8l5.6-.6L12 3Z" />
    )
  }
];

export default async function HomePage() {
  const { listings, trending, counts, rankMap, settings } = await getHomeData();
  const hasListings = listings.length > 0;
  const hasTrending = trending.length > 0;
  const jazzcash = settings?.jazzcash_number || '';
  const easypaisa = settings?.easypaisa_number || '';

  return (
    <div>
      {/* ================= HERO — clean professional light ================= */}
      <section className="relative overflow-hidden">
        {/* Soft brand wash behind the hero */}
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-brand-100/60 via-canvas to-canvas"
          aria-hidden="true"
        />
        <div className="hero-grid-bg absolute inset-0 opacity-70" aria-hidden="true" />

        <div className="relative mx-auto max-w-7xl px-4 pb-14 pt-12 sm:px-6 md:pb-16 md:pt-16">
          <div className="grid items-center gap-10 lg:grid-cols-[1.08fr_0.92fr]">
            <div className="animate-fade-in-up">
              {/* Badge */}
              <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-xs font-bold uppercase tracking-widest text-brand-700 shadow-sm">
                <CrownIcon className="h-3.5 w-5" />
                Pakistan&apos;s Trusted FF Marketplace
              </span>

              {/* Headline */}
              <h1 className="font-display mt-5 text-4xl font-extrabold leading-[1.05] tracking-tight text-slate-900 sm:text-5xl xl:text-6xl">
                Buy &amp; Sell <span className="text-gradient">Free Fire IDs</span>
              </h1>

              <p className="mt-3 font-display text-xl font-bold text-gold sm:text-2xl">
                Safe, Fast &amp; Trusted
              </p>

              <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-500">
                Real screenshots, transparent PKR prices, instant publishing. Every
                deal is closed safely through private chat with our admin.
              </p>

              {/* CTAs */}
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/listings"
                  className="glow-accent group inline-flex items-center gap-2 rounded-full bg-brand-600 px-7 py-3.5 text-sm font-bold text-white transition-all hover:-translate-y-0.5 hover:bg-brand-700"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="transition-transform group-hover:translate-x-1">
                    <path d="M5 12h14m-6-6 6 6-6 6" />
                  </svg>
                  Explore Now
                </Link>
                <Link
                  href="/sell"
                  className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-7 py-3.5 text-sm font-bold text-slate-700 shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:text-brand-700"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 16V8m0 0 3 3m-3-3-3 3M4 20h16a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1Z" />
                  </svg>
                  Sell Your ID — it&apos;s free
                </Link>
              </div>
            </div>

            {/* Right: clean brand panel (decorative, lg only) */}
            <div className="relative hidden lg:block">
              <div className="aurora" aria-hidden="true" />
              <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 via-brand-700 to-brand-800 p-8 text-white shadow-xl">
                <div className="hero-grid-bg absolute inset-0 opacity-40" aria-hidden="true" />
                <div className="relative">
                  <CrownIcon className="h-8 w-14" />
                  <div className="mt-5 font-display text-3xl font-extrabold tracking-tight">
                    ADNAN FF DEALER
                  </div>
                  <p className="mt-2 text-sm font-semibold text-white/85">
                    Buy • Sell • Trade Free Fire IDs
                  </p>
                  <div className="mt-7 inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-xs font-bold backdrop-blur-sm">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
                      <path d="m9 12 2 2 4-4" />
                    </svg>
                    Safe, Fast &amp; Trusted
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Live stats — real database counts */}
          <div className="mt-10 grid max-w-3xl grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
            {[
              { label: 'Live listings', value: counts.listings, tile: 'tile-blue', icon: 'M3 3h7v7H3V3Zm11 0h7v7h-7V3ZM3 14h7v7H3v-7Zm11 0h7v7h-7v-7Z' },
              { label: 'Registered users', value: counts.users, tile: 'tile-green', icon: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' },
              { label: 'IDs sold', value: counts.deals, tile: 'tile-amber', icon: 'm9 12 2 2 4-4M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z' }
            ].map((stat) => (
              <div
                key={stat.label}
                className="card-lift flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card"
              >
                <span className={`tile h-11 w-11 ${stat.tile}`}>
                  <svg
                    width="19"
                    height="19"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d={stat.icon} />
                  </svg>
                </span>
                <span className="min-w-0">
                  <span className="block font-display text-xl font-extrabold text-slate-900 sm:text-2xl">
                    {stat.value}
                  </span>
                  <span className="block truncate text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {stat.label}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ================= SERVICES STRIP ================= */}
      <section className="border-y border-line/60 bg-canvas-2/50">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {SERVICES.map((s) => (
              <div
                key={s.title + s.sub}
                className="pill-nav flex items-center gap-3 rounded-2xl px-4 py-3 transition-all hover:-translate-y-0.5"
              >
                <span className={`service-icon tile h-10 w-10 shrink-0 ${s.tile}`}>
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {s.icon}
                  </svg>
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-extrabold text-n-900">{s.title}</span>
                  <span className="block truncate text-xs font-medium text-n-400">{s.sub}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ================= MARKETPLACE: SIDEBAR + LISTINGS + TRUST ================= */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-[240px_1fr] xl:grid-cols-[240px_1fr_290px]">
          {/* ---- Top Categories sidebar ---- */}
          <aside className="order-2 lg:order-1">
            <div className="neon-frame rounded-3xl bg-surface p-5">
              <h2 className="flex items-center gap-2.5 text-base font-extrabold text-n-900">
                <span className="section-chip flex h-8 w-8 items-center justify-center rounded-lg">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 6h16M4 12h16M4 18h10" />
                  </svg>
                </span>
                Top Categories
              </h2>
              <div className="mt-4 flex flex-col gap-2">
                {RANKS.map((rank) => {
                  const meta = RANK_ICONS[rank] ?? RANK_ICONS.Bronze;
                  const count = rankMap.get(rank) ?? 0;
                  return (
                    <Link
                      key={rank}
                      href={`/listings?rank=${encodeURIComponent(rank)}`}
                      className="cat-item flex items-center gap-3 rounded-xl border border-line bg-canvas-2/60 px-3 py-2.5"
                    >
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2 ${meta.color}`}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d={meta.icon} />
                        </svg>
                      </span>
                      <span className="flex-1 truncate text-sm font-bold text-n-700">{rank} IDs</span>
                      <span className="rounded-full bg-n-100 px-2 py-0.5 text-[11px] font-bold text-n-500">{count}</span>
                    </Link>
                  );
                })}
                <Link
                  href="/listings"
                  className="glow-accent mt-2 flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-3 text-sm font-bold text-white transition-all hover:-translate-y-0.5 hover:bg-brand-700"
                >
                  View All Categories
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                    <path d="M5 12h14m-6-6 6 6-6 6" />
                  </svg>
                </Link>
              </div>
            </div>
          </aside>

          {/* ---- Popular + Latest listings ---- */}
          <div className="order-1 min-w-0 lg:order-2">
            {/* Popular */}
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 className="flex items-center gap-2.5 font-display text-2xl font-extrabold tracking-tight text-n-900 sm:text-3xl">
                  <span className="section-chip inline-flex h-9 w-9 items-center justify-center rounded-xl">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8Z" />
                    </svg>
                  </span>
                  Popular Free Fire IDs
                </h2>
                <p className="mt-1.5 text-sm text-n-500">
                  Grab the best deals before they are gone!
                </p>
              </div>
              <Link
                href="/listings?sort=views"
                className="hidden shrink-0 items-center gap-1.5 rounded-full border border-brand-500/40 bg-brand-500/10 px-4 py-2 text-sm font-bold text-brand-300 transition-colors hover:bg-brand-500/20 sm:inline-flex"
              >
                View All
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <path d="M5 12h14m-6-6 6 6-6 6" />
                </svg>
              </Link>
            </div>

            <div className="mt-6">
              {hasTrending ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {trending.map((listing) => (
                    <ListingCard key={listing.id} listing={{ ...listing }} />
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="No trending IDs yet"
                  description="Published listings appear here as soon as buyers start viewing them."
                  actionHref="/sell"
                  actionLabel="Submit the first listing"
                />
              )}
            </div>

            {/* Latest */}
            <div className="mt-12 flex items-end justify-between gap-4">
              <div>
                <h2 className="flex items-center gap-2.5 font-display text-2xl font-extrabold tracking-tight text-n-900 sm:text-3xl">
                  <span className="section-chip inline-flex h-9 w-9 items-center justify-center rounded-xl">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 8v4l3 3m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                    </svg>
                  </span>
                  Latest Free Fire IDs
                </h2>
                <p className="mt-1.5 text-sm text-n-500">
                  Fresh listings published automatically the moment sellers submit them.
                </p>
              </div>
              <Link
                href="/listings"
                className="hidden shrink-0 items-center gap-1.5 rounded-full border border-brand-500/40 bg-brand-500/10 px-4 py-2 text-sm font-bold text-brand-300 transition-colors hover:bg-brand-500/20 sm:inline-flex"
              >
                View All
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <path d="M5 12h14m-6-6 6 6-6 6" />
                </svg>
              </Link>
            </div>

            <div className="mt-6">
              {hasListings ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {listings.map((listing) => (
                    <ListingCard key={listing.id} listing={{ ...listing }} />
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="No listings yet"
                  description="Be the first to publish a Free Fire ID. Your listing goes live instantly after submission."
                  actionHref="/sell"
                  actionLabel="Submit the first listing"
                />
              )}
            </div>
          </div>

          {/* ---- Our Trust panel ---- */}
          <aside className="order-3">
            <div className="neon-frame sticky top-24 rounded-3xl bg-surface p-5">
              <h2 className="flex items-center gap-2.5 text-base font-extrabold text-n-900">
                <span className="section-chip flex h-8 w-8 items-center justify-center rounded-lg">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                </span>
                Our Trust
              </h2>

              {/* Real database counts */}
              <div className="mt-4 flex flex-col gap-2">
                {[
                  { value: counts.listings, label: 'Live Listings', color: 'text-brand-700' },
                  { value: counts.users, label: 'Registered Users', color: 'text-emerald-600' },
                  { value: counts.deals, label: 'IDs Sold', color: 'text-gold' }
                ].map((s) => (
                  <div key={s.label} className="flex items-center gap-3 rounded-xl border border-line bg-canvas-2/60 px-3 py-2.5">
                    <span className={`font-display text-xl font-black ${s.color}`}>{s.value}</span>
                    <span className="text-xs font-semibold text-n-400">{s.label}</span>
                  </div>
                ))}
              </div>

              {/* Payment methods — admin-configured (real settings) */}
              <h3 className="mt-6 flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-n-700">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-brand-300">
                  <rect x="2" y="5" width="20" height="14" rx="2" />
                  <path d="M2 10h20" />
                </svg>
                Payment Methods
              </h3>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas-2/70 px-3 py-2 text-xs font-bold text-n-700">
                  <span className="h-2 w-2 rounded-full bg-red-500" />
                  JazzCash{jazzcash ? ` · ${jazzcash}` : ''}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas-2/70 px-3 py-2 text-xs font-bold text-n-700">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  EasyPaisa{easypaisa ? ` · ${easypaisa}` : ''}
                </span>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-n-400">
                Pay safely using the admin&apos;s official numbers — shown on every
                listing page and in live chat.
              </p>

              {/* Safety checklist (existing platform guarantees) */}
              <ul className="mt-6 flex flex-col gap-2.5 text-xs text-n-500">
                {[
                  'No Gmail or FF passwords collected in forms',
                  'Passwords and OTPs never stored',
                  'Transfer details stay private with admin',
                  'Encrypted passwords and rate limiting'
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0 text-emerald-600">
                      <path d="m5 13 4 4L19 7" />
                    </svg>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      </section>

      {/* ================= HOW IT WORKS ================= */}
      <section className="border-y border-line/60 bg-canvas-2/60">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-n-900 sm:text-3xl">
              How it works
            </h2>
            <p className="mt-1.5 text-sm text-n-500">
              Three simple steps — no middlemen, no hidden fees.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              {
                step: '1',
                title: 'Submit your ID with screenshots',
                text: 'Fill the submission form with price, level, rank and description, then upload multiple real screenshots. Every submission is validated on the server.',
                icon: (
                  <path d="M12 16V8m0 0 3 3m-3-3-3 3M4 20h16a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1Z" />
                )
              },
              {
                step: '2',
                title: 'Your listing goes live instantly',
                text: 'Valid listings are published automatically — no waiting for approval. Buyers across Pakistan see your ID immediately.',
                icon: (
                  <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8Z" />
                )
              },
              {
                step: '3',
                title: 'Close the deal safely in chat',
                text: 'Chat privately with our admin to negotiate and complete the deal. Account credentials are never shared publicly — only after payment is confirmed.',
                icon: (
                  <path d="M21 12a8 8 0 1 0-3.5 6.6L21 21l-1.2-3.4A7.97 7.97 0 0 0 21 12Zm-9-3h.01M8 12h.01M11 15h.01" />
                )
              }
            ].map((item) => (
              <div
                key={item.step}
                className="shimmer neon-frame card-lift rounded-2xl bg-surface p-6"
              >
                <div className="flex items-center gap-3">
                  <span className="section-chip flex h-11 w-11 items-center justify-center rounded-xl">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      {item.icon}
                    </svg>
                  </span>
                  <span className="font-display text-xs font-bold uppercase tracking-widest text-brand-300">
                    Step {item.step}
                  </span>
                </div>
                <h3 className="mt-4 text-base font-bold text-n-900">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-n-500">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ================= SAFETY ================= */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="neon-frame overflow-hidden rounded-3xl bg-surface">
          <div className="grid items-center gap-8 p-8 md:grid-cols-[auto_1fr] md:p-10">
            <div className="glow-accent flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 text-white">
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </div>
            <div>
              <h2 className="font-display text-xl font-extrabold tracking-tight text-n-900 sm:text-2xl">
                Your security comes first
              </h2>
              <ul className="mt-4 grid gap-2.5 text-sm text-n-500 sm:grid-cols-2">
                <li className="flex items-start gap-2">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0 text-emerald-600"><path d="m5 13 4 4L19 7" /></svg>
                  We never ask for Gmail or Free Fire passwords in listing forms
                </li>
                <li className="flex items-start gap-2">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0 text-emerald-600"><path d="m5 13 4 4L19 7" /></svg>
                  Passwords and OTPs are never stored on this website
                </li>
                <li className="flex items-start gap-2">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0 text-emerald-600"><path d="m5 13 4 4L19 7" /></svg>
                  Account transfer details stay private between you and admin
                </li>
                <li className="flex items-start gap-2">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0 text-emerald-600"><path d="m5 13 4 4L19 7" /></svg>
                  Encrypted passwords, protected admin routes, rate limiting
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ================= CTA ================= */}
      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-brand-800 via-brand-600 to-brand-800 p-8 text-center text-white shadow-xl sm:p-12">
          <div className="aurora opacity-60" aria-hidden="true" />
          <div className="hero-grid-bg absolute inset-0" aria-hidden="true" />
          <div className="relative">
            <CrownIcon className="mx-auto mb-4 h-6 w-10" />
            <h2 className="font-hero text-2xl font-black italic tracking-tight sm:text-3xl">
              Got a Free Fire ID to sell?
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-white/80 sm:text-base">
              Publish it in under two minutes with real screenshots. Buyers contact
              you through our admin — you stay in control.
            </p>
            <Link
              href="/sell"
              className="mt-7 inline-block rounded-full bg-surface px-8 py-3.5 text-sm font-bold text-brand-700 shadow-xl transition-all hover:-translate-y-0.5 hover:shadow-2xl"
            >
              Submit your ID now
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
