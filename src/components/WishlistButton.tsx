'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

/**
 * Heart toggle on the listing detail page. Saves/removes the listing for
 * the signed-in customer via /api/wishlist/[listingId]. Guests are routed
 * to sign-in (server sends `isSignedIn`).
 */
export default function WishlistButton({
  listingId,
  initialSaved,
  isSignedIn
}: {
  listingId: number;
  initialSaved: boolean;
  isSignedIn: boolean;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(initialSaved);
  const [busy, setBusy] = useState(false);
  const [pulse, setPulse] = useState(false);

  async function toggle() {
    if (!isSignedIn) {
      router.push(`/login?next=/listings`);
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/wishlist/${listingId}`, {
        method: saved ? 'DELETE' : 'POST'
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setSaved(!saved);
        setPulse(true);
        setTimeout(() => setPulse(false), 600);
        router.refresh();
      }
    } catch {
      /* silent — the state stays consistent with the server */
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      onClick={toggle}
      disabled={busy}
      aria-pressed={saved}
      aria-label={saved ? 'Remove from wishlist' : 'Save to wishlist'}
      title={saved ? 'Remove from wishlist' : 'Save to wishlist'}
      className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-all ${
        saved
          ? 'border-red-200 bg-red-500/10 text-red-500'
          : 'border-slate-200 bg-surface text-slate-400 hover:border-red-200 hover:text-red-400'
      } ${pulse ? 'animate-pulse-soft scale-110' : ''} ${busy ? 'opacity-60' : ''}`}
    >
      <svg
        width="19"
        height="19"
        viewBox="0 0 24 24"
        fill={saved ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 21s-8-4.6-10-9.5C.7 8 2.6 4.5 6.2 4.5c2.3 0 4.2 1.3 5.8 3.3 1.6-2 3.5-3.3 5.8-3.3 3.6 0 5.5 3.5 4.2 7-2 4.9-10 9.5-10 9.5Z" />
      </svg>
    </button>
  );
}
