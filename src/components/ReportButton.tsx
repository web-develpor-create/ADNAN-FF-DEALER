'use client';

import { useState } from 'react';
import { Spinner, InlineError, InlineSuccess } from './ui';
import { REPORT_REASONS } from '@/lib/validation';

export default function ReportButton({
  listingPublicId,
  isSignedIn
}: {
  listingPublicId: string;
  isSignedIn: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function submit() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/listings/${listingPublicId}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, details })
      });
      const data = await res.json();
      if (data.ok) {
        setSuccess(data.message);
        setTimeout(() => setOpen(false), 2200);
      } else {
        setError(data.error ?? 'Something went wrong');
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  if (!isSignedIn) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="text-xs font-semibold text-slate-400 underline-offset-2 transition-colors hover:text-slate-600 hover:underline"
      >
        Report this listing
      </button>
    );
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="text-xs font-semibold text-slate-400 underline-offset-2 transition-colors hover:text-slate-600 hover:underline"
      >
        Report this listing
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 animate-fade-in"
          onClick={() => !loading && setOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-slate-900">Report this listing</h3>
            <p className="mt-1 text-sm text-slate-500">
              Help keep the marketplace safe. Our admin reviews every report.
            </p>

            <div className="mt-4 space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-slate-700">Reason</span>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                >
                  {REPORT_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-slate-700">
                  Details (optional)
                </span>
                <textarea
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  rows={3}
                  maxLength={500}
                  placeholder="Describe the problem with this listing…"
                  className="w-full resize-none rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                />
              </label>

              <InlineError message={error} />
              <InlineSuccess message={success} />

              <div className="flex gap-2.5">
                <button
                  onClick={() => setOpen(false)}
                  disabled={loading}
                  className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={submit}
                  disabled={loading}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
                >
                  {loading && <Spinner />}
                  Submit report
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
