'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

/**
 * Approval actions for the secure WhatsApp review page. Approving requires
 * the admin's explicit confirmation that the money was ACTUALLY received in
 * the admin payment account — the token and the evidence can never credit a
 * wallet on their own. The API consumes the single-use token atomically.
 */
export default function ApprovalActions({
  depositId,
  token,
  amountLabel,
  requestCode
}: {
  depositId: number;
  token: string;
  amountLabel: string;
  requestCode: string;
}) {
  const router = useRouter();
  const [confirmed, setConfirmed] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function decide(action: 'approve' | 'reject') {
    if (action === 'approve' && !confirmed) {
      setError('Tick the confirmation box before approving.');
      return;
    }
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await fetch('/api/admin/approvals/deposit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          token,
          action,
          note,
          confirmedReceived: action === 'approve' ? true : undefined
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Decision failed');
      } else {
        setSuccess(`${data.message}. You can close this page — the dashboard reflects the decision.`);
        router.refresh();
      }
    } catch {
      setError('Network error — please try again');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
      <label className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-emerald-600"
        />
        <span>
          <strong className="font-bold">
            I confirm that PKR {amountLabel.replace('PKR ', '')} for {requestCode} was ACTUALLY received
          </strong>{' '}
          in the admin payment account / official provider records — verified beyond the screenshot and
          the AI report.
        </span>
      </label>

      <input
        type="text"
        maxLength={300}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Optional decision note (shared with the customer in chat)"
        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 outline-none focus:border-brand-400"
      />

      {error && <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-500">{error}</p>}
      {success && (
        <p className="rounded-xl bg-emerald-500/10 px-4 py-3 text-sm font-semibold text-emerald-600">{success}</p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => decide('approve')}
          disabled={busy}
          className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-emerald-600 disabled:opacity-60"
        >
          Confirm & credit {amountLabel}
        </button>
        <button
          onClick={() => decide('reject')}
          disabled={busy}
          className="rounded-xl border border-red-200 px-5 py-2.5 text-sm font-bold text-red-500 transition-colors hover:bg-red-500/10 disabled:opacity-60"
        >
          Reject deposit
        </button>
      </div>
      <p className="text-[11px] text-slate-400">
        This link is single-use and expires 30 minutes after the deposit was submitted. Every action is
        logged in the audit trail with your admin identity.
      </p>
    </div>
  );
}
