'use client';

import { useState, FormEvent } from 'react';

/**
 * Change-password form (customer Settings). Server-side verifies the
 * current password, updates the hash, and invalidates other sessions.
 */
export default function ChangePasswordForm() {
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNext] = useState('');
  const [confirmPassword, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (newPassword !== confirmPassword) {
      setError('The two new passwords do not match');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) setError(data.error || 'Failed to change the password');
      else {
        setSuccess(data.message);
        setCurrent('');
        setNext('');
        setConfirm('');
      }
    } catch {
      setError('Network error — please try again');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="cp-current" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
          Current password
        </label>
        <input
          id="cp-current"
          type="password"
          required
          value={currentPassword}
          onChange={(e) => setCurrent(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none transition-colors focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
        />
      </div>
      <div>
        <label htmlFor="cp-new" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
          New password
        </label>
        <input
          id="cp-new"
          type="password"
          required
          minLength={8}
          value={newPassword}
          onChange={(e) => setNext(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none transition-colors focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
        />
        <p className="mt-1 text-[11px] text-slate-400">
          At least 8 characters, with at least one letter and one number.
        </p>
      </div>
      <div>
        <label htmlFor="cp-confirm" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-400">
          Confirm new password
        </label>
        <input
          id="cp-confirm"
          type="password"
          required
          minLength={8}
          value={confirmPassword}
          onChange={(e) => setConfirm(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-surface px-4 py-3 text-sm font-semibold text-slate-800 outline-none transition-colors focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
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
        className="glow-accent w-full rounded-xl bg-brand-600 py-3 text-sm font-bold text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
      >
        {busy ? 'Updating…' : 'Change password'}
      </button>
    </form>
  );
}
