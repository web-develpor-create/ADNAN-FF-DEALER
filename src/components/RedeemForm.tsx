'use client';

import { useState, FormEvent } from 'react';

/**
 * Customer gift card redemption form. Talks to /api/gift-cards/redeem —
 * server-side validation, rate limiting and exactly-once redemption.
 */
export default function RedeemForm() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState<{
    name: string;
    description: string;
    price: number;
    rewardCredited: number;
    newBalance: number | null;
  } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSuccess(null);
    try {
      const res = await fetch('/api/gift-cards/redeem', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Redemption failed');
      } else {
        setSuccess(data.card);
        setCode('');
      }
    } catch {
      setError('Network error — please try again');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="redeem-code" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
            Gift card code
          </label>
          <input
            id="redeem-code"
            type="text"
            required
            minLength={3}
            maxLength={120}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="e.g. FF-DIAM-8812"
            className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3.5 font-mono text-base font-bold uppercase tracking-wider text-slate-800 outline-none transition-colors placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
          />
        </div>
        {error && (
          <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-500">
            {error}
          </p>
        )}
        {success && (
          <div className="rounded-xl bg-emerald-500/10 px-4 py-4">
            <p className="text-sm font-black text-emerald-600">Redeemed successfully!</p>
            <p className="mt-1 text-sm font-bold text-slate-800">{success.name}</p>
            {success.description && (
              <p className="mt-0.5 text-xs text-slate-500">{success.description}</p>
            )}
            {success.rewardCredited > 0 ? (
              <p className="mt-2 rounded-lg bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-700">
                Reward credited: PKR {success.rewardCredited.toLocaleString('en-PK')}
                {success.newBalance !== null
                  ? ` — wallet balance now PKR ${success.newBalance.toLocaleString('en-PK')}`
                  : ''}
              </p>
            ) : (
              <p className="mt-2 text-xs text-slate-400">
                This code has been marked as used and recorded in the redemption history.
              </p>
            )}
          </div>
        )}
        <button
          type="submit"
          disabled={busy}
          className="glow-accent w-full rounded-xl bg-brand-600 py-3.5 text-sm font-bold text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
        >
          {busy ? 'Checking…' : 'Redeem gift card'}
        </button>
        <p className="text-center text-xs text-slate-400">
          Codes can be redeemed exactly once. Re-used or unknown codes are rejected by the server.
        </p>
      </form>
    </div>
  );
}
