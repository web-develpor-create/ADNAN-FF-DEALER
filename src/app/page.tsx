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

async function getHomeData() {
  try {
    const latest = await query<HomeListing>(
      `SELECT l.id, l.public_id, l.listing_type, l.title, l.price, l.account_level,
              l.rank, l.status, l.views, l.created_at,
              (SELECT li.id FROM listing_images li WHERE li.listing_id = l.id
                ORDER BY li.sort_order ASC, li.id ASC LIMIT 1) AS cover_image_id,
              (SELECT COUNT(*)::int FROM listing_images li WHERE li.listing_id = l.id) AS image_count
       FROM listings l
       WHERE l.status = 'published'
       ORDER BY l.created_at DESC
       LIMIT 8`
    );
    const counts = await query<{ listings: number; users: number; deals: number }>(
      `SELECT
         (SELECT COUNT(*)::int FROM listings WHERE status = 'published') AS listings,
         (SELECT COUNT(*)::int FROM users) AS users,
         (SELECT COUNT(*)::int FROM listings WHERE status = 'sold') AS deals`
    );
    const settings = await getSettings();
    return { listings: latest.rows, counts: counts.rows[0], error: false, settings };
  } catch {
    return {
      listings: [] as HomeListing[],
      counts: { listings: 0, users: 0, deals: 0 },
      error: true,
      settings: null
    };
  }
}

export default async function HomePage() {
  const { listings, counts, settings } = await getHomeData();
  const hasListings = listings.length > 0;

  return (
    <div>
      {/* ================= HERO ================= */}
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-700 via-brand-600 to-brand-800 text-white">
        <div className="hero-grid-bg absolute inset-0" aria-hidden="true" />
        <div
          className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-400/20 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="absolute -bottom-32 -left-24 h-96 w-96 rounded-full bg-sky-400/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 md:py-28">
          <div className="max-w-3xl animate-fade-in-up">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-wider backdrop-blur">
              <span className="h-2 w-2 animate-pulse-soft rounded-full bg-emerald-400" />
              Pakistan&apos;s Free Fire ID Marketplace
            </span>

            <h1 className="mt-6 text-4xl font-black leading-tight tracking-tight sm:text-5xl md:text-6xl">
              Buy &amp; Sell{' '}
              <span className="bg-gradient-to-r from-sky-300 to-white bg-clip-text text-transparent">
                Free Fire IDs
              </span>{' '}
              Safely
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-relaxed text-brand-100 sm:text-lg">
              Real screenshots, transparent PKR prices, and instant publishing.
              Every listing is verified by screenshots and closed safely through
              private chat with our admin.
            </p>

            {/* Search */}
            <form action="/listings" method="get" className="mt-8 flex max-w-xl gap-2">
              <div className="relative flex-1">
                <svg
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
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
                  className="w-full rounded-xl border-0 bg-white py-3.5 pl-11 pr-4 text-sm text-slate-800 shadow-xl outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-sky-300"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-6 py-3.5 text-sm font-bold text-white shadow-xl transition-all hover:bg-slate-800 hover:shadow-2xl"
              >
                Search
              </button>
            </form>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/listings"
                className="rounded-xl bg-white px-6 py-3 text-sm font-bold text-brand-700 shadow-xl transition-all hover:-translate-y-0.5 hover:shadow-2xl"
              >
                Browse IDs
              </Link>
              <Link
                href="/sell"
                className="rounded-xl border border-white/30 bg-white/10 px-6 py-3 text-sm font-bold text-white backdrop-blur transition-all hover:-translate-y-0.5 hover:bg-white/20"
              >
                Sell your ID — it&apos;s free
              </Link>
            </div>
          </div>

          {/* Live stats */}
          <div className="mt-14 grid max-w-2xl grid-cols-3 gap-4">
            {[
              { label: 'Live listings', value: counts.listings },
              { label: 'Registered users', value: counts.users },
              { label: 'IDs sold', value: counts.deals }
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl border border-white/15 bg-white/10 p-4 text-center backdrop-blur transition-all hover:bg-white/15"
              >
                <div className="text-2xl font-black sm:text-3xl">{stat.value}</div>
                <div className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-brand-100 sm:text-xs">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ================= LATEST LISTINGS ================= */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
              Latest Free Fire IDs
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              Fresh listings published automatically the moment sellers submit them.
            </p>
          </div>
          <Link
            href="/listings"
            className="hidden shrink-0 items-center gap-1.5 rounded-xl border border-brand-200 px-4 py-2.5 text-sm font-bold text-brand-700 transition-colors hover:bg-brand-50 sm:flex"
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
                  listing={{ ...listing, created_at: listing.created_at }}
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
      <section className="border-y border-slate-100 bg-slate-50/70">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
              How it works
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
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
                className="card-lift rounded-2xl border border-slate-100 bg-white p-6 shadow-card"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-md">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      {item.icon}
                    </svg>
                  </span>
                  <span className="text-xs font-black uppercase tracking-widest text-brand-300">
                    Step {item.step}
                  </span>
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-500">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ================= SAFETY ================= */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="overflow-hidden rounded-3xl border border-brand-100 bg-gradient-to-br from-brand-50 to-white shadow-card">
          <div className="grid items-center gap-8 p-8 md:grid-cols-[auto_1fr] md:p-10">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-lg">
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </div>
            <div>
              <h2 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
                Your security comes first
              </h2>
              <ul className="mt-4 grid gap-2.5 text-sm text-slate-600 sm:grid-cols-2">
                <li className="flex items-start gap-2">
                  <span className="mt-1 text-emerald-500">✓</span>
                  We never ask for Gmail or Free Fire passwords in listing forms
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-1 text-emerald-500">✓</span>
                  Passwords and OTPs are never stored on this website
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-1 text-emerald-500">✓</span>
                  Account transfer details stay private between you and admin
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-1 text-emerald-500">✓</span>
                  Encrypted passwords, protected admin routes, rate limiting
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ================= CTA ================= */}
      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-brand-700 to-brand-600 p-8 text-center text-white shadow-xl sm:p-12">
          <div className="hero-grid-bg absolute inset-0" aria-hidden="true" />
          <div className="relative">
            <h2 className="text-2xl font-black tracking-tight sm:text-3xl">
              Got a Free Fire ID to sell?
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-brand-100 sm:text-base">
              Publish it in under two minutes with real screenshots. Buyers contact
              you through our admin — you stay in control.
            </p>
            <Link
              href="/sell"
              className="mt-7 inline-block rounded-xl bg-white px-8 py-3.5 text-sm font-bold text-brand-700 shadow-xl transition-all hover:-translate-y-0.5 hover:shadow-2xl"
            >
              Submit your ID now
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
