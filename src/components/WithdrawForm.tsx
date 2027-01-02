'use client';

import { useState, FormEvent } from 'react';
import { formatPKR } from '@/lib/format';

interface Props {
  limits: { min: number; max: number };
  available: number;
}

/**
 * Customer "Withdraw Funds" form. Validates the admin-configured limits
 * client-side for UX; the authoritative balance/limit checks run on the
 * server (advisory-locked). The requested amount is HELD immediately and
 * shown as pending until the admin pays it out and marks it PAID.
 */
export default function WithdrawForm({ limits, available }: Props) {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'jazzcash' | 'easypaisa'>('jazzcash');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [instructions, setInstructions] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await fetch('/api/wallet/withdrawals', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          amount: Number(amount),
          method,
          account_number: accountNumber,
          account_holder_name: accountHolder,
          instructions
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Failed to submit the withdrawal request');
      } else {
        setSuccess(`${data.message} Your withdrawal request ID is ${data.requestCode}.`);
        setAmount('');
        setAccountNumber('');
        setAccountHolder('');
        setInstructions('');
      }
    } catch {
      setError('Network error — please try again');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="rounded-xl border border-brand-100 bg-brand-500/8 px-4 py-3 text-xs text-slate-600">
        Available balance: <span className="font-black text-brand-700">{formatPKR(available)}</span>
        <span className="text-slate-400">
          {' '}· limits {formatPKR(limits.min)} – {formatPKR(limits.max)}
        </span>
      </div>

      <div>
        <label htmlFor="wd-amount" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
          Withdrawal amount (PKR)
        </label>
        <input
          id="wd-amount"
          type="number"
          min={limits.min}
          max={Math.min(limits.max, Math.max(available, 0))}
          step={1}
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={`Between ${limits.min} and ${limits.max}`}
          className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none transition-colors placeholder:font-normal placeholder:text-slate-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
        />
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
          Payout method
        </span>
        <div className="grid grid-cols-2 gap-2">
          {(['jazzcash', 'easypaisa'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMethod(m)}
              className={`rounded-xl border px-4 py-3 text-sm font-bold transition-colors ${
                method === m
                  ? 'border-brand-500 bg-brand-500/10 text-brand-700'
                  : 'border-slate-200 bg-surface text-slate-600 hover:border-brand-300'
              }`}
            >
              {m === 'jazzcash' ? 'JazzCash' : 'EasyPaisa'}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="wd-account" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
            Receiving account number
          </label>
          <input
            id="wd-account"
            type="text"
            required
            pattern="\d{9,15}"
            title="9-15 digits, no spaces"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value.replace(/[^\d]/g, ''))}
            placeholder="03XXXXXXXXX"
            className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none transition-colors placeholder:font-normal placeholder:text-slate-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
          />
        </div>
        <div>
          <label htmlFor="wd-holder" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
            Account holder name
          </label>
          <input
            id="wd-holder"
            type="text"
            required
            minLength={2}
            maxLength={60}
            value={accountHolder}
            onChange={(e) => setAccountHolder(e.target.value)}
            placeholder="Name registered on the account"
            className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none transition-colors placeholder:font-normal placeholder:text-slate-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
          />
        </div>
      </div>

      <div>
        <label htmlFor="wd-notes" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
          Instructions for the admin (optional)
        </label>
        <textarea
          id="wd-notes"
          rows={2}
          maxLength={300}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          placeholder="Anything the admin should know about the payout"
          className="w-full resize-none rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm text-slate-800 outline-none transition-colors placeholder:font-normal placeholder:text-slate-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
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
        {busy ? 'Submitting…' : `Request withdrawal${amount ? ` of ${formatPKR(Number(amount) || 0)}` : ''}`}
      </button>
      <p className="text-center text-xs text-slate-400">
        The amount is held immediately so it cannot be spent twice. The admin sends the payment
        manually and marks it PAID — rejected requests release the hold.
      </p>
    </form>
  );
}
