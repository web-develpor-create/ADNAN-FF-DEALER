import { Suspense } from 'react';
import ListingsBrowser from '@/components/ListingsBrowser';
import { ListingCardSkeleton } from '@/components/ui';

export const metadata = {
  title: 'Browse Free Fire IDs',
  description:
    'Search and filter Free Fire IDs for sale — filter by price in PKR, account level, rank and listing type.'
};

export default function ListingsPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-hero font-black italic tracking-tight text-slate-900">Browse Free Fire IDs</h1>
      <p className="mt-1.5 text-sm text-slate-500">
        Real screenshots for every ID. Use the filters to find exactly what you need.
      </p>

      <Suspense
        fallback={
          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <ListingCardSkeleton key={i} />
            ))}
          </div>
        }
      >
        <ListingsBrowser />
      </Suspense>
    </div>
  );
}
