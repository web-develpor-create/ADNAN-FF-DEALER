'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, FormEvent } from 'react';
import { formatPKR, formatDateTime } from '@/lib/format';

interface CardRow {
  id: number;
  name: string;
  description: string;
  price: number;
  reward_value: number;
  active: boolean;
  created_at: string;
  available: number;
  redeemed: number;
  disabled: number;
  image_id: number | null;
}

interface CodeRow {
  id: number;
  cardId: number;
  code: string;
  status: string;
  expiresAt: string | null;
  redeemedBy: string | null;
  redeemedAt: string | null;
  createdAt: string;
}

/**
 * ADMIN gift card management (client-side): create cards with a configured
 * wallet reward, upload/change the card image, load genuine code batches
 * (with an optional expiry), enable/disable codes, edit card details, and
 * inspect the permanent redemption records. Every mutation goes through
 * admin-only APIs.
 */
export default function AdminGiftCardsPanel({
  cards,
  codes
}: {
  cards: CardRow[];
  codes: CodeRow[];
}) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [uploadCardId, setUploadCardId] = useState<number | null>(null);

  // create form
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [reward, setReward] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState('');

  // codes form
  const [activeCard, setActiveCard] = useState<number | null>(cards[0]?.id ?? null);
  const [batch, setBatch] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [codesBusy, setCodesBusy] = useState(false);
  const [codesMsg, setCodesMsg] = useState('');
  const [codesError, setCodesError] = useState('');

  const [filterCard, setFilterCard] = useState<number | 'all'>('all');
  const [flash, setFlash] = useState('');
  const [panelError, setPanelError] = useState('');

  // inline edit
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editReward, setEditReward] = useState('');
  const [editBusy, setEditBusy] = useState(false);

  async function createCard(e: FormEvent) {
    e.preventDefault();
    setCreateBusy(true);
    setCreateError('');
    setFlash('');
    try {
      const res = await fetch('/api/admin/gift-cards', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name,
          description,
          price: Number(price || 0),
          reward_value: Number(reward || 0)
        })
      });
      const d = await res.json();
      if (!res.ok || !d.ok) setCreateError(d.error || 'Failed to create the card');
      else {
        setFlash('Gift card created');
        setName('');
        setDescription('');
        setPrice('');
        setReward('');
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
        body: JSON.stringify({ codes: batch, expires_at: expiresAt })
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
    setPanelError('');
    try {
      const res = await fetch(`/api/admin/gift-cards/${card.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ active: !card.active })
      });
      const d = await res.json();
      if (!res.ok || !d.ok) setPanelError(d.error || 'Update failed');
      else {
        setFlash(card.active ? 'Card hidden from customers' : 'Card is now visible to customers');
        router.refresh();
      }
    } catch {
      setPanelError('Network error');
    }
  }

  async function uploadImage(card: CardRow) {
    const file = fileInput.current?.files?.[0];
    if (!file) {
      setPanelError('Choose an image file first');
      return;
    }
    setPanelError('');
    setFlash('');
    setUploadCardId(card.id);
    try {
      const form = new FormData();
      form.set('image', file);
      const res = await fetch(`/api/admin/gift-cards/${card.id}/image`, {
        method: 'POST',
        body: form
      });
      const d = await res.json();
      if (!res.ok || !d.ok) setPanelError(d.error || 'Image upload failed');
      else {
        setFlash(`Image saved for "${card.name}"`);
        if (fileInput.current) fileInput.current.value = '';
        router.refresh();
      }
    } catch {
      setPanelError('Network error during upload');
    } finally {
      setUploadCardId(null);
    }
  }

  async function removeImage(card: CardRow) {
    setPanelError('');
    setFlash('');
    try {
      const res = await fetch(`/api/admin/gift-cards/${card.id}/image`, { method: 'DELETE' });
      const d = await res.json();
      if (!res.ok || !d.ok) setPanelError(d.error || 'Failed to remove the image');
      else {
        setFlash(`Image removed for "${card.name}"`);
        router.refresh();
      }
    } catch {
      setPanelError('Network error');
    }
  }

  function startEdit(card: CardRow) {
    setEditId(card.id);
    setEditName(card.name);
    setEditDescription(card.description);
    setEditPrice(String(card.price));
    setEditReward(String(card.reward_value));
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editId) return;
    setEditBusy(true);
    setPanelError('');
    setFlash('');
    try {
      const res = await fetch(`/api/admin/gift-cards/${editId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: editName,
          description: editDescription,
          price: Number(editPrice || 0),
          reward_value: Number(editReward || 0)
        })
      });
      const d = await res.json();
      if (!res.ok || !d.ok) setPanelError(d.error || 'Update failed');
      else {
        setFlash('Gift card updated');
        setEditId(null);
        router.refresh();
      }
    } catch {
      setPanelError('Network error');
    } finally {
      setEditBusy(false);
    }
  }

  async function manageCode(codeRow: CodeRow, action: 'disable' | 'enable') {
    setPanelError('');
    setFlash('');
    try {
      const res = await fetch(`/api/admin/gift-cards/${codeRow.cardId}/codes`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codeId: codeRow.id, action })
      });
      const d = await res.json();
      if (!res.ok || !d.ok) setPanelError(d.error || 'Action failed');
      else {
        setFlash(d.message);
        router.refresh();
      }
    } catch {
      setPanelError('Network error');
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
      {panelError && (
        <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-500">
          {panelError}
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
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                min={0}
                step={1}
                placeholder="Display price (PKR)"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
              />
              <input
                type="number"
                min={0}
                step={1}
                placeholder="Wallet reward (PKR)"
                value={reward}
                onChange={(e) => setReward(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
              />
            </div>
            <p className="text-[11px] text-slate-400">
              The reward is credited to the customer&apos;s wallet automatically when a code of this
              card is redeemed (0 = the value is the code itself).
            </p>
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
              rows={4}
              placeholder={'FF-DIAM-8812\nFF-DIAM-8813\n…'}
              value={batch}
              onChange={(e) => setBatch(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 font-mono text-sm text-slate-800 outline-none focus:border-brand-400"
            />
            <div>
              <label htmlFor="codes-expiry" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Batch expiry (optional — applies to these codes)
              </label>
              <input
                id="codes-expiry"
                type="datetime-local"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Expired codes can never be redeemed and are excluded from the stock counts.
              </p>
            </div>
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

      {/* Shared image picker (applies to the card chosen with "Set image") */}
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
          Card images
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Choose a JPG/PNG/WebP (max 4 MB), then press &quot;Set image&quot; on the card. Uploading
          replaces the previous artwork.
        </p>
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="mt-3 block w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-600 file:px-4 file:py-2 file:text-xs file:font-bold file:text-white"
        />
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
              <div key={c.id} className="flex flex-wrap items-start gap-4 px-5 py-4">
                {/* thumbnail */}
                <div className="h-16 w-24 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-canvas-2 to-surface-2">
                  {c.image_id ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/gift-cards/${c.id}/image`}
                      alt={`${c.name} artwork`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[10px] font-bold uppercase text-slate-400">
                      no image
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  {editId === c.id ? (
                    <form onSubmit={saveEdit} className="space-y-2">
                      <input
                        required
                        minLength={3}
                        maxLength={80}
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-surface px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
                      />
                      <input
                        maxLength={500}
                        placeholder="Description"
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-surface px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={editPrice}
                          onChange={(e) => setEditPrice(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-surface px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
                        />
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={editReward}
                          onChange={(e) => setEditReward(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-surface px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={editBusy}
                          className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-bold text-white hover:bg-brand-700 disabled:opacity-60"
                        >
                          {editBusy ? 'Saving…' : 'Save changes'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditId(null)}
                          className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-slate-500 hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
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
                        {formatPKR(c.price)} · reward {formatPKR(c.reward_value)} · {c.available}{' '}
                        available · {c.redeemed} redeemed · {c.disabled} disabled · created{' '}
                        {formatDateTime(c.created_at)}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          onClick={() => toggleActive(c)}
                          className={`rounded-xl px-3 py-1.5 text-[11px] font-bold transition-colors ${
                            c.active
                              ? 'border border-amber-200 text-amber-500 hover:bg-amber-500/10'
                              : 'bg-emerald-500 text-white hover:bg-emerald-600'
                          }`}
                        >
                          {c.active ? 'Hide from catalog' : 'Show in catalog'}
                        </button>
                        <button
                          onClick={() => startEdit(c)}
                          className="rounded-xl border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => uploadImage(c)}
                          disabled={uploadCardId === c.id}
                          className="rounded-xl bg-brand-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-brand-700 disabled:opacity-60"
                        >
                          {uploadCardId === c.id ? 'Uploading…' : c.image_id ? 'Change image' : 'Set image'}
                        </button>
                        {c.image_id && (
                          <button
                            onClick={() => removeImage(c)}
                            className="rounded-xl border border-red-200 px-3 py-1.5 text-[11px] font-bold text-red-500 hover:bg-red-500/10"
                          >
                            Remove image
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Codes + redemption records table */}
      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Codes &amp; redemption records ({visibleCodes.length})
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
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="sticky top-0 bg-slate-50/90 text-[11px] font-black uppercase tracking-wider text-slate-400 backdrop-blur">
                <tr>
                  <th className="px-5 py-2.5">Code</th>
                  <th className="px-5 py-2.5">Status</th>
                  <th className="px-5 py-2.5">Expires</th>
                  <th className="px-5 py-2.5">Redeemed by</th>
                  <th className="px-5 py-2.5">When</th>
                  <th className="px-5 py-2.5">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {visibleCodes.map((c) => {
                  const expired =
                    c.status === 'available' && c.expiresAt && new Date(c.expiresAt).getTime() <= Date.now();
                  return (
                    <tr key={c.id}>
                      <td className="px-5 py-2.5 font-mono text-xs font-bold text-slate-800">{c.code}</td>
                      <td className="px-5 py-2.5">
                        <span
                          className={`rounded-md px-2 py-1 text-[10px] font-bold uppercase ${
                            expired
                              ? 'bg-amber-500/12 text-amber-500'
                              : c.status === 'available'
                                ? 'bg-emerald-500/12 text-emerald-500'
                                : c.status === 'redeemed'
                                  ? 'bg-brand-500/12 text-brand-600'
                                  : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {expired ? 'expired' : c.status}
                        </span>
                      </td>
                      <td className="px-5 py-2.5 text-xs text-slate-400">
                        {c.expiresAt ? formatDateTime(c.expiresAt) : 'never'}
                      </td>
                      <td className="px-5 py-2.5 text-xs text-slate-600">
                        {c.redeemedBy ? `@${c.redeemedBy}` : '—'}
                      </td>
                      <td className="px-5 py-2.5 text-xs text-slate-400">
                        {c.redeemedAt ? formatDateTime(c.redeemedAt) : '—'}
                      </td>
                      <td className="px-5 py-2.5">
                        {c.status === 'available' && (
                          <button
                            data-code-id={c.id}
                            onClick={() => manageCode(c, 'disable')}
                            className="rounded-lg border border-amber-200 px-2.5 py-1 text-[10px] font-bold text-amber-500 hover:bg-amber-500/10"
                          >
                            Disable
                          </button>
                        )}
                        {c.status === 'disabled' && (
                          <button
                            data-code-id={c.id}
                            onClick={() => manageCode(c, 'enable')}
                            className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-600"
                          >
                            Re-enable
                          </button>
                        )}
                        {c.status === 'redeemed' && (
                          <span className="text-[10px] font-semibold text-slate-300">permanent</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
