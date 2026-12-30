import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import WishlistButton from '@/components/WishlistButton';
import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { getSettings, hasPaymentDetails } from '@/lib/settings';
import Gallery from '@/components/Gallery';
import ReportButton from '@/components/ReportButton';
import BuyButton from '@/components/BuyButton';
import { formatPKR, formatDate } from '@/lib/format';

export const dynamic = 'force-dynamic';

interface DetailListing {
  id: number;
  public_id: string;
  listing_type: string;
  title: string;
  price: number;
  account_level: number;
  rank: string;
  description: string;
  status: string;
  views: number;
  created_at: Date;
  user_id: number;
  seller_username: string;
  seller_created: Date;
}

export async function generateMetadata({
  params
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  try {
    const { rows } = await query<DetailListing>(
      `SELECT l.*, u.username AS seller_username, u.created_at AS seller_created
       FROM listings l JOIN users u ON u.id = l.user_id
       WHERE l.public_id = $1 AND l.status != 'removed' LIMIT 1`,
      [id]
    );
    if (rows.length === 0) return { title: 'Listing not found' };
    const l = rows[0];
    return {
      title: l.title,
      description: `${l.title} — Level ${l.account_level}, ${l.rank}, ${formatPKR(l.price)}. View screenshots and chat with the admin on ADNAN FF DEALER.`
    };
  } catch {
    return { title: 'Listing' };
  }
}

export default async function ListingDetailPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const { rows } = await query<DetailListing>(
    `SELECT l.*, u.username AS seller_username, u.created_at AS seller_created
     FROM listings l JOIN users u ON u.id = l.user_id
     WHERE l.public_id = $1 LIMIT 1`,
    [id]
  );

  const listing = rows[0];
  if (!listing || listing.status === 'removed') {
    notFound();
  }

  // Count the view
  await query('UPDATE listings SET views = views + 1 WHERE id = $1', [listing.id]);

  const images = await query<{ id: number }>(
    'SELECT id FROM listing_images WHERE listing_id = $1 ORDER BY sort_order ASC, id ASC',
    [listing.id]
  );
  const imageIds = images.rows.map((r) => r.id);

  const [user, settings] = await Promise.all([getSessionUser(), getSettings()]);
  const isSell = listing.listing_type === 'sell';
  const isOwner = user?.id === listing.user_id;
  // Wishlist heart state for the signed-in viewer (user-specific).
  const savedToWishlist = user
    ? (
        await query<{ n: number }>(
          'SELECT COUNT(*)::int AS n FROM wishlist WHERE user_id = $1 AND listing_id = $2',
          [user.id, listing.id]
        )
      ).rows[0].n > 0
    : false;
  // Buy initiation is available on published, for-sale listings that are
  // not the viewer's own; guests are routed to sign-in by the button.
  const canBuy = Boolean(
    isSell && listing.status === 'published' && !isOwner
  );
  const showPayments = hasPaymentDetails(settings);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-slate-400">
        <Link href="/listings" className="font-semibold transition-colors hover:text-brand-700">
          Browse IDs
        </Link>
        <span>/</span>
        <span className="max-w-[320px] truncate font-semibold text-slate-700">{listing.title}</span>
      </nav>

      <div className="mt-6 grid gap-8 lg:grid-cols-[1.25fr_1fr]">
        {/* LEFT: gallery + description */}
        <div className="animate-fade-in">
          <Gallery imageIds={imageIds} title={listing.title} />

          <div className="mt-6 rounded-2xl border border-slate-100 bg-surface p-6 shadow-card">
            <h2 className="text-lg font-bold text-slate-900">Description</h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-600">
              {listing.description}
            </p>
          </div>

          {/* Safety notice */}
          <div className="mt-4 rounded-2xl border border-amber-500/30 bg-amber-500/12 p-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-400">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
                </svg>
              </span>
              <div>
                <h3 className="text-sm font-bold text-amber-400">Stay safe when buying</h3>
                <p className="mt-1 text-xs leading-relaxed text-amber-400">
                  Never share your Gmail password, Free Fire password, or OTP codes in
                  public — this website will never ask for them in forms either. All
                  account-transfer steps happen privately with our admin after the
                  deal is confirmed.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: info card */}
        <div className="animate-fade-in-up">
          <div className="rounded-2xl border border-slate-100 bg-surface p-6 shadow-card">
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white ${
                  isSell ? 'bg-emerald-500/120' : 'bg-amber-500/120'
                }`}
              >
                {isSell ? 'For Sale' : 'Wanted'}
              </span>
              {listing.status === 'sold' && (
                <span className="rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
                  Sold
                </span>
              )}
              <span className="ml-auto text-xs font-medium text-slate-400">
                Listing ID: <span className="font-mono font-bold text-slate-600">{listing.public_id}</span>
              </span>
            </div>

            <h1 className="mt-3 text-2xl font-hero font-black italic leading-tight tracking-tight text-slate-900">
              {listing.title}
            </h1>

            <div className="mt-4 flex items-baseline gap-2">
              <span className="text-3xl font-black text-brand-700">{formatPKR(listing.price)}</span>
              {isSell && <span className="text-sm text-slate-400">fixed price</span>}
            </div>

            {/* Meta grid */}
            <div className="mt-6 grid grid-cols-2 gap-3">
              {[
                { label: 'Account level', value: `Level ${listing.account_level}`, accent: 'text-brand-700' },
                { label: 'Rank', value: listing.rank, accent: 'text-brand-300' },
                { label: 'Published', value: formatDate(listing.created_at), accent: 'text-slate-700' },
                { label: 'Screenshots', value: `${imageIds.length} attached`, accent: 'text-slate-700' },
                { label: 'Views', value: `${listing.views + 1}`, accent: 'text-slate-700' },
                { label: 'Listing type', value: isSell ? 'SELL' : 'BUY', accent: 'text-slate-700' }
              ].map((item) => (
                <div key={item.label} className="rounded-xl bg-slate-50 p-3.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {item.label}
                  </div>
                  <div className={`mt-0.5 text-sm font-bold ${item.accent}`}>{item.value}</div>
                </div>
              ))}
            </div>

            {/* Seller card */}
            <div className="mt-6 flex items-center gap-3 rounded-xl border border-slate-100 p-4">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-brand-600 text-sm font-black text-white">
                {listing.seller_username.charAt(0).toUpperCase()}
              </span>
              <div>
                <div className="text-sm font-bold text-slate-900">{listing.seller_username}</div>
                <div className="text-xs text-slate-400">
                  Member since {formatDate(listing.seller_created)}
                </div>
              </div>
            </div>

            {/* CTAs */}
            <div className="mt-6 space-y-2.5">
              <div className="flex items-stretch gap-2.5">
                {canBuy && (
                  <div className="min-w-0 flex-1">
                    <BuyButton listingPublicId={listing.public_id} isSignedIn={Boolean(user)} />
                  </div>
                )}
                <WishlistButton
                  listingId={listing.id}
                  initialSaved={savedToWishlist}
                  isSignedIn={Boolean(user)}
                />
              </div>
              <Link
                href="/chat"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 py-3.5 text-sm font-bold text-white shadow-lg transition-all hover:bg-brand-700 hover:shadow-xl"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M21 12a8 8 0 1 0-3.5 6.6L21 21l-1.2-3.4A7.97 7.97 0 0 0 21 12Z" />
                </svg>
                Contact seller via private chat
              </Link>
              {settings.whatsapp_number !== '923000000000' && (
                <a
                  href={`https://wa.me/${settings.whatsapp_number}?text=${encodeURIComponent(
                    `Hello ADNAN FF DEALER! I am interested in listing ${listing.public_id}: ${listing.title} (${formatPKR(listing.price)})`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/12 py-3.5 text-sm font-bold text-emerald-400 transition-colors hover:bg-emerald-500/20"
                >
                  Ask on WhatsApp
                </a>
              )}
              {!user && (
                <p className="text-center text-xs text-slate-400">
                  <Link href={`/login?next=/chat`} className="font-semibold text-brand-600 hover:underline">
                    Sign in
                  </Link>{' '}
                  to start a private conversation
                </p>
              )}
            </div>

            {/* Payment methods — admin-managed, stored in the database */}
            {showPayments && (
              <div className="mt-6 rounded-xl border border-emerald-500/30 bg-emerald-500/8 p-4">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="2" y="5" width="20" height="14" rx="2" />
                      <path d="M2 10h20" />
                    </svg>
                  </span>
                  <h3 className="text-sm font-bold text-slate-900">Payment methods</h3>
                </div>
                <div className="mt-3 space-y-1.5 text-sm">
                  {settings.jazzcash_number && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-slate-500">JazzCash</span>
                      <span className="font-mono text-sm font-bold text-slate-800">{settings.jazzcash_number}</span>
                    </div>
                  )}
                  {settings.easypaisa_number && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-slate-500">EasyPaisa</span>
                      <span className="font-mono text-sm font-bold text-slate-800">{settings.easypaisa_number}</span>
                    </div>
                  )}
                  {settings.account_holder_name && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-slate-500">Account holder</span>
                      <span className="text-sm font-bold text-slate-800">{settings.account_holder_name}</span>
                    </div>
                  )}
                </div>
                <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500">
                  Pay only through these official details, then send your transaction
                  screenshot in private chat. Payments are verified manually by our admin.
                </p>
              </div>
            )}
          </div>

          <div className="mt-4 text-center">
            <ReportButton listingPublicId={listing.public_id} isSignedIn={Boolean(user)} />
          </div>
        </div>
      </div>
    </div>
  );
}
