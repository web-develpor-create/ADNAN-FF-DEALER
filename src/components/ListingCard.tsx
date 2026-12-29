import Link from 'next/link';
import { formatPKR, timeAgo } from '@/lib/format';

export interface ListingCardData {
  id: number;
  public_id: string;
  listing_type: string;
  title: string;
  price: number;
  account_level: number;
  rank: string;
  status: string;
  views?: number;
  created_at: string | Date;
  cover_image_id: number | null;
  image_count?: number;
  seller_username?: string;
}

export default function ListingCard({ listing }: { listing: ListingCardData }) {
  const isSell = listing.listing_type === 'sell';

  return (
    <Link
      href={`/listings/${listing.public_id}`}
      className="neon-frame card-lift group flex flex-col overflow-hidden rounded-2xl bg-surface"
    >
      {/* Screenshot */}
      <div className="relative aspect-[16/10] w-full overflow-hidden">
        {listing.cover_image_id ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/images/${listing.cover_image_id}`}
            alt={listing.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          // Generated neon backdrop keeps empty-card slots premium instead of an empty gray box
          <div className="relative h-full w-full">
            <div
              className="absolute inset-0 bg-cover bg-center transition-transform duration-500 group-hover:scale-105"
              style={{ backgroundImage: "url('/card-backdrop.png')" }}
              aria-hidden="true"
            />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-canvas/45 text-brand-200">
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 12h4m2 0h4M8 9.5h.01M16 9.5h.01" />
                <rect x="2" y="6" width="20" height="12" rx="4" />
              </svg>
              <span className="text-[11px] font-bold uppercase tracking-widest text-n-500">
                {listing.rank} · Level {listing.account_level}
              </span>
            </div>
          </div>
        )}
        <span
          className={`absolute left-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white shadow-lg ${
            isSell ? 'bg-emerald-500/120' : 'bg-amber-500/120'
          }`}
        >
          {isSell ? 'For Sale' : 'Wanted'}
        </span>
        {listing.status === 'sold' && (
          <span className="absolute inset-0 flex items-center justify-center bg-slate-900/55 text-lg font-black uppercase tracking-widest text-white backdrop-blur-[2px]">
            Sold
          </span>
        )}
        {(listing.image_count ?? 0) > 1 && (
          <span className="absolute bottom-3 right-3 flex items-center gap-1 rounded-full bg-slate-900/70 px-2.5 py-1 text-[11px] font-semibold text-white">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="7" y="7" width="13" height="13" rx="2" />
              <path d="M3 17V5a2 2 0 0 1 2-2h12" />
            </svg>
            {listing.image_count}
          </span>
        )}
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 text-sm font-bold leading-snug text-n-900 transition-colors group-hover:text-brand-300">
            {listing.title}
          </h3>
          <span className="price-chip shrink-0 rounded-lg px-2.5 py-1 text-sm font-extrabold">
            {formatPKR(listing.price)}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <span className="rounded-md bg-n-100 px-2 py-0.5 text-[11px] font-semibold text-n-500">
            Level {listing.account_level}
          </span>
          <span className="rounded-md border border-brand-500/30 bg-brand-600/15 px-2 py-0.5 text-[11px] font-semibold text-brand-300">
            {listing.rank}
          </span>
        </div>

        <div className="mt-auto flex items-center justify-between border-t border-line/70 pt-3 text-[11px] text-n-400">
          <span>{timeAgo(listing.created_at)}</span>
          {typeof listing.views === 'number' && (
            <span className="flex items-center gap-1">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              {listing.views}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
