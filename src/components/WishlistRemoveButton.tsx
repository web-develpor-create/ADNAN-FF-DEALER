'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

/**
 * Remove-from-wishlist button (customer wishlist page + listing detail).
 * Talks to /api/wishlist/[listingId] DELETE — user-specific server logic.
 */
export default function WishlistRemoveButton({
  listingId,
  compact = false
}: {
  listingId: number;
  compact?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [removed, setRemoved] = useState(false);

  async function remove() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/wishlist/${listingId}`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setRemoved(true);
        router.refresh();
      }
    } catch {
      /* keep button state; the server call can be retried */
    } finally {
      setBusy(false);
    }
  }

  if (removed) {
    return (
      <span className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-400">
        Removed
      </span>
    );
  }

  if (compact) {
    return (
      <button
        onClick={remove}
        disabled={busy}
        aria-label="Remove from wishlist"
        title="Remove from wishlist"
        className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
          busy ? 'text-slate-300' : 'text-red-500 hover:bg-red-500/10'
        }`}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 21s-8-4.6-10-9.5C.7 8 2.6 4.5 6.2 4.5c2.3 0 4.2 1.3 5.8 3.3 1.6-2 3.5-3.3 5.8-3.3 3.6 0 5.5 3.5 4.2 7-2 4.9-10 9.5-10 9.5Z" />
        </svg>
      </button>
    );
  }

  return (
    <button
      onClick={remove}
      disabled={busy}
      className="w-full rounded-xl border border-red-200 py-2.5 text-xs font-bold text-red-500 transition-colors hover:bg-red-500/10 disabled:opacity-60"
    >
      {busy ? 'Removing…' : 'Remove from wishlist'}
    </button>
  );
}
