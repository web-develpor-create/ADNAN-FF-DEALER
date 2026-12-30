'use client';

import { useCallback, useEffect, useState, FormEvent } from 'react';
import { formatPKR, formatDateTime, METHOD_LABEL } from '@/lib/format';
import { Spinner, InlineError } from '@/components/ui';

interface PendingTopup {
  id: number;
  userId: number;
  username: string;
  email: string;
  amount: number;
  method: string;
  senderRef: string;
  createdAt: string;
}
interface Tx {
  id: number;
  amount: number;
  kind: string;
  note: string | null;
  createdAt: string;
  username: string;
  actor: string | null;
}
interface Overview {
  ok: boolean;
  pendingTopups: PendingTopup[];
  balances: { user_id: number; username: string; email: string; total: number }[];
  transactions: Tx[];
  counts: { pending_topups: number; decisions: number };
}

const KIND_META: Record<string, string> = {
  topup: 'Top-up',
  admin_credit: 'Admin credit',
  admin_debit: 'Admin debit'
};

/**
 * ADMIN wallet operations panel. Verify/reject pending top-ups and make
 * audited manual adjustments. Customers can never reach this page or its
 * APIs (server-side admin checks on the page, layout and every route).
 */
export default function AdminWalletPanel() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [note, setNote] = useState<Record<number, string>>({});
  const [flash, setFlash] = useState('');

  // manual adjust form
  const [users, setUsers] = useState<{ id: number; username: string }[]>([]);
  const [userId, setUserId] = useState('');
  const [amount, setAmount] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustBusy, setAdjustBusy] = useState(false);
  const [adjustError, setAdjustError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/wallet', { cache: 'no-store' });
      const d = await res.json();
      if (res.ok && d.ok) setData(d);
      else setError(d.error || 'Failed to load wallet overview');
    } catch {
      setError('Network error while loading the wallet overview');
    }
  }, []);

  useEffect(() => {
    load();
    fetch('/api/admin/users')
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) {
          setUsers((d.users ?? []).map((u: { id: number; username: string }) => ({ id: u.id, username: u.username })));
        }
      })
      .catch(() => {});
  }, [load]);

  async function decide(id: number, action: 'verify' | 'reject') {
    setBusyId(id);
    setError('');
    setFlash('');
    try {
      const res = await fetch(`/api/admin/wallet/topup/${id}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, note: note[id] ?? '' })
      });
      const d = await res.json();
      if (!res.ok || !d.ok) setError(d.error || 'Decision failed');
      else setFlash(d.message);
      await load();
    } catch {
      setError('Network error');
    } finally {
      setBusyId(null);
    }
  }

  async function adjust(e: FormEvent) {
    e.preventDefault();
    setAdjustBusy(true);
    setAdjustError('');
    setFlash('');
    try {
      const res = await fetch('/api/admin/wallet/adjust', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userId: Number(userId), amount: Number(amount), note: adjustNote })
      });
      const d = await res.json();
      if (!res.ok || !d.ok) setAdjustError(d.error || 'Adjustment failed');
      else {
        setFlash(d.message);
        setAmount('');
        setAdjustNote('');
        await load();
      }
    } catch {
      setAdjustError('Network error');
    } finally {
      setAdjustBusy(false);
    }
  }

  if (!data && !error) return <Spinner className="mx-auto mt-10" />;
  if (error) return <InlineError message={error} />;

  return (
    <div className="space-y-6">
      {flash && (
        <p className="rounded-xl bg-emerald-500/10 px-4 py-3 text-sm font-semibold text-emerald-600">
          {flash}
        </p>
      )}

      {/* Pending top-up requests */}
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
          Pending top-up requests ({data!.pendingTopups.length})
        </h2>
        {data!.pendingTopups.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">
            No pending requests — nothing is credited without a verified payment.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {data!.pendingTopups.map((t) => (
              <div key={t.id} className="rounded-xl border border-slate-100 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-800">
                      #{t.id} · {formatPKR(t.amount)} · {METHOD_LABEL[t.method] ?? t.method}
                    </p>
                    <p className="text-xs text-slate-500">
                      @{t.username} ({t.email}) · ref: <span className="font-mono">{t.senderRef}</span>
                    </p>
                    <p className="text-[11px] text-slate-400">{formatDateTime(t.createdAt)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => decide(t.id, 'verify')}
                      disabled={busyId === t.id}
                      className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-600 disabled:opacity-60"
                    >
                      Verify & credit
                    </button>
                    <button
                      onClick={() => decide(t.id, 'reject')}
                      disabled={busyId === t.id}
                      className="rounded-xl border border-red-200 px-4 py-2 text-xs font-bold text-red-500 transition-colors hover:bg-red-500/10 disabled:opacity-60"
                    >
                      Reject
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  maxLength={300}
                  value={note[t.id] ?? ''}
                  onChange={(e) => setNote((n) => ({ ...n, [t.id]: e.target.value }))}
                  placeholder="Optional decision note (shared with the customer in chat)"
                  className="mt-3 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 outline-none focus:border-brand-400"
                />
                <p className="mt-2 text-[11px] text-slate-400">
                  Check the payment proof in the customer&apos;s chat thread before deciding.
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Manual adjust */}
        <form onSubmit={adjust} className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Manual wallet adjustment
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Every adjustment is written to the append-only ledger and messaged to the customer.
          </p>
          <div className="mt-4 space-y-3">
            <select
              required
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
            >
              <option value="">Select customer…</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  @{u.username} (#{u.id})
                </option>
              ))}
            </select>
            <input
              type="number"
              required
              placeholder="Amount (+credit / −debit, whole PKR)"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
            />
            <input
              type="text"
              required
              minLength={3}
              maxLength={300}
              placeholder="Reason (required, shown to the customer)"
              value={adjustNote}
              onChange={(e) => setAdjustNote(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400"
            />
            {adjustError && (
              <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-500">
                {adjustError}
              </p>
            )}
            <button
              type="submit"
              disabled={adjustBusy}
              className="glow-accent w-full rounded-xl bg-brand-600 py-3 text-sm font-bold text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
            >
              {adjustBusy ? 'Applying…' : 'Apply adjustment'}
            </button>
          </div>
        </form>

        {/* Balances */}
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Customer balances ({data!.balances.length})
          </h2>
          <div className="mt-3 max-h-72 divide-y divide-slate-50 overflow-y-auto">
            {data!.balances.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-400">No wallet activity yet</p>
            ) : (
              data!.balances.map((b) => (
                <div key={b.user_id} className="flex items-center justify-between py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-800">@{b.username}</p>
                    <p className="truncate text-[11px] text-slate-400">{b.email}</p>
                  </div>
                  <span className={`text-sm font-black ${b.total < 0 ? 'text-red-500' : 'text-slate-900'}`}>
                    {formatPKR(b.total)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* All transactions */}
      <div className="rounded-2xl border border-line bg-surface shadow-card">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Wallet ledger — all customers (latest {data!.transactions.length})
          </h2>
        </div>
        <div className="divide-y divide-slate-50">
          {data!.transactions.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-400">No transactions yet</p>
          ) : (
            data!.transactions.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span
                  className={`rounded-md px-2 py-1 text-[10px] font-bold uppercase ${
                    t.amount > 0 ? 'bg-emerald-500/12 text-emerald-500' : 'bg-red-500/12 text-red-500'
                  }`}
                >
                  {KIND_META[t.kind] ?? t.kind}
                </span>
                <span className="text-sm font-bold text-slate-800">@{t.username}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-slate-500">{t.note}</span>
                <span className="text-sm font-black text-slate-900">
                  {t.amount > 0 ? '+' : ''}
                  {formatPKR(t.amount)}
                </span>
                <span className="text-[11px] text-slate-400">
                  {t.actor ? `by @${t.actor} · ` : ''}
                  {formatDateTime(t.createdAt)}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
