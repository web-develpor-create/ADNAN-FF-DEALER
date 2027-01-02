'use client';

import { useRouter } from 'next/navigation';
import { useState, FormEvent } from 'react';
import { formatPKR, formatDateTime } from '@/lib/format';

export interface TopupOrderRow {
  id: number;
  requestCode: string;
  customerName: string;
  packageName: string;
  diamonds: number;
  price: number;
  ffUid: string;
  ffNickname: string | null;
  note: string | null;
  status: string;
  adminNote: string | null;
  createdAt: string;
}

export interface TopupPackageRow {
  id: number;
  name: string;
  diamonds: number;
  price: number;
  active: boolean;
  ordersTotal: number;
}

const STATUS_BADGE: Record<string, string> = {
  pending: 'bg-amber-500/12 text-amber-500',
  completed: 'bg-emerald-500/12 text-emerald-500',
  rejected: 'bg-red-500/12 text-red-500'
};

/**
 * ADMIN diamond top-up management: fulfil orders (complete / reject with
 * automatic refund) and manage the real package catalog.
 */
export default function AdminTopupPanel({
  orders,
  packages
}: {
  orders: TopupOrderRow[];
  packages: TopupPackageRow[];
}) {
  const router = useRouter();
  const [flash, setFlash] = useState('');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [noteBy, setNoteBy] = useState<Record<number, string>>({});

  // package create form
  const [name, setName] = useState('');
  const [diamonds, setDiamonds] = useState('');
  const [price, setPrice] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState('');

  async function decide(order: TopupOrderRow, action: 'complete' | 'reject') {
    const confirmMsg =
      action === 'complete'
        ? `Mark ${order.requestCode} as COMPLETED?\nConfirm you have ACTUALLY delivered ${order.diamonds.toLocaleString('en-PK')} diamonds to UID ${order.ffUid}${order.ffNickname ? ` (nickname: ${order.ffNickname})` : ''}.`
        : `Reject ${order.requestCode}?\nPKR ${order.price.toLocaleString('en-PK')} will be refunded to the customer's wallet automatically.`;
    if (!window.confirm(confirmMsg)) return;
    setBusyId(order.id);
    setFlash('');
    setError('');
    try {
      const res = await fetch(`/api/topup-orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, note: noteBy[order.id] || '' })
      });
      const d = await res.json();
      if (!res.ok || !d.ok) setError(d.error || 'Action failed');
      else {
        setFlash(d.message);
        router.refresh();
      }
    } catch {
      setError('Network error');
    } finally {
      setBusyId(null);
    }
  }

  async function createPackage(e: FormEvent) {
    e.preventDefault();
    setCreateBusy(true);
    setCreateError('');
    setFlash('');
    try {
      const res = await fetch('/api/admin/topup-packages', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, diamonds: Number(diamonds || 0), price: Number(price || 0) })
      });
      const d = await res.json();
      if (!res.ok || !d.ok) setCreateError(d.error || 'Failed to create the package');
      else {
        setFlash('Diamond package created');
        setName('');
        setDiamonds('');
        setPrice('');
        router.refresh();
      }
    } catch {
      setCreateError('Network error');
    } finally {
      setCreateBusy(false);
    }
  }

  async function toggleActive(pkg: TopupPackageRow) {
    setFlash('');
    setError('');
    try {
      const res = await fetch(`/api/admin/topup-packages/${pkg.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ active: !pkg.active })
      });
      const d = await res.json();
      if (!res.ok || !d.ok) setError(d.error || 'Update failed');
      else {
        setFlash(pkg.active ? 'Package hidden from customers' : 'Package is now visible to customers');
        router.refresh();
      }
    } catch {
      setError('Network error');
    }
  }

  return (
    <div className="space-y-6">
      {(flash || error) && (
        <p
          className={`rounded-xl px-4 py-3 text-sm font-semibold ${
            flash ? 'bg-brand-500/10 text-brand-700' : 'bg-red-500/10 text-red-500'
          }`}
        >
          {flash || error}
        </p>
      )}

      {/* Orders */}
      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Top-up orders ({orders.length})
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Each order is already PAID from the customer&apos;s wallet. Deliver the diamonds on the UID,
            then mark it COMPLETED — or reject to refund the wallet automatically.
          </p>
        </div>
        {orders.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-400">No top-up orders yet</p>
        ) : (
          <div className="divide-y divide-slate-50">
            {orders.map((o) => (
              <div key={o.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-bold text-slate-800">
                      <span className="font-mono">{o.requestCode}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          STATUS_BADGE[o.status] ?? 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {o.status}
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {o.customerName} · {o.packageName} — {o.diamonds.toLocaleString('en-PK')} diamonds ·{' '}
                      <span className="font-bold text-slate-800">{formatPKR(o.price)}</span> (paid)
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      FF UID: <span className="font-mono font-bold text-slate-600">{o.ffUid}</span>
                      {o.ffNickname && (
                        <>
                          {' '}· Nickname: <span className="font-bold text-slate-600">{o.ffNickname}</span>
                        </>
                      )}{' '}
                      · {formatDateTime(o.createdAt)}
                      {o.adminNote ? ` · ${o.adminNote}` : ''}
                    </p>
                    {o.note && <p className="mt-0.5 text-[11px] italic text-slate-400">Note: {o.note}</p>}
                  </div>
                  {o.status === 'pending' && (
                    <div className="flex items-center gap-2">
                      <input
                        value={noteBy[o.id] ?? ''}
                        onChange={(e) => setNoteBy((m) => ({ ...m, [o.id]: e.target.value }))}
                        maxLength={300}
                        placeholder="Note (optional)"
                        className="w-40 rounded-lg border border-slate-200 bg-surface px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-brand-400"
                      />
                      <button
                        onClick={() => decide(o, 'complete')}
                        disabled={busyId === o.id}
                        className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-600 disabled:opacity-60"
                      >
                        {busyId === o.id ? '…' : 'Completed'}
                      </button>
                      <button
                        onClick={() => decide(o, 'reject')}
                        disabled={busyId === o.id}
                        className="rounded-xl border border-amber-200 px-4 py-2 text-xs font-bold text-amber-500 transition-colors hover:bg-amber-500/10 disabled:opacity-60"
                      >
                        Reject & refund
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Create package */}
        <form onSubmit={createPackage} className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Create a diamond package
          </h2>
          <div className="mt-4 space-y-3">
            <input
              required
              minLength={3}
              maxLength={80}
              placeholder="Package name (e.g. 310 Diamonds)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                min={1}
                step={1}
                required
                placeholder="Diamonds"
                value={diamonds}
                onChange={(e) => setDiamonds(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
              />
              <input
                type="number"
                min={1}
                step={1}
                required
                placeholder="Price (PKR)"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
              />
            </div>
            {createError && (
              <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-500">
                {createError}
              </p>
            )}
            <button
              type="submit"
              disabled={createBusy}
              className="glow-accent w-full rounded-xl bg-brand-600 py-3 text-sm font-bold text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
            >
              {createBusy ? 'Creating…' : 'Create package'}
            </button>
          </div>
        </form>

        {/* Packages */}
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Packages ({packages.length})
          </h2>
          {packages.length === 0 ? (
            <p className="mt-4 text-center text-sm text-slate-400">No packages yet</p>
          ) : (
            <div className="mt-3 divide-y divide-slate-50">
              {packages.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-bold text-slate-800">
                      {p.name}
                      {!p.active && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-500">
                          hidden
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {p.diamonds.toLocaleString('en-PK')} diamonds · {formatPKR(p.price)} ·{' '}
                      {p.ordersTotal} order{p.ordersTotal === 1 ? '' : 's'}
                    </p>
                  </div>
                  <button
                    onClick={() => toggleActive(p)}
                    className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                      p.active
                        ? 'border border-amber-200 text-amber-500 hover:bg-amber-500/10'
                        : 'bg-emerald-500 text-white hover:bg-emerald-600'
                    }`}
                  >
                    {p.active ? 'Hide' : 'Show'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
