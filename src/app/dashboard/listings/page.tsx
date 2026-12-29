'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Spinner, InlineError, EmptyState } from '@/components/ui';
import { formatPKR, formatDate } from '@/lib/format';
import { RANKS } from '@/lib/validation';

interface AdminListing {
  id: number;
  public_id: string;
  listing_type: 'buy' | 'sell';
  title: string;
  price: number;
  account_level: number;
  rank: string;
  status: 'published' | 'sold' | 'removed';
  views: number;
  created_at: string;
  seller_username: string;
  cover_image_id: number | null;
  image_count: number;
}

const STATUS_STYLES: Record<string, string> = {
  published: 'bg-emerald-500/12 text-emerald-400 ring-emerald-200',
  sold: 'bg-slate-100 text-slate-600 ring-slate-200',
  removed: 'bg-red-500/12 text-red-400 ring-red-200'
};

export default function ManageListingsPage() {
  const [listings, setListings] = useState<AdminListing[] | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Edit modal state
  const [editing, setEditing] = useState<AdminListing | null>(null);
  const [editPrice, setEditPrice] = useState('');
  const [editStatus, setEditStatus] = useState('');
  const [editRank, setEditRank] = useState('');
  const [editType, setEditType] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<number | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (status) params.set('status', status);
    if (type) params.set('type', type);
    try {
      const res = await fetch(`/api/admin/listings?${params.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.ok) setListings(data.listings);
      else setError(data.error);
    } catch {
      setError('Failed to load listings');
    }
  }, [q, status, type]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  function openEdit(listing: AdminListing) {
    setEditing(listing);
    setEditPrice(String(listing.price));
    setEditStatus(listing.status);
    setEditRank(listing.rank);
    setEditType(listing.listing_type);
  }

  async function saveEdit() {
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/listings/${editing.public_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          price: Number(editPrice),
          status: editStatus,
          rank: editRank,
          listing_type: editType
        })
      });
      const data = await res.json();
      if (data.ok) {
        setEditing(null);
        await load();
      } else {
        setError(data.error ?? 'Failed to update listing');
      }
    } catch {
      setError('Network error');
    } finally {
      setSaving(false);
    }
  }

  async function removeListing(listing: AdminListing) {
    if (!confirm(`Delete listing "${listing.title}" permanently? This also removes its screenshots.`)) return;
    setDeleting(listing.id);
    setError(null);
    try {
      const res = await fetch(`/api/listings/${listing.public_id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.ok) await load();
      else setError(data.error ?? 'Failed to delete');
    } catch {
      setError('Network error');
    } finally {
      setDeleting(null);
    }
  }

  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-hero font-black italic tracking-tight text-slate-900">Manage listings</h1>
      <p className="mt-1 text-sm text-slate-500">
        Edit prices, change status, or remove any listing. Every change is real and instant.
      </p>

      {/* Filters */}
      <div className="mt-5 flex flex-wrap gap-2.5">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by title or listing ID…"
          className="min-w-[220px] flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-brand-500"
        >
          <option value="">All statuses</option>
          <option value="published">Published</option>
          <option value="sold">Sold</option>
          <option value="removed">Removed</option>
        </select>
        <select
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-brand-500"
        >
          <option value="">All types</option>
          <option value="sell">Sell</option>
          <option value="buy">Buy</option>
        </select>
      </div>

      <InlineError message={error} />

      {/* Table */}
      <div className="mt-4 overflow-hidden rounded-2xl border border-slate-100 bg-surface shadow-card">
        {listings === null ? (
          <div className="flex items-center justify-center py-16">
            <Spinner className="text-brand-600" />
          </div>
        ) : listings.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No listings found"
              description="No listings match the current filters. Try clearing the search or filters."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-left text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="px-4 py-3">Listing</th>
                  <th className="px-4 py-3">Seller</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Level / Rank</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {listings.map((l) => (
                  <tr key={l.id} className="transition-colors hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <Link href={`/listings/${l.public_id}`} className="flex items-center gap-2.5">
                        {l.cover_image_id ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`/api/images/${l.cover_image_id}`}
                            alt=""
                            className="h-10 w-10 rounded-lg object-cover"
                          />
                        ) : (
                          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-300">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <rect x="3" y="5" width="18" height="14" rx="2" />
                            </svg>
                          </span>
                        )}
                        <span className="min-w-0">
                          <span className="block max-w-[240px] truncate font-semibold text-slate-800">
                            {l.title}
                          </span>
                          <span className="text-xs text-slate-400">
                            <span className="font-mono">{l.public_id}</span> · {l.listing_type.toUpperCase()} ·{' '}
                            {l.image_count} img · {l.views} views
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-600">@{l.seller_username}</td>
                    <td className="px-4 py-3 font-bold text-brand-700">{formatPKR(l.price)}</td>
                    <td className="px-4 py-3 text-slate-600">
                      L{l.account_level} · {l.rank}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ring-1 ${STATUS_STYLES[l.status]}`}
                      >
                        {l.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400">{formatDate(l.created_at)}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          onClick={() => openEdit(l)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => removeListing(l)}
                          disabled={deleting === l.id}
                          className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-bold text-red-400 transition-colors hover:bg-red-500/12 disabled:opacity-50"
                        >
                          {deleting === l.id ? '…' : 'Delete'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 animate-fade-in"
          onClick={() => !saving && setEditing(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-slate-900">Edit listing</h3>
            <p className="mt-1 text-xs text-slate-400">
              <span className="font-mono">{editing.public_id}</span> — {editing.title}
            </p>

            <div className="mt-4 space-y-3.5">
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-slate-700">Price (PKR)</span>
                <input
                  type="number"
                  min={100}
                  max={5000000}
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                />
              </label>

              <div className="grid grid-cols-3 gap-3">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-700">Status</span>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-2.5 text-sm outline-none focus:border-brand-500"
                  >
                    <option value="published">Published</option>
                    <option value="sold">Sold</option>
                    <option value="removed">Removed</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-700">Type</span>
                  <select
                    value={editType}
                    onChange={(e) => setEditType(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-2.5 text-sm outline-none focus:border-brand-500"
                  >
                    <option value="sell">Sell</option>
                    <option value="buy">Buy</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold text-slate-700">Rank</span>
                  <select
                    value={editRank}
                    onChange={(e) => setEditRank(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-2 py-2.5 text-sm outline-none focus:border-brand-500"
                  >
                    {RANKS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  onClick={() => setEditing(null)}
                  disabled={saving}
                  className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={saveEdit}
                  disabled={saving}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-60"
                >
                  {saving && <Spinner />}
                  Save changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
