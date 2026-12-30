'use client';

import { useRouter } from 'next/navigation';
import { useState, FormEvent } from 'react';
import { formatPKR, formatDateTime } from '@/lib/format';

interface CardRow {
  id: number;
  name: string;
  description: string;
  price: number;
  active: boolean;
  created_at: string;
  available: number;
  redeemed: number;
  disabled: number;
}

interface CodeRow {
  id: number;
  cardId: number;
  code: string;
  status: string;
  redeemedBy: string | null;
  redeemedAt: string | null;
  createdAt: string;
}

/**
 * ADMIN gift card management (client-side): create cards, load genuine
 * code batches, activate/deactivate, and inspect redemptions. Every
 * mutation goes through admin-only APIs.
 */
export default function AdminGiftCardsPanel({
  cards,
  codes
}: {
  cards: CardRow[];
  codes: CodeRow[];
}) {
  const router = useRouter();

  // create form
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState('');

  // codes form
  const [activeCard, setActiveCard] = useState<number | null>(cards[0]?.id ?? null);
  const [batch, setBatch] = useState('');
  const [codesBusy, setCodesBusy] = useState(false);
  const [codesMsg, setCodesMsg] = useState('');
  const [codesError, setCodesError] = useState('');

  const [filterCard, setFilterCard] = useState<number | 'all'>('all');
  const [flash, setFlash] = useState('');

  async function createCard(e: FormEvent) {
    e.preventDefault();
    setCreateBusy(true);
    setCreateError('');
    setFlash('');
    try {
      const res = await fetch('/api/admin/gift-cards', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, description, price: Number(price || 0) })
      });
      const d = await res.json();
      if (!res.ok || !d.ok) setCreateError(d.error || 'Failed to create the card');
      else {
        setFlash('Gift card created');
        setName('');
        setDescription('');
        setPrice('');
        router.refresh();
      }
    } catch {
      setCreateError('Network error');
    } finally {
      setCreateBusy(false);
    }
  }

  async function addCodes(e: FormEvent) {
    e.preventDefault();
    if (!activeCard) return;
    setCodesBusy(true);
    setCodesError('');
    setCodesMsg('');
    try {
      const res = await fetch(`/api/admin/gift-cards/${activeCard}/codes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codes: batch })
      });
      const d = await res.json();
      if (!res.ok || !d.ok) setCodesError(d.error || 'Failed to add codes');
      else {
        setCodesMsg(d.message);
        setBatch('');
        router.refresh();
      }
    } catch {
      setCodesError('Network error');
    } finally {
      setCodesBusy(false);
    }
  }

  async function toggleActive(card: CardRow) {
    setFlash('');
    try {
      const res = await fetch(`/api/admin/gift-cards/${card.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ active: !card.active })
      });
      const d = await res.json();
      if (!res.ok || !d.ok) setFlash(d.error || 'Update failed');
      else {
        setFlash(card.active ? 'Card hidden from customers' : 'Card is now visible to customers');
        router.refresh();
      }
    } catch {
      setFlash('Network error');
    }
  }

  const visibleCodes = codes.filter((c) => filterCard === 'all' || c.cardId === filterCard);

  return (
    <div className="space-y-6">
      {flash && (
        <p className="rounded-xl bg-brand-500/10 px-4 py-3 text-sm font-semibold text-brand-700">
          {flash}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Create card */}
        <form onSubmit={createCard} className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Create a gift card
          </h2>
          <div className="mt-4 space-y-3">
            <input
              required
              minLength={3}
              maxLength={80}
              placeholder="Card name (e.g. Free Fire Diamonds 310)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
            />
            <input
              maxLength={500}
              placeholder="Description (optional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
            />
            <input
              type="number"
              min={0}
              step={1}
              placeholder="Display price (PKR)"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
            />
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
              {createBusy ? 'Creating…' : 'Create gift card'}
            </button>
          </div>
        </form>

        {/* Load codes */}
        <form onSubmit={addCodes} className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Load codes into a card
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            One code per line. Duplicates are skipped automatically. Stock counts are always real.
          </p>
          <div className="mt-4 space-y-3">
            <select
              value={activeCard ?? ''}
              onChange={(e) => setActiveCard(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
            >
              {cards.length === 0 && <option value="">Create a card first…</option>}
              {cards.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.available} available)
                </option>
              ))}
            </select>
            <textarea
              required
              rows={5}
              placeholder={'FF-DIAM-8812\nFF-DIAM-8813\n…'}
              value={batch}
              onChange={(e) => setBatch(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 font-mono text-sm text-slate-800 outline-none focus:border-brand-400"
            />
            {codesError && (
              <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-500">
                {codesError}
              </p>
            )}
            {codesMsg && (
              <p className="rounded-xl bg-emerald-500/10 px-4 py-3 text-sm font-semibold text-emerald-600">
                {codesMsg}
              </p>
            )}
            <button
              type="submit"
              disabled={codesBusy || cards.length === 0}
              className="glow-accent w-full rounded-xl bg-brand-600 py-3 text-sm font-bold text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
            >
              {codesBusy ? 'Adding…' : 'Add codes'}
            </button>
          </div>
        </form>
      </div>

      {/* Cards table */}
      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Inventory ({cards.length} card{cards.length === 1 ? '' : 's'})
          </h2>
        </div>
        {cards.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-400">
            No gift cards yet — the customer catalog stays empty until you create real inventory.
          </p>
        ) : (
          <div className="divide-y divide-slate-50">
            {cards.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-bold text-slate-800">
                    {c.name}
                    {!c.active && (
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-500">
                        hidden
                      </span>
                    )}
                  </p>
                  {c.description && (
                    <p className="max-w-[420px] truncate text-xs text-slate-400">{c.description}</p>
                  )}
                  <p className="text-[11px] text-slate-400">
                    {formatPKR(c.price)} · {c.available} available · {c.redeemed} redeemed ·{' '}
                    {c.disabled} disabled · created {formatDateTime(c.created_at)}
                  </p>
                </div>
                <button
                  onClick={() => toggleActive(c)}
                  className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                    c.active
                      ? 'border border-amber-200 text-amber-500 hover:bg-amber-500/10'
                      : 'bg-emerald-500 text-white hover:bg-emerald-600'
                  }`}
                >
                  {c.active ? 'Hide from catalog' : 'Show in catalog'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Codes table */}
      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Codes ({visibleCodes.length})
          </h2>
          <select
            value={String(filterCard)}
            onChange={(e) => setFilterCard(e.target.value === 'all' ? 'all' : Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-surface px-3 py-2 text-xs font-semibold text-slate-700 outline-none"
          >
            <option value="all">All cards</option>
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="max-h-96 overflow-y-auto">
          {visibleCodes.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-400">No codes loaded yet</p>
          ) : (
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="sticky top-0 bg-slate-50/90 text-[11px] font-black uppercase tracking-wider text-slate-400 backdrop-blur">
                <tr>
                  <th className="px-5 py-2.5">Code</th>
                  <th className="px-5 py-2.5">Status</th>
                  <th className="px-5 py-2.5">Redeemed by</th>
                  <th className="px-5 py-2.5">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {visibleCodes.map((c) => (
                  <tr key={c.id}>
                    <td className="px-5 py-2.5 font-mono text-xs font-bold text-slate-800">{c.code}</td>
                    <td className="px-5 py-2.5">
                      <span
                        className={`rounded-md px-2 py-1 text-[10px] font-bold uppercase ${
                          c.status === 'available'
                            ? 'bg-emerald-500/12 text-emerald-500'
                            : c.status === 'redeemed'
                              ? 'bg-brand-500/12 text-brand-600'
                              : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>
                    <td className="px-5 py-2.5 text-xs text-slate-600">
                      {c.redeemedBy ? `@${c.redeemedBy}` : '—'}
                    </td>
                    <td className="px-5 py-2.5 text-xs text-slate-400">
                      {c.redeemedAt ? formatDateTime(c.redeemedAt) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
