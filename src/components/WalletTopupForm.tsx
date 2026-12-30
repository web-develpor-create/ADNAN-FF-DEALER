'use client';

import { useRouter } from 'next/navigation';
import { useState, FormEvent } from 'react';
import { formatPKR } from '@/lib/format';

interface MethodOption {
  key: 'jazzcash' | 'easypaisa';
  label: string;
  number: string;
}

/**
 * Customer wallet top-up request form. Submits a PENDING request through
 * /api/wallet/topup — the balance is credited ONLY after the admin
 * verifies the payment (never automatically).
 */
export default function WalletTopupForm({ methods }: { methods: MethodOption[] }) {
  const router = useRouter();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<MethodOption['key']>(methods[0]?.key ?? 'jazzcash');
  const [senderRef, setSenderRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const selected = methods.find((m) => m.key === method);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await fetch('/api/wallet/topup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ amount: Number(amount), method, sender_ref: senderRef })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Failed to submit the request');
      } else {
        setSuccess(data.message);
        setAmount('');
        setSenderRef('');
        router.refresh();
      }
    } catch {
      setError('Network error — please try again');
    } finally {
      setBusy(false);
    }
  }

  if (methods.length === 0) {
    return (
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-4 text-sm text-slate-600">
        <strong className="font-bold text-amber-500">Wallet top-ups are currently unavailable.</strong>{' '}
        No payment method has been configured yet. Please{' '}
        <a href="/chat" className="font-semibold text-brand-600 hover:underline">
          contact the admin in chat
        </a>{' '}
        to arrange a manual wallet top-up.
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="topup-amount" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
          Amount (PKR)
        </label>
        <input
          id="topup-amount"
          type="number"
          min={100}
          max={500000}
          step={1}
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="e.g. 1000"
          className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none transition-colors placeholder:font-normal placeholder:text-slate-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
        />
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
          Payment method
        </span>
        <div className="grid grid-cols-2 gap-2">
          {methods.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => setMethod(m.key)}
              className={`rounded-xl border px-4 py-3 text-sm font-bold transition-colors ${
                method === m.key
                  ? 'border-brand-500 bg-brand-500/10 text-brand-700'
                  : 'border-slate-200 bg-surface text-slate-600 hover:border-brand-300'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {selected && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/8 p-4 text-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-500">
            Send payment to
          </p>
          <p className="mt-1 font-mono text-base font-bold text-slate-800">{selected.number}</p>
          <p className="mt-1 text-xs text-slate-500">
            Transfer the exact amount, then enter the sender number or transaction ID below. The
            admin verifies every payment before your balance is updated.
          </p>
        </div>
      )}

      <div>
        <label htmlFor="topup-ref" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
          Sender number / transaction ID
        </label>
        <input
          id="topup-ref"
          type="text"
          required
          minLength={4}
          maxLength={100}
          value={senderRef}
          onChange={(e) => setSenderRef(e.target.value)}
          placeholder="e.g. 03001234567 or TRX-881234"
          className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none transition-colors placeholder:font-normal placeholder:text-slate-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
        />
      </div>

      {error && (
        <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-500">{error}</p>
      )}
      {success && (
        <p className="rounded-xl bg-emerald-500/10 px-4 py-3 text-sm font-semibold text-emerald-600">
          {success}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="glow-accent w-full rounded-xl bg-brand-600 py-3.5 text-sm font-bold text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
      >
        {busy ? 'Submitting…' : `Request top-up${amount ? ` of ${formatPKR(Number(amount) || 0)}` : ''}`}
      </button>
      <p className="text-center text-xs text-slate-400">
        Requests are reviewed by the admin — never credited automatically.
      </p>
    </form>
  );
}
