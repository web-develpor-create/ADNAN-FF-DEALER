'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Spinner, InlineError } from './ui';

/**
 * "Buy this ID" — initiates the Buy ID process on a published listing.
 * Calls the server (which validates everything and inserts the automated
 * admin chat notification) and then opens the customer's existing chat.
 * Renders nothing unless the server page decides the action is available.
 */
export default function BuyButton({
  listingPublicId,
  isSignedIn
}: {
  listingPublicId: string;
  isSignedIn: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isSignedIn) {
    return (
      <div className="space-y-2.5">
        <Link
          href={`/login?next=/listings/${listingPublicId}`}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 text-sm font-bold text-white shadow-lg transition-all hover:bg-emerald-700 hover:shadow-xl"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="9" cy="21" r="1" />
            <circle cx="20" cy="21" r="1" />
            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
          </svg>
          Sign in to buy this ID
        </Link>
        <p className="text-center text-[11px] text-slate-400">
          Buying is free — the admin coordinates the safe handover in private chat.
        </p>
      </div>
    );
  }

  async function startBuy() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/listings/${listingPublicId}/buy-request`, { method: 'POST' });
      const data = await res.json();
      if (data.ok) {
        // The automated BUY notification is now in this customer's chat thread.
        router.push('/chat');
        router.refresh();
      } else {
        setError(data.error ?? 'Could not start the buy request');
        setPending(false);
      }
    } catch {
      setError('Network error. Please try again.');
      setPending(false);
    }
  }

  return (
    <div className="space-y-2.5">
      <button
        type="button"
        onClick={startBuy}
        disabled={pending}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 text-sm font-bold text-white shadow-lg transition-all hover:bg-emerald-700 hover:shadow-xl disabled:opacity-60"
      >
        {pending ? (
          <Spinner />
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="9" cy="21" r="1" />
            <circle cx="20" cy="21" r="1" />
            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
          </svg>
        )}
        {pending ? 'Sending request…' : 'Buy this ID'}
      </button>
      <p className="text-center text-[11px] text-slate-400">
        Instantly notifies our admin in your private chat — the safe handover is coordinated there.
      </p>
      <InlineError message={error} />
    </div>
  );
}
