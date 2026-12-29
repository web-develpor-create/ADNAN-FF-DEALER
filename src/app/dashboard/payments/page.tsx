'use client';

import { useCallback, useEffect, useState } from 'react';
import { Spinner, InlineError, EmptyState } from '@/components/ui';
import { formatPKR, formatDateTime } from '@/lib/format';
import { PAYMENT_METHODS } from '@/lib/validation';

interface Payment {
  id: number;
  listing_id: number | null;
  listing_public_id: string | null;
  listing_title: string | null;
  buyer_name: string;
  seller_name: string;
  amount: number;
  method: string;
  status: 'pending' | 'completed' | 'refunded';
  notes: string | null;
  created_at: string;
}

interface ListingOption {
  id: number;
  public_id: string;
  title: string;
}

const STATUS_STYLES: Record<string, string> = {
  pending: 'bg-amber-500/12 text-amber-400 ring-amber-200',
  completed: 'bg-emerald-500/12 text-emerald-400 ring-emerald-200',
  refunded: 'bg-slate-100 text-slate-500 ring-slate-200'
};

export default function PaymentsPage() {
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [listings, setListings] = useState<ListingOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Record modal state
  const [showModal, setShowModal] = useState(false);
  const [listingId, setListingId] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [sellerName, setSellerName] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    try {
      const [pRes, lRes] = await Promise.all([
        fetch('/api/admin/payments', { cache: 'no-store' }),
        fetch('/api/admin/listings', { cache: 'no-store' })
      ]);
      const pData = await pRes.json();
      const lData = await lRes.json();
      if (pData.ok) setPayments(pData.payments);
      else setError(pData.error);
      if (lData.ok) setListings(lData.listings);
    } catch {
      setError('Failed to load payments');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function recordPayment(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: listingId ? Number(listingId) : null,
          buyerName,
          sellerName,
          amount: Number(amount),
          method,
          notes
        })
      });
      const data = await res.json();
      if (data.ok) {
        setShowModal(false);
        setListingId('');
        setBuyerName('');
        setSellerName('');
        setAmount('');
        setNotes('');
        await load();
      } else {
        setError(data.error ?? 'Failed to record payment');
      }
    } catch {
      setError('Network error');
    } finally {
      setBusy(false);
    }
  }

  async function updateStatus(payment: Payment, status: string) {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/payments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentId: payment.id, status })
      });
      const data = await res.json();
      if (data.ok) await load();
      else setError(data.error);
    } finally {
      setBusy(false);
    }
  }

  async function removePayment(payment: Payment) {
    if (!confirm(`Delete the payment record of ${formatPKR(payment.amount)} (${payment.buyer_name} → ${payment.seller_name})?`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/payments?paymentId=${payment.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.ok) await load();
      else setError(data.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-hero font-black italic tracking-tight text-slate-900">Payment records</h1>
          <p className="mt-1 text-sm text-slate-500">
            Your real deal ledger — record every completed trade with buyer, seller and method.
          </p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="rounded-xl bg-brand-600 px-5 py-3 text-sm font-bold text-white shadow-lg transition-colors hover:bg-brand-700"
        >
          + Record payment
        </button>
      </div>

      <InlineError message={error} />

      <div className="mt-5 overflow-hidden rounded-2xl border border-slate-100 bg-surface shadow-card">
        {payments === null ? (
          <div className="flex justify-center py-16">
            <Spinner className="text-brand-600" />
          </div>
        ) : payments.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No payment records yet"
              description="Record your first deal using the button above. This is your real transaction ledger — nothing here is simulated."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-left text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="px-4 py-3">Deal</th>
                  <th className="px-4 py-3">Listing</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {payments.map((p) => (
                  <tr key={p.id} className="transition-colors hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">
                        {p.buyer_name} → {p.seller_name}
                      </div>
                      {p.notes && <div className="mt-0.5 max-w-[220px] truncate text-xs text-slate-400">{p.notes}</div>}
                    </td>
                    <td className="px-4 py-3">
                      {p.listing_public_id ? (
                        <a
                          href={`/listings/${p.listing_public_id}`}
                          className="font-mono text-xs font-bold text-brand-600 hover:underline"
                        >
                          {p.listing_public_id}
                        </a>
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-bold text-brand-700">{formatPKR(p.amount)}</td>
                    <td className="px-4 py-3 text-slate-600">{p.method}</td>
                    <td className="px-4 py-3 text-xs text-slate-400">{formatDateTime(p.created_at)}</td>
                    <td className="px-4 py-3">
                      <select
                        value={p.status}
                        onChange={(e) => updateStatus(p, e.target.value)}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ring-1 outline-none ${STATUS_STYLES[p.status]}`}
                      >
                        <option value="pending">Pending</option>
                        <option value="completed">Completed</option>
                        <option value="refunded">Refunded</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => removePayment(p)}
                        disabled={busy}
                        className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-bold text-red-400 transition-colors hover:bg-red-500/12 disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Record modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 animate-fade-in"
          onClick={() => !busy && setShowModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-slate-900">Record a payment</h3>
            <p className="mt-1 text-xs text-slate-400">
              Log a real deal that happened outside the site (JazzCash, Easypaisa, bank, cash).
            </p>
            <form onSubmit={recordPayment} className="mt-4 space-y-3.5">
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-slate-700">
                  Link to listing (optional)
                </span>
                <select
                  value={listingId}
                  onChange={(e) => setListingId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-brand-500"
                >
                  <option value="">No specific listing</option>
                  {listings.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.public_id} — {l.title.slice(0, 40)}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-700">Buyer name *</span>
                  <input
                    required
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-brand-500"
                    placeholder="Who paid"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-700">Seller name *</span>
                  <input
                    required
                    value={sellerName}
                    onChange={(e) => setSellerName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-brand-500"
                    placeholder="Who received"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-700">Amount (PKR) *</span>
                  <input
                    required
                    type="number"
                    min={1}
                    max={5000000}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-brand-500"
                    placeholder="15000"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-700">Method *</span>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-2.5 text-sm outline-none focus:border-brand-500"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-slate-700">Notes</span>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full resize-none rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-brand-500"
                  placeholder="Transaction ID, phone number used, etc."
                />
              </label>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  disabled={busy}
                  className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-60"
                >
                  {busy && <Spinner />}
                  Save record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
