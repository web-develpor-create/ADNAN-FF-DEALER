'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import ListingCard, { ListingCardData } from './ListingCard';
import { EmptyState, Spinner } from './ui';
import { RANKS } from '@/lib/validation';

interface Filters {
  q: string;
  type: string;
  minPrice: string;
  maxPrice: string;
  minLevel: string;
  rank: string;
  sort: string;
}

const DEFAULT_FILTERS: Filters = {
  q: '',
  type: 'all',
  minPrice: '',
  maxPrice: '',
  minLevel: '',
  rank: 'all',
  sort: 'newest'
};

const PAGE_SIZE = 24;

export default function ListingsBrowser() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [filters, setFilters] = useState<Filters>({
    ...DEFAULT_FILTERS,
    q: searchParams.get('q') ?? '',
    type: searchParams.get('type') ?? 'all',
    rank: searchParams.get('rank') ?? 'all'
  });
  const [listings, setListings] = useState<ListingCardData[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState(searchParams.get('q') ?? '');

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (filters.q.trim()) params.set('q', filters.q.trim());
    if (filters.type !== 'all') params.set('type', filters.type);
    if (filters.minPrice.trim()) params.set('minPrice', filters.minPrice.trim());
    if (filters.maxPrice.trim()) params.set('maxPrice', filters.maxPrice.trim());
    if (filters.minLevel.trim()) params.set('minLevel', filters.minLevel.trim());
    if (filters.rank !== 'all') params.set('rank', filters.rank);
    params.set('sort', filters.sort);
    params.set('page', String(page));
    params.set('pageSize', String(PAGE_SIZE));
    return params.toString();
  }, [filters, page]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/listings?${queryString}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.ok) {
        setListings(data.listings);
        setTotal(data.total);
        setPages(data.pages);
        if (data.page > data.pages) setPage(data.pages);
      } else {
        setListings([]);
      }
    } catch {
      setListings([]);
    } finally {
      setLoading(false);
    }
  }, [queryString]);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  // keep the URL shareable
  useEffect(() => {
    const url = `/listings${queryString ? `?${queryString}` : ''}`;
    window.history.replaceState(null, '', url);
  }, [queryString]);

  const setFilter = (patch: Partial<Filters>) => {
    setPage(1);
    setFilters((f) => ({ ...f, ...patch }));
  };

  const resetAll = () => {
    setPage(1);
    setFilters(DEFAULT_FILTERS);
    setSearchInput('');
    router.replace('/listings');
  };

  return (
    <div className="mt-6">
      {/* Search bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setFilter({ q: searchInput });
        }}
        className="flex gap-2"
      >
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
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search listings…"
            className="w-full rounded-xl border border-slate-200 py-3 pl-11 pr-4 text-sm outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          />
        </div>
        <button
          type="submit"
          className="rounded-xl bg-brand-600 px-6 py-3 text-sm font-bold text-white shadow-md transition-colors hover:bg-brand-700"
        >
          Search
        </button>
      </form>

      {/* Filters */}
      <div className="mt-4 grid grid-cols-2 gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-4 sm:grid-cols-3 lg:grid-cols-6">
        <label className="block">
          <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Type
          </span>
          <select
            value={filters.type}
            onChange={(e) => setFilter({ type: e.target.value })}
            className="w-full rounded-lg border border-slate-200 bg-surface px-2.5 py-2 text-sm outline-none focus:border-brand-500"
          >
            <option value="all">All types</option>
            <option value="sell">For sale</option>
            <option value="buy">Wanted</option>
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Min price (PKR)
          </span>
          <input
            type="number"
            min="0"
            value={filters.minPrice}
            onChange={(e) => setFilter({ minPrice: e.target.value })}
            placeholder="0"
            className="w-full rounded-lg border border-slate-200 bg-surface px-2.5 py-2 text-sm outline-none focus:border-brand-500"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Max price (PKR)
          </span>
          <input
            type="number"
            min="0"
            value={filters.maxPrice}
            onChange={(e) => setFilter({ maxPrice: e.target.value })}
            placeholder="Any"
            className="w-full rounded-lg border border-slate-200 bg-surface px-2.5 py-2 text-sm outline-none focus:border-brand-500"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Min level
          </span>
          <input
            type="number"
            min="1"
            max="200"
            value={filters.minLevel}
            onChange={(e) => setFilter({ minLevel: e.target.value })}
            placeholder="Any"
            className="w-full rounded-lg border border-slate-200 bg-surface px-2.5 py-2 text-sm outline-none focus:border-brand-500"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Rank
          </span>
          <select
            value={filters.rank}
            onChange={(e) => setFilter({ rank: e.target.value })}
            className="w-full rounded-lg border border-slate-200 bg-surface px-2.5 py-2 text-sm outline-none focus:border-brand-500"
          >
            <option value="all">Any rank</option>
            {RANKS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Sort by
          </span>
          <select
            value={filters.sort}
            onChange={(e) => setFilter({ sort: e.target.value })}
            className="w-full rounded-lg border border-slate-200 bg-surface px-2.5 py-2 text-sm outline-none focus:border-brand-500"
          >
            <option value="newest">Newest first</option>
            <option value="price-asc">Price: low → high</option>
            <option value="price-desc">Price: high → low</option>
            <option value="level-desc">Highest level</option>
          </select>
        </label>
      </div>

      {/* Results meta */}
      <div className="mt-6 flex items-center justify-between">
        <p className="text-sm text-slate-500">
          {loading && !listings ? (
            <span className="inline-flex items-center gap-2">
              <Spinner className="text-brand-600" /> Loading listings…
            </span>
          ) : (
            <>
              <strong className="font-bold text-slate-900">{total}</strong>{' '}
              {total === 1 ? 'listing' : 'listings'} found
            </>
          )}
        </p>
        <button
          onClick={resetAll}
          className="text-sm font-semibold text-brand-600 transition-colors hover:text-brand-800"
        >
          Reset filters
        </button>
      </div>

      {/* Grid */}
      <div className="mt-4 min-h-[300px]">
        {loading && !listings ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="overflow-hidden rounded-2xl border border-slate-100 bg-surface shadow-card">
                <div className="skeleton aspect-[16/10] w-full rounded-none" />
                <div className="space-y-3 p-4">
                  <div className="skeleton h-4 w-3/4" />
                  <div className="skeleton h-4 w-1/2" />
                  <div className="flex gap-2">
                    <div className="skeleton h-5 w-16 rounded-md" />
                    <div className="skeleton h-5 w-20 rounded-md" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : listings && listings.length > 0 ? (
          <div
            className={`grid grid-cols-1 gap-5 transition-opacity duration-200 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${
              loading ? 'opacity-50' : 'opacity-100'
            }`}
          >
            {listings.map((listing) => (
              <ListingCard key={listing.id} listing={listing} />
            ))}
          </div>
        ) : (
          !loading &&
          listings && (
            <EmptyState
              title="No listings match your filters"
              description="Try widening your price range, changing rank, or clearing the search keyword."
            />
          )
        )}
      </div>

      {/* Pagination */}
      {pages > 1 && (
        <div className="mt-10 flex items-center justify-center gap-2">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-40"
          >
            Previous
          </button>
          {Array.from({ length: Math.min(pages, 7) }).map((_, i) => {
            const p = i + 1;
            return (
              <button
                key={p}
                onClick={() => setPage(p)}
                className={`h-10 w-10 rounded-lg text-sm font-bold transition-colors ${
                  p === page
                    ? 'bg-brand-600 text-white shadow-md'
                    : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {p}
              </button>
            );
          })}
          <button
            onClick={() => setPage((p) => Math.min(pages, p + 1))}
            disabled={page >= pages}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
