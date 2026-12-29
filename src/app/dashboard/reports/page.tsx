'use client';

import { useCallback, useEffect, useState } from 'react';
import { Spinner, InlineError, EmptyState } from '@/components/ui';
import { formatDateTime } from '@/lib/format';

interface Report {
  id: number;
  reason: string;
  details: string | null;
  status: 'open' | 'resolved' | 'dismissed';
  created_at: string;
  listing_public_id: string | null;
  listing_title: string | null;
  listing_status: string | null;
  reporter_username: string | null;
}

const STATUS_STYLES: Record<string, string> = {
  open: 'bg-amber-500/12 text-amber-400 ring-amber-200',
  resolved: 'bg-emerald-500/12 text-emerald-400 ring-emerald-200',
  dismissed: 'bg-slate-100 text-slate-500 ring-slate-200'
};

export default function ReportsPage() {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/reports', { cache: 'no-store' });
      const data = await res.json();
      if (data.ok) setReports(data.reports);
      else setError(data.error);
    } catch {
      setError('Failed to load reports');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function setStatus(report: Report, status: string) {
    setBusy(report.id);
    setError(null);
    try {
      const res = await fetch('/api/admin/reports', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportId: report.id, status })
      });
      const data = await res.json();
      if (data.ok) await load();
      else setError(data.error ?? 'Failed to update report');
    } catch {
      setError('Network error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-hero font-black italic tracking-tight text-slate-900">Listing reports</h1>
      <p className="mt-1 text-sm text-slate-500">
        User-submitted reports about suspicious or wrong listings. Review and act on each one.
      </p>

      <InlineError message={error} />

      <div className="mt-5 space-y-3">
        {reports === null ? (
          <div className="flex justify-center rounded-2xl border border-slate-100 bg-surface py-16 shadow-card">
            <Spinner className="text-brand-600" />
          </div>
        ) : reports.length === 0 ? (
          <EmptyState
            title="No reports"
            description="No listing reports have been submitted. The marketplace is running clean."
          />
        ) : (
          reports.map((r) => (
            <div
              key={r.id}
              className="rounded-2xl border border-slate-100 bg-surface p-5 shadow-card transition-all hover:shadow-card-hover"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ring-1 ${STATUS_STYLES[r.status]}`}
                    >
                      {r.status}
                    </span>
                    <span className="text-sm font-bold text-slate-900">{r.reason}</span>
                    <span className="text-xs text-slate-400">{formatDateTime(r.created_at)}</span>
                  </div>

                  <div className="mt-2 text-sm text-slate-600">
                    Listing:{' '}
                    {r.listing_public_id ? (
                      <a
                        href={`/listings/${r.listing_public_id}`}
                        className="font-semibold text-brand-600 hover:underline"
                      >
                        {r.listing_public_id} — {r.listing_title}
                        {r.listing_status && (
                          <span className="ml-1.5 text-xs font-medium text-slate-400">
                            ({r.listing_status})
                          </span>
                        )}
                      </a>
                    ) : (
                      <span className="italic text-slate-400">listing deleted</span>
                    )}
                  </div>

                  {r.details && (
                    <p className="mt-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
                      &ldquo;{r.details}&rdquo;
                    </p>
                  )}

                  <p className="mt-2 text-xs text-slate-400">
                    Reported by: {r.reporter_username ?? 'unknown user'}
                  </p>
                </div>

                <div className="flex shrink-0 flex-col gap-1.5">
                  {r.status !== 'resolved' && (
                    <button
                      onClick={() => setStatus(r, 'resolved')}
                      disabled={busy === r.id}
                      className="rounded-lg border border-emerald-500/30 px-3.5 py-2 text-xs font-bold text-emerald-400 transition-colors hover:bg-emerald-500/12 disabled:opacity-50"
                    >
                      Resolve
                    </button>
                  )}
                  {r.status !== 'dismissed' && (
                    <button
                      onClick={() => setStatus(r, 'dismissed')}
                      disabled={busy === r.id}
                      className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50"
                    >
                      Dismiss
                    </button>
                  )}
                  {r.status !== 'open' && (
                    <button
                      onClick={() => setStatus(r, 'open')}
                      disabled={busy === r.id}
                      className="rounded-lg px-3.5 py-2 text-xs font-bold text-slate-400 transition-colors hover:text-slate-600 disabled:opacity-50"
                    >
                      Reopen
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
