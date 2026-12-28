import Link from 'next/link';
import { query } from '@/lib/db';
import { getSettings } from '@/lib/settings';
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
    const [latest, trending, counts, settings] = await Promise.all([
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
           (SELECT COUNT(*)::int FROM listings WHERE status = 'sold') AS deals`
      ),
      getSettings()
    ]);
    return {
      listings: latest.rows,
      trending: trending.rows,
      counts: counts.rows[0],
      error: false,
      settings
    };
  } catch {
    return {
      listings: [] as HomeListing[],
      trending: [] as HomeListing[],
      counts: { listings: 0, users: 0, deals: 0 },
      error: true,
      settings: null
    };
  }
}

export default async function HomePage() {
  const { listings, trending, counts, settings } = await getHomeData();
  const hasListings = listings.length > 0;
  const hasTrending = trending.length > 0;

  return (
    <div>
      {/* ================= HERO ================= */}
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-950 via-canvas-2 to-canvas text-white">
        <div className="aurora" aria-hidden="true" />
        <div className="hero-grid-bg absolute inset-0" aria-hidden="true" />

        <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 md:py-28">
          <div className="max-w-3xl animate-fade-in-up">
            <span className="glass inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-brand-200">
              <span className="h-2 w-2 animate-pulse-soft rounded-full bg-emerald-400" />
              Pakistan&apos;s Free Fire ID Marketplace
            </span>

            <h1 className="mt-6 font-display text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl md:text-6xl">
              Buy &amp; Sell{' '}
              <span className="text-gradient">Free Fire IDs</span>{' '}
              Safely
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-relaxed text-n-400 sm:text-lg">
              Real screenshots, transparent PKR prices, and instant publishing.
              Every listing is verified by screenshots and closed safely through
              private chat with our admin.
            </p>

            {/* Search */}
            <form action="/listings" method="get" className="mt-8 flex max-w-xl gap-2">
              <div className="relative flex-1">
                <svg
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-n-400"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                  type="search"
                  name="q"
                  placeholder="Search by title, e.g. Mythic level 60…"
                  className="glass w-full rounded-xl py-3.5 pl-11 pr-4 text-sm text-n-800 shadow-xl outline-none placeholder:text-n-400 focus:border-brand-400/60 focus:ring-2 focus:ring-brand-500/30"
                />
              </div>
              <button
                type="submit"
                className="glow-accent rounded-xl bg-brand-600 px-6 py-3.5 text-sm font-bold text-white transition-all hover:-translate-y-0.5"
              >
                Search
              </button>
            </form>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/listings"
                className="glow-accent rounded-xl bg-brand-600 px-6 py-3 text-sm font-bold text-white transition-all hover:-translate-y-0.5"
              >
                Browse IDs
              </Link>
              <Link
                href="/sell"
                className="rounded-xl border border-white/25 bg-white/5 px-6 py-3 text-sm font-bold text-white backdrop-blur transition-all hover:-translate-y-0.5 hover:border-white/40 hover:bg-white/10"
              >
                Sell your ID — it&apos;s free
              </Link>
            </div>
          </div>

          {/* Live stats — real database counts */}
          <div className="mt-14 grid max-w-2xl grid-cols-3 gap-4">
            {[
              { label: 'Live listings', value: counts.listings, icon: 'M3 3h7v7H3V3Zm11 0h7v7h-7V3ZM3 14h7v7H3v-7Zm11 0h7v7h-7v-7Z' },
              { label: 'Registered users', value: counts.users, icon: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' },
              { label: 'IDs sold', value: counts.deals, icon: 'm9 12 2 2 4-4M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z' }
            ].map((stat) => (
              <div
                key={stat.label}
                className="glass group rounded-2xl p-4 text-center transition-all hover:-translate-y-0.5 hover:border-brand-500/40"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="mx-auto text-brand-300 transition-transform group-hover:scale-110"
                  aria-hidden="true"
                >
                  <path d={stat.icon} />
                </svg>
                <div className="mt-2 font-display text-2xl font-extrabold sm:text-3xl">{stat.value}</div>
                <div className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-n-400 sm:text-xs">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ================= TRENDING ================= */}
      {hasTrending && (
        <section className="mx-auto max-w-7xl px-4 pt-14 sm:px-6">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-n-900 sm:text-3xl">
                <span className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600/15 align-middle text-brand-300">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="inline">
                    <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8Z" />
                  </svg>
                </span>
                Trending now
              </h2>
              <p className="mt-1.5 text-sm text-n-500">
                The most viewed IDs on the marketplace right now.
              </p>
            </div>
            <Link
              href="/listings?sort=views"
              className="hidden shrink-0 items-center gap-1.5 rounded-xl border border-line px-4 py-2.5 text-sm font-bold text-brand-300 transition-colors hover:border-brand-500/50 hover:bg-brand-500/10 sm:flex"
            >
              Top views
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <path d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </Link>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {trending.map((listing) => (
              <ListingCard key={listing.id} listing={{ ...listing }} />
            ))}
          </div>
        </section>
      )}

      {/* ================= LATEST LISTINGS ================= */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-n-900 sm:text-3xl">
              Latest Free Fire IDs
            </h2>
            <p className="mt-1.5 text-sm text-n-500">
              Fresh listings published automatically the moment sellers submit them.
            </p>
          </div>
          <Link
            href="/listings"
            className="hidden shrink-0 items-center gap-1.5 rounded-xl border border-brand-500/40 bg-brand-500/10 px-4 py-2.5 text-sm font-bold text-brand-300 transition-colors hover:bg-brand-500/20 sm:flex"
          >
            View all
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M5 12h14m-6-6 6 6-6 6" />
            </svg>
          </Link>
        </div>

        <div className="mt-8">
          {hasListings ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {listings.map((listing) => (
                <ListingCard
                  key={listing.id}
                  listing={{ ...listing }}
                />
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
      </section>

      {/* ================= HOW IT WORKS ================= */}
      <section className="border-y border-line/70 bg-canvas-2/60">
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
                className="shimmer card-lift rounded-2xl border border-line bg-surface p-6 shadow-card"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-brand-800 text-white shadow-md">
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
        <div className="glass overflow-hidden rounded-3xl shadow-card">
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
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0 text-emerald-400"><path d="m5 13 4 4L19 7" /></svg>
                  We never ask for Gmail or Free Fire passwords in listing forms
                </li>
                <li className="flex items-start gap-2">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0 text-emerald-400"><path d="m5 13 4 4L19 7" /></svg>
                  Passwords and OTPs are never stored on this website
                </li>
                <li className="flex items-start gap-2">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0 text-emerald-400"><path d="m5 13 4 4L19 7" /></svg>
                  Account transfer details stay private between you and admin
                </li>
                <li className="flex items-start gap-2">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0 text-emerald-400"><path d="m5 13 4 4L19 7" /></svg>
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
            <h2 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
              Got a Free Fire ID to sell?
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-white/80 sm:text-base">
              Publish it in under two minutes with real screenshots. Buyers contact
              you through our admin — you stay in control.
            </p>
            <Link
              href="/sell"
              className="mt-7 inline-block rounded-xl bg-surface px-8 py-3.5 text-sm font-bold text-brand-700 shadow-xl transition-all hover:-translate-y-0.5 hover:shadow-2xl"
            >
              Submit your ID now
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
