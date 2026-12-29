import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center sm:px-6">
      <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-brand-50 text-brand-500">
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
          <circle cx="11" cy="11" r="7" />
          <path d="m21 21-4.3-4.3" />
        </svg>
      </span>
      <h1 className="mt-6 text-4xl font-hero font-black italic tracking-tight text-slate-900">404</h1>
      <p className="mt-2 text-base font-semibold text-slate-700">
        This page or listing doesn&apos;t exist
      </p>
      <p className="mx-auto mt-2 max-w-sm text-sm text-slate-500">
        The Free Fire ID you are looking for may have been sold or removed by the
        seller. Browse the marketplace for similar accounts.
      </p>
      <div className="mt-8 flex justify-center gap-3">
        <Link
          href="/listings"
          className="rounded-xl bg-brand-600 px-6 py-3 text-sm font-bold text-white shadow-lg transition-colors hover:bg-brand-700"
        >
          Browse listings
        </Link>
        <Link
          href="/"
          className="rounded-xl border border-slate-200 px-6 py-3 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
        >
          Back home
        </Link>
      </div>
    </div>
  );
}
