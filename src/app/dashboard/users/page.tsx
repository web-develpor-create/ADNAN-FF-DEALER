'use client';

import { useCallback, useEffect, useState } from 'react';
import { Spinner, InlineError, EmptyState } from '@/components/ui';
import { formatDate, isRecentlyActive } from '@/lib/format';

interface AdminUser {
  id: number;
  username: string;
  email: string;
  contact: string | null;
  is_banned: boolean;
  created_at: string;
  last_active_at: string | null;
  listing_count: number;
}

export default function ManageUsersPage() {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/users?q=${encodeURIComponent(q)}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.ok) setUsers(data.users);
      else setError(data.error);
    } catch {
      setError('Failed to load users');
    }
  }, [q]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  async function toggleBan(user: AdminUser) {
    const action = user.is_banned ? 'unban' : 'ban';
    if (
      action === 'ban' &&
      !confirm(
        `Ban "${user.username}"? They will be signed out immediately and unable to log in or post.`
      )
    ) {
      return;
    }
    setBusy(user.id);
    setError(null);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id, action })
      });
      const data = await res.json();
      if (data.ok) await load();
      else setError(data.error ?? 'Failed to update user');
    } catch {
      setError('Network error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-hero font-black italic tracking-tight text-slate-900">User management</h1>
      <p className="mt-1 text-sm text-slate-500">
        Review registered customers. Banning revokes their sessions immediately.
      </p>

      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search by username or email…"
        className="mt-5 w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
      />

      <InlineError message={error} />

      <div className="mt-4 overflow-hidden rounded-2xl border border-slate-100 bg-surface shadow-card">
        {users === null ? (
          <div className="flex items-center justify-center py-16">
            <Spinner className="text-brand-600" />
          </div>
        ) : users.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No users found"
              description="No registered users match your search."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-left text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Listings</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-4 py-3">Last seen</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {users.map((u) => (
                  <tr key={u.id} className="transition-colors hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-black text-white ${
                            u.is_banned
                              ? 'bg-slate-400'
                              : 'bg-gradient-to-br from-brand-400 to-brand-600'
                          }`}
                        >
                          {u.username.charAt(0).toUpperCase()}
                        </span>
                        <div>
                          <div className="font-semibold text-slate-800">{u.username}</div>
                          <div className="text-xs text-slate-400">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{u.contact || '—'}</td>
                    <td className="px-4 py-3 font-semibold text-slate-700">{u.listing_count}</td>
                    <td className="px-4 py-3 text-xs text-slate-400">{formatDate(u.created_at)}</td>
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-1.5 text-xs text-slate-500">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            isRecentlyActive(u.last_active_at) ? 'bg-emerald-500/120' : 'bg-slate-300'
                          }`}
                        />
                        {u.last_active_at ? formatDate(u.last_active_at) : 'never'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ring-1 ${
                          u.is_banned
                            ? 'bg-red-500/12 text-red-400 ring-red-200'
                            : 'bg-emerald-500/12 text-emerald-400 ring-emerald-200'
                        }`}
                      >
                        {u.is_banned ? 'Banned' : 'Active'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => toggleBan(u)}
                        disabled={busy === u.id}
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                          u.is_banned
                            ? 'border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/12'
                            : 'border border-red-500/30 text-red-400 hover:bg-red-500/12'
                        }`}
                      >
                        {busy === u.id ? '…' : u.is_banned ? 'Unban' : 'Ban'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
