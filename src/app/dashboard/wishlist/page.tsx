import Link from 'next/link';
import { redirect } from 'next/navigation';
import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { formatPKR, timeAgo } from '@/lib/format';
import WishlistRemoveButton from '@/components/WishlistRemoveButton';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Wishlist' };

/**
 * The signed-in customer's saved listings — real, user-specific rows from
 * the wishlist table. Removed listings disappear; sold ones stay visible
 * with their status.
 */
export default async function WishlistPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/dashboard/wishlist');
  if (user.role === 'admin') redirect('/dashboard');

  const items = await query<{
    id: number;
    listing_id: number;
    public_id: string;
    title: string;
    price: number;
    account_level: number;
    rank: string;
    status: string;
    created_at: Date;
    cover_image_id: number | null;
  }>(
    `SELECT w.id, w.listing_id, l.public_id, l.title, l.price, l.account_level, l.rank,
            l.status, w.created_at,
            (SELECT li.id FROM listing_images li WHERE li.listing_id = l.id
             ORDER BY li.sort_order ASC, li.id ASC LIMIT 1) AS cover_image_id
     FROM wishlist w
     JOIN listings l ON l.id = w.listing_id
     WHERE w.user_id = $1 AND l.status != 'removed'
     ORDER BY w.created_at DESC LIMIT 200`,
    [user.id]
  );

  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Wishlist</h1>
      <p className="mt-1 text-sm text-slate-500">
        Listings you saved. Tap the heart on any listing to add or remove it.
      </p>

      {items.rows.length === 0 ? (
        <div className="mt-6 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          <div className="px-5 py-12 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/12 text-rose-500">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 21s-8-4.6-10-9.5C.7 8 2.6 4.5 6.2 4.5c2.3 0 4.2 1.3 5.8 3.3 1.6-2 3.5-3.3 5.8-3.3 3.6 0 5.5 3.5 4.2 7-2 4.9-10 9.5-10 9.5Z" />
              </svg>
            </span>
            <p className="mt-4 text-sm font-bold text-slate-700">Your wishlist is empty</p>
            <p className="mt-1 text-xs text-slate-400">
              Save interesting IDs while you browse so you can find them quickly later.
            </p>
            <Link
              href="/listings"
              className="glow-accent mt-5 inline-block rounded-xl bg-brand-600 px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-brand-700"
            >
              Browse Free Fire IDs
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.rows.map((w) => (
            <div
              key={w.id}
              className="card-lift overflow-hidden rounded-2xl border border-line bg-surface shadow-card"
            >
              <Link href={`/listings/${w.public_id}`} className="group block">
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-gradient-to-br from-canvas-2 to-surface-2">
                  {w.cover_image_id ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/images/${w.cover_image_id}`}
                      alt={w.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-brand-600">
                      <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 12a8 8 0 1 0-3.5 6.6L21 21l-1.2-3.4A7.97 7.97 0 0 0 21 12Z" />
                      </svg>
                    </div>
                  )}
                  <span
                    className={`absolute left-3 top-3 rounded-md px-2 py-1 text-[10px] font-bold uppercase ${
                      w.status === 'sold'
                        ? 'bg-emerald-500 text-white'
                        : 'bg-white/90 text-slate-700'
                    }`}
                  >
                    {w.status === 'sold' ? 'sold' : 'for sale'}
                  </span>
                </div>
              </Link>
              <div className="p-4">
                <Link href={`/listings/${w.public_id}`} className="group">
                  <p className="line-clamp-1 text-sm font-bold text-slate-800 transition-colors group-hover:text-brand-700">
                    {w.title}
                  </p>
                </Link>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {w.public_id} · Level {w.account_level} · {w.rank} · saved {timeAgo(w.created_at)}
                </p>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-base font-black text-brand-700">{formatPKR(w.price)}</span>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/listings/${w.public_id}`}
                      className="rounded-xl bg-brand-600 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-brand-700"
                    >
                      View
                    </Link>
                    <WishlistRemoveButton listingId={w.listing_id} compact />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
