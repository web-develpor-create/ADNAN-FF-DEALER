'use client';

import { useRouter } from 'next/navigation';
import { useState, FormEvent } from 'react';
import { formatPKR } from '@/lib/format';

export interface TopupPackage {
  id: number;
  name: string;
  diamonds: number;
  price: number;
}

/**
 * Customer diamond top-up order form. The chosen package is paid from the
 * wallet balance at submission (server-side, single transaction); the admin
 * then tops up the diamonds on the provided Free Fire UID.
 */
export default function TopupOrderForm({
  packages,
  available
}: {
  packages: TopupPackage[];
  available: number;
}) {
  const router = useRouter();
  const [packageId, setPackageId] = useState<number | null>(packages[0]?.id ?? null);
  const [ffUid, setFfUid] = useState('');
  const [ffNick, setFfNick] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState<{ requestCode: string; diamonds: number; price: number } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!packageId) return;
    setBusy(true);
    setError('');
    setSuccess(null);
    try {
      const res = await fetch('/api/topup-orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ packageId, ff_uid: ffUid, ff_nickname: ffNick, note })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Failed to place the order');
      } else {
        setSuccess({
          requestCode: data.requestCode,
          diamonds: data.diamonds,
          price: data.price
        });
        setFfUid('');
        setFfNick('');
        setNote('');
        router.refresh();
      }
    } catch {
      setError('Network error — please try again');
    } finally {
      setBusy(false);
    }
  }

  if (packages.length === 0) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-5 text-center shadow-card">
        <p className="text-sm font-bold text-slate-700">No diamond packages are available right now</p>
        <p className="mt-1 text-xs text-slate-400">
          Packages appear here as soon as the admin publishes real ones.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-surface p-5 shadow-card">
      <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">Order a top-up</h2>
      <p className="mt-1 text-xs text-slate-400">
        Paid instantly from your wallet balance (available: {formatPKR(available)}).
      </p>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {packages.map((p) => (
          <button
            type="button"
            key={p.id}
            onClick={() => setPackageId(p.id)}
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
              packageId === p.id
                ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-100'
                : 'border-slate-200 bg-surface hover:border-brand-300'
            }`}
          >
            <span>
              <span className="block text-sm font-bold text-slate-800">{p.name}</span>
              <span className="block text-[11px] font-semibold text-brand-600">
                {p.diamonds.toLocaleString('en-PK')} diamonds
              </span>
            </span>
            <span className="text-sm font-black text-slate-900">{formatPKR(p.price)}</span>
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        <div>
          <label htmlFor="ff-uid" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
            Free Fire account UID
          </label>
          <input
            id="ff-uid"
            type="text"
            inputMode="numeric"
            required
            pattern="\d{6,12}"
            maxLength={12}
            value={ffUid}
            onChange={(e) => setFfUid(e.target.value.replace(/[^\d]/g, ''))}
            placeholder="e.g. 1234567890"
            className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 font-mono text-sm font-bold text-slate-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
          />
          <p className="mt-1 text-[11px] text-slate-400">
            Open Free Fire → Profile to find your UID. Diamonds are delivered to this UID.
          </p>
        </div>
        <div>
          <label htmlFor="ff-nickname" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
            Free Fire nickname
          </label>
          <input
            id="ff-nickname"
            type="text"
            required
            minLength={2}
            maxLength={30}
            value={ffNick}
            onChange={(e) => setFfNick(e.target.value)}
            placeholder="e.g. ADNAN GAMING"
            className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-bold text-slate-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
          />
          <p className="mt-1 text-[11px] text-slate-400">
            Your exact in-game name. It helps the admin confirm the right account before delivering.
          </p>
        </div>
        <textarea
          rows={2}
          maxLength={200}
          placeholder="Note for the admin (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
        />
        {error && (
          <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-500">{error}</p>
        )}
        {success && (
          <div className="rounded-xl bg-emerald-500/10 px-4 py-4">
            <p className="text-sm font-black text-emerald-600">Order placed — {success.requestCode}</p>
            <p className="mt-1 text-xs text-slate-600">
              Paid {formatPKR(success.price)} from your wallet for {success.diamonds.toLocaleString('en-PK')}{' '}
              diamonds. The admin will deliver them to your UID and the order status will update here.
            </p>
          </div>
        )}
        <button
          type="submit"
          disabled={busy || !packageId}
          className="glow-accent w-full rounded-xl bg-brand-600 py-3.5 text-sm font-bold text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
        >
          {busy ? 'Placing order…' : 'Order & pay from wallet'}
        </button>
      </div>
    </form>
  );
}
