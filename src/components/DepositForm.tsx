'use client';

import { useRef, useState, FormEvent } from 'react';
import { formatPKR } from '@/lib/format';

export interface PayMethod {
  key: 'jazzcash' | 'easypaisa';
  label: string;
  number: string;
}

interface Props {
  methods: PayMethod[];
  accountHolderName: string;
}

/**
 * Customer "Add Funds" form — the full manual payment workflow:
 * amount -> JazzCash/EasyPaisa -> admin-configured payment number +
 * account holder name -> customer pays manually -> sender name +
 * transaction reference + ORIGINAL payment screenshot -> submit.
 * The request is stored PENDING; nothing is ever credited automatically.
 */
export default function DepositForm({ methods, accountHolderName }: Props) {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayMethod['key']>(methods[0]?.key ?? 'jazzcash');
  const [senderName, setSenderName] = useState('');
  const [trxRef, setTrxRef] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selected = methods.find((m) => m.key === method);

  function pickFile(f: File | null) {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) {
      setError('The screenshot exceeds the 5 MB size limit');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) {
      setError('Only JPG, PNG or WebP screenshots are allowed');
      return;
    }
    setError('');
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
  }

  function clearFile() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file) {
      setError('Upload the ORIGINAL payment screenshot — it is required');
      return;
    }
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const form = new FormData();
      form.set('amount', amount);
      form.set('method', method);
      form.set('sender_name', senderName);
      form.set('trx_ref', trxRef);
      form.set('screenshot', file);
      const res = await fetch('/api/wallet/deposits', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Failed to submit the deposit request');
      } else {
        setSuccess(
          `${data.message} Your deposit request ID is ${data.requestCode} — keep it for reference.`
        );
        setAmount('');
        setSenderName('');
        setTrxRef('');
        clearFile();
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
        <strong className="font-bold text-amber-500">Add funds is currently unavailable.</strong> No
        payment method has been configured yet. Please{' '}
        <a href="/chat" className="font-semibold text-brand-600 hover:underline">
          contact the admin in chat
        </a>{' '}
        to arrange a manual wallet deposit.
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {/* Step 1: amount */}
      <div>
        <label htmlFor="dep-amount" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
          1 · Deposit amount (PKR)
        </label>
        <input
          id="dep-amount"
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

      {/* Step 2: method */}
      <div>
        <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
          2 · Payment method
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

      {/* Step 3: pay to the ADMIN-CONFIGURED account */}
      {selected && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/8 p-4 text-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-500">
            3 · Send the payment to this account
          </p>
          <p className="mt-1 font-mono text-lg font-black tracking-wide text-slate-900">{selected.number}</p>
          {accountHolderName && (
            <p className="mt-0.5 text-xs font-semibold text-slate-600">
              Account holder: <span className="font-bold">{accountHolderName}</span>
            </p>
          )}
          <p className="mt-1.5 text-xs text-slate-500">
            Transfer the exact amount from your own account, keep the receipt screenshot, then complete
            step 4. Payments to any other number cannot be credited.
          </p>
        </div>
      )}

      {/* Step 4: evidence */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
          4 · Your payment details
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="dep-sender" className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">
              Sender / account holder name
            </label>
            <input
              id="dep-sender"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Name on the paying account"
              className="w-full rounded-lg border border-slate-200 bg-surface px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
            />
          </div>
          <div>
            <label htmlFor="dep-ref" className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">
              Transaction / reference ID
            </label>
            <input
              id="dep-ref"
              type="text"
              required
              minLength={4}
              maxLength={100}
              value={trxRef}
              onChange={(e) => setTrxRef(e.target.value)}
              placeholder="e.g. TXN-8812345"
              className="w-full rounded-lg border border-slate-200 bg-surface px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
            />
          </div>
        </div>

        <div>
          <label htmlFor="dep-shot" className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">
            Original payment screenshot (required)
          </label>
          <input
            id="dep-shot"
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
            className="w-full cursor-pointer rounded-lg border border-dashed border-slate-300 bg-surface px-3 py-2.5 text-xs text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-600 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white"
          />
          {previewUrl && (
            <div className="mt-2 flex items-center gap-3">
              {/* Client-side preview only; the server never trusts this file name/type. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewUrl} alt="Screenshot preview" className="h-16 w-24 rounded-lg border border-slate-200 object-cover" />
              <div className="min-w-0 text-xs text-slate-500">
                <p className="truncate font-semibold text-slate-700">{file?.name}</p>
                <p>{((file?.size ?? 0) / 1024).toFixed(0)} KB</p>
                <button type="button" onClick={clearFile} className="font-bold text-red-500 hover:underline">
                  Remove
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* FRAUD WARNING — required notice */}
      <div className="rounded-xl border border-red-300 bg-red-500/8 p-4">
        <p className="text-xs font-black uppercase tracking-wider text-red-500">
          Important payment warning
        </p>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
          Only original and genuine payment screenshots are accepted. Fake, edited, manipulated or
          reused screenshots are strictly prohibited. Confirmed payment fraud may result in permanent
          account suspension after admin review.
        </p>
        <p className="mt-1 text-[11px] text-slate-500">
          Every submission is checked for duplicate references and reused screenshots. If your deposit
          is wrongly rejected you can appeal by replying in the admin chat.
        </p>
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
        {busy ? 'Submitting…' : `Submit deposit request${amount ? ` of ${formatPKR(Number(amount) || 0)}` : ''}`}
      </button>
      <p className="text-center text-xs text-slate-400">
        Requests are reviewed by the admin against the real payment account — never credited
        automatically.
      </p>
    </form>
  );
}
