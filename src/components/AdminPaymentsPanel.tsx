'use client';

import { useCallback, useEffect, useState, FormEvent } from 'react';
import { formatPKR, formatDateTime, METHOD_LABEL } from '@/lib/format';
import { Spinner, InlineError } from '@/components/ui';

/* ---------------- API shapes ---------------- */

interface AiReport {
  engine?: string;
  adminReviewRequired?: boolean;
  disclaimer?: string;
  verifiedDetails?: { label: string; submitted: string | null; onScreenshot: string | null; match: string }[];
  mismatches?: { field: string; severity: string; detail: string }[];
  duplicateCheck?: { transactionRefReused: boolean; screenshotReused: boolean; details: string[] };
  fraudRiskIndicators?: { code: string; severity: string; detail: string }[];
  riskLevel?: string;
  aiConfidence?: number | null;
}

interface Deposit {
  id: number;
  username: string;
  email: string;
  requestCode: string | null;
  amount: number;
  method: string;
  senderName: string | null;
  trxRef: string;
  status: string;
  note: string | null;
  createdAt: string;
  decidedAt: string | null;
  aiStatus: string | null;
  aiRiskLevel: string | null;
  aiConfidence: number | null;
  aiReport: AiReport | null;
  whatsappStatus: string | null;
  hasScreenshot: boolean;
}

interface Withdrawal {
  id: number;
  username: string;
  email: string;
  requestCode: string;
  amount: number;
  method: string;
  accountNumber: string;
  accountHolderName: string;
  instructions: string | null;
  status: string;
  adminNote: string | null;
  paymentReference: string | null;
  decidedAt: string | null;
  paidAt: string | null;
  createdAt: string;
}

interface FraudFlag {
  id: number;
  entity_id: number;
  request_code: string | null;
  username: string;
  source: string;
  amount: number | null;
  method: string | null;
  detail: string | null;
  created_at: string;
}

interface AuditRow {
  id: number;
  action: string;
  entityType: string;
  entityId: number;
  detail: Record<string, unknown> | null;
  createdAt: string;
  actor: string | null;
}

interface Overview {
  ok: boolean;
  deposits: Deposit[];
  withdrawals: Withdrawal[];
  balances: { user_id: number; username: string; email: string; total: number; held: number }[];
  transactions: { id: number; amount: number; kind: string; note: string | null; createdAt: string; username: string; actor: string | null }[];
  fraudFlags: FraudFlag[];
  audit: AuditRow[];
  counts: { pending_deposits: number; pending_withdrawals: number; approved_withdrawals: number; high_risk: number; fraud_confirmed: number };
  whatsappOutbox: { status: string; n: number }[];
  integrations: { whatsapp: boolean; aiVerification: boolean };
}

const DEPOSIT_STATUS_META: Record<string, string> = {
  pending: 'bg-amber-500/12 text-amber-500',
  approved: 'bg-emerald-500/12 text-emerald-500',
  verified: 'bg-emerald-500/12 text-emerald-500',
  rejected: 'bg-red-500/12 text-red-500'
};

const WITHDRAWAL_STATUS_META: Record<string, string> = {
  pending: 'bg-amber-500/12 text-amber-500',
  approved: 'bg-sky-500/12 text-sky-500',
  rejected: 'bg-red-500/12 text-red-500',
  paid: 'bg-emerald-500/12 text-emerald-500'
};

const RISK_META: Record<string, string> = {
  low: 'bg-emerald-500/12 text-emerald-600',
  medium: 'bg-amber-500/12 text-amber-500',
  high: 'bg-red-500/12 text-red-500',
  unknown: 'bg-slate-200 text-slate-500'
};

const KIND_META: Record<string, string> = {
  topup: 'Deposit',
  withdrawal: 'Withdrawal',
  admin_credit: 'Admin credit',
  admin_debit: 'Admin debit',
  gift_reward: 'Gift card reward',
  topup_order: 'Diamond top-up',
  topup_order_refund: 'Top-up refund'
};

/**
 * ADMIN payment management hub — deposits (with evidence + AI reports),
 * withdrawals (hold/paid lifecycle), fraud flags and the full ledger.
 * Only authorized admins can reach this page (layout + API re-checks).
 */
export default function AdminPaymentsPanel() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState('');
  const [tab, setTab] = useState<'deposits' | 'withdrawals' | 'fraud' | 'ledger'>('deposits');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/wallet', { cache: 'no-store' });
      const d = await res.json();
      if (res.ok && d.ok) setData(d);
      else setError(d.error || 'Failed to load payment overview');
    } catch {
      setError('Network error while loading the payment overview');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function done(msg: string) {
    setFlash(msg);
    setError('');
    load();
  }
  function fail(msg: string) {
    setError(msg);
    load();
  }

  if (!data && !error) return <Spinner className="mx-auto mt-10" />;
  if (error && !data) return <InlineError message={error} />;

  const pendingDeposits = data!.deposits.filter((d) => d.status === 'pending');
  const decidedDeposits = data!.deposits.filter((d) => d.status !== 'pending');
  const openWithdrawals = data!.withdrawals.filter((w) => w.status === 'pending' || w.status === 'approved');
  const decidedWithdrawals = data!.withdrawals.filter((w) => w.status === 'rejected' || w.status === 'paid');

  const tabs = [
    { key: 'deposits' as const, label: `Deposits (${data!.counts.pending_deposits})` },
    { key: 'withdrawals' as const, label: `Withdrawals (${data!.counts.pending_withdrawals + data!.counts.approved_withdrawals})` },
    { key: 'fraud' as const, label: `Fraud Flags (${data!.counts.high_risk + data!.counts.fraud_confirmed})` },
    { key: 'ledger' as const, label: 'Ledger & Balances' }
  ];

  return (
    <div className="space-y-5">
      {/* Integration status — honest, never faked */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-xs shadow-card">
        <span className={`rounded-full px-2.5 py-1 font-bold uppercase ${data!.integrations.whatsapp ? 'bg-emerald-500/12 text-emerald-600' : 'bg-slate-200 text-slate-500'}`}>
          WhatsApp Cloud API: {data!.integrations.whatsapp ? 'configured' : 'not configured'}
        </span>
        <span className={`rounded-full px-2.5 py-1 font-bold uppercase ${data!.integrations.aiVerification ? 'bg-emerald-500/12 text-emerald-600' : 'bg-slate-200 text-slate-500'}`}>
          AI vision: {data!.integrations.aiVerification ? 'configured' : 'deterministic checks only'}
        </span>
        {data!.whatsappOutbox.map((o) => (
          <span key={o.status} className="rounded-full bg-brand-500/8 px-2.5 py-1 font-bold uppercase text-brand-700">
            WhatsApp {o.status}: {o.n}
          </span>
        ))}
        {!data!.integrations.whatsapp && (
          <span className="text-slate-400">
            Set WHATSAPP_CLOUD_TOKEN / WHATSAPP_PHONE_NUMBER_ID in Netlify env to activate alerts.
          </span>
        )}
      </div>

      {flash && (
        <p className="rounded-xl bg-emerald-500/10 px-4 py-3 text-sm font-semibold text-emerald-600">{flash}</p>
      )}
      {error && (
        <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-500">{error}</p>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
              tab === t.key ? 'bg-brand-600 text-white shadow-md' : 'bg-surface text-slate-600 shadow-card hover:text-brand-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'deposits' && (
        <DepositsTab pending={pendingDeposits} decided={decidedDeposits} onDone={done} onFail={fail} />
      )}
      {tab === 'withdrawals' && (
        <WithdrawalsTab open={openWithdrawals} decided={decidedWithdrawals} onDone={done} onFail={fail} />
      )}
      {tab === 'fraud' && <FraudTab flags={data!.fraudFlags} audit={data!.audit} />}
      {tab === 'ledger' && <LedgerTab data={data!} onDone={done} onFail={fail} />}
    </div>
  );
}

/* ================================================================== */
/* DEPOSITS TAB                                                        */
/* ================================================================== */

function DepositsTab({
  pending,
  decided,
  onDone,
  onFail
}: {
  pending: Deposit[];
  decided: Deposit[];
  onDone: (m: string) => void;
  onFail: (m: string) => void;
}) {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
          Pending deposit requests ({pending.length}) — evidence + AI report
        </h2>
        {pending.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">
            No pending deposits — nothing is credited without your verification against the receiving account.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {pending.map((d) => (
              <PendingDepositCard key={d.id} deposit={d} onDone={onDone} onFail={onFail} />
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-line bg-surface shadow-card">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Deposit history — approved & rejected
          </h2>
        </div>
        {decided.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-400">No decided deposits yet</p>
        ) : (
          <div className="divide-y divide-slate-50">
            {decided.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className={`rounded-md px-2 py-1 text-[10px] font-bold uppercase ${DEPOSIT_STATUS_META[d.status] ?? 'bg-slate-100'}`}>
                  {d.status}
                </span>
                <span className="font-mono text-xs text-slate-500">{d.requestCode ?? `#${d.id}`}</span>
                <span className="text-sm font-bold text-slate-800">{formatPKR(d.amount)}</span>
                <span className="text-xs text-slate-500">
                  @{d.username} · {METHOD_LABEL[d.method] ?? d.method} · ref {d.trxRef}
                </span>
                {d.aiRiskLevel && (
                  <span className={`rounded-md px-2 py-1 text-[10px] font-bold uppercase ${RISK_META[d.aiRiskLevel] ?? 'bg-slate-100'}`}>
                    AI risk {d.aiRiskLevel}
                  </span>
                )}
                <span className="ml-auto text-[11px] text-slate-400">{formatDateTime(d.decidedAt ?? d.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function PendingDepositCard({
  deposit: d,
  onDone,
  onFail
}: {
  deposit: Deposit;
  onDone: (m: string) => void;
  onFail: (m: string) => void;
}) {
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [fraud, setFraud] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showEvidence, setShowEvidence] = useState(false);
  const [showReport, setShowReport] = useState(true);

  async function decide(action: 'approve' | 'reject') {
    if (action === 'approve' && !confirmed) {
      onFail('Tick the confirmation box: "I confirm the payment was actually received".');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/wallet/deposits/${d.id}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action,
          note,
          confirmedReceived: action === 'approve' ? confirmed : undefined,
          confirmedFraud: action === 'reject' ? fraud : undefined
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) onFail(data.error || 'Decision failed');
      else onDone(data.message);
    } catch {
      onFail('Network error');
    } finally {
      setBusy(false);
    }
  }

  const report = d.aiReport;
  const highRisk = d.aiRiskLevel === 'high';

  return (
    <div className={`rounded-xl border p-4 ${highRisk ? 'border-red-300 bg-red-500/5' : 'border-slate-100'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-black text-slate-800">
            <span className="font-mono">{d.requestCode ?? `#${d.id}`}</span> · {formatPKR(d.amount)} ·{' '}
            {METHOD_LABEL[d.method] ?? d.method}
            {d.aiRiskLevel && (
              <span className={`ml-2 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${RISK_META[d.aiRiskLevel] ?? 'bg-slate-100'}`}>
                AI risk {d.aiRiskLevel}
                {d.aiConfidence != null ? ` · confidence ${d.aiConfidence}%` : ''}
              </span>
            )}
          </p>
          <p className="text-xs text-slate-500">
            @{d.username} ({d.email}) · sender: <span className="font-semibold">{d.senderName ?? '—'}</span> · ref:{' '}
            <span className="font-mono">{d.trxRef}</span>
          </p>
          <p className="text-[11px] text-slate-400">
            {formatDateTime(d.createdAt)} · WhatsApp alert: {d.whatsappStatus ?? 'not sent'}
            {d.aiStatus ? ` · AI: ${d.aiStatus.replace('-', ' ')}` : ''}
          </p>
        </div>
        <div className="flex gap-2">
          {d.hasScreenshot && (
            <button
              onClick={() => setShowEvidence((v) => !v)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:border-brand-300"
            >
              {showEvidence ? 'Hide evidence' : 'View screenshot'}
            </button>
          )}
        </div>
      </div>

      {showEvidence && (
        <div className="mt-3 rounded-xl border border-slate-200 bg-white p-2">
          {/* Admin-only evidence URL; bytes live in PostgreSQL, served with no-store. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/admin/wallet/deposits/${d.id}/screenshot`}
            alt={`Payment evidence for ${d.requestCode ?? d.id}`}
            className="max-h-[420px] w-full rounded-lg object-contain"
          />
        </div>
      )}

      {/* AI verification report */}
      <div className="mt-3">
        <button
          onClick={() => setShowReport((v) => !v)}
          className="text-xs font-bold text-brand-600 hover:underline"
        >
          {showReport ? 'Hide AI verification report' : 'Show AI verification report'}
        </button>
        {showReport && <AiReportView report={report} />}
      </div>

      <div className="mt-3 space-y-2">
        <input
          type="text"
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional decision note (shared with the customer in chat)"
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 outline-none focus:border-brand-400"
        />
        <label className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-emerald-600"
          />
          <span>
            <strong className="font-bold">I confirm the payment was ACTUALLY received</strong> in the admin
            payment account / official provider records — verified beyond the screenshot and the AI report.
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => decide('approve')}
            disabled={busy}
            className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-600 disabled:opacity-60"
          >
            Approve & credit {formatPKR(d.amount)}
          </button>
          <button
            onClick={() => decide('reject')}
            disabled={busy}
            className="rounded-xl border border-red-200 px-4 py-2 text-xs font-bold text-red-500 transition-colors hover:bg-red-500/10 disabled:opacity-60"
          >
            Reject
          </button>
          <label className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <input type="checkbox" checked={fraud} onChange={(e) => setFraud(e.target.checked)} className="h-3.5 w-3.5 accent-red-500" />
            mark as confirmed fraud (audited)
          </label>
        </div>
        <p className="text-[11px] text-slate-400">
          Approvals are credited exactly once (idempotent). Rejections release nothing — the customer can
          appeal in chat. Every action lands in the audit log.
        </p>
      </div>
    </div>
  );
}

/** Structured AI verification report viewer. */
function AiReportView({ report }: { report: AiReport | null }) {
  if (!report) {
    return (
      <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
        No AI report was generated for this request — review the evidence manually field by field.
      </p>
    );
  }
  const matchIcon = (m: string) =>
    m === 'match' ? '✓' : m === 'mismatch' ? '✗' : m === 'not_visible' ? '–' : '?';
  return (
    <div className="mt-2 space-y-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3 text-xs">
      <p className="rounded-lg bg-amber-500/10 px-3 py-2 font-semibold text-amber-600">
        ADMIN REVIEW REQUIRED — {report.disclaimer ?? 'AI is a pre-check only; verify against the receiving account.'}
      </p>

      {report.verifiedDetails && report.verifiedDetails.length > 0 && (
        <div>
          <p className="mb-1 font-black uppercase tracking-wider text-slate-400">Verified details</p>
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left">
              <tbody className="divide-y divide-slate-100">
                {report.verifiedDetails.map((row, i) => (
                  <tr key={i}>
                    <td className="px-2.5 py-1.5 font-semibold text-slate-600">{row.label}</td>
                    <td className="max-w-[180px] truncate px-2.5 py-1.5 text-slate-800">{row.submitted ?? '—'}</td>
                    <td className="max-w-[180px] truncate px-2.5 py-1.5 text-slate-800">{row.onScreenshot ?? 'not visible'}</td>
                    <td
                      className={`px-2.5 py-1.5 font-bold ${
                        row.match === 'match'
                          ? 'text-emerald-600'
                          : row.match === 'mismatch'
                            ? 'text-red-500'
                            : 'text-slate-400'
                      }`}
                    >
                      {matchIcon(row.match)} {row.match.replace('_', ' ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {report.mismatches && report.mismatches.length > 0 && (
        <div>
          <p className="mb-1 font-black uppercase tracking-wider text-red-500">Mismatches</p>
          <ul className="space-y-1">
            {report.mismatches.map((m, i) => (
              <li key={i} className="rounded-lg bg-red-500/8 px-3 py-1.5 text-slate-700">
                <span className="font-bold uppercase">{m.field}</span> — {m.detail}
              </li>
            ))}
          </ul>
        </div>
      )}

      {report.duplicateCheck && (
        <div>
          <p className="mb-1 font-black uppercase tracking-wider text-slate-400">Duplicate check</p>
          <p className="text-slate-600">
            Reference reused: <span className={report.duplicateCheck.transactionRefReused ? 'font-bold text-red-500' : 'text-emerald-600'}>
              {report.duplicateCheck.transactionRefReused ? 'YES' : 'no'}
            </span>
            {' · '}Screenshot reused: <span className={report.duplicateCheck.screenshotReused ? 'font-bold text-red-500' : 'text-emerald-600'}>
              {report.duplicateCheck.screenshotReused ? 'YES' : 'no'}
            </span>
          </p>
        </div>
      )}

      {report.fraudRiskIndicators && report.fraudRiskIndicators.length > 0 && (
        <div>
          <p className="mb-1 font-black uppercase tracking-wider text-slate-400">Fraud risk indicators</p>
          <ul className="space-y-1">
            {report.fraudRiskIndicators.map((f, i) => (
              <li key={i} className="rounded-lg bg-slate-100 px-3 py-1.5 text-slate-700">
                <span
                  className={`font-bold uppercase ${
                    f.severity === 'high' ? 'text-red-500' : f.severity === 'medium' ? 'text-amber-500' : 'text-slate-400'
                  }`}
                >
                  {f.code}
                </span>{' '}
                — {f.detail}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-slate-400">
        Engine: {report.engine ?? '—'} · AI confidence: {report.aiConfidence != null ? `${report.aiConfidence}%` : 'n/a'} · risk: {report.riskLevel ?? '—'}
      </p>
    </div>
  );
}

/* ================================================================== */
/* WITHDRAWALS TAB                                                     */
/* ================================================================== */

function WithdrawalsTab({
  open,
  decided,
  onDone,
  onFail
}: {
  open: Withdrawal[];
  decided: Withdrawal[];
  onDone: (m: string) => void;
  onFail: (m: string) => void;
}) {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
          Open withdrawal requests ({open.length}) — amount is HELD from the wallet
        </h2>
        {open.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">No open withdrawals</p>
        ) : (
          <div className="mt-4 space-y-4">
            {open.map((w) => (
              <WithdrawalCard key={w.id} withdrawal={w} onDone={onDone} onFail={onFail} />
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-line bg-surface shadow-card">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Withdrawal history — paid & rejected
          </h2>
        </div>
        {decided.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-400">No decided withdrawals yet</p>
        ) : (
          <div className="divide-y divide-slate-50">
            {decided.map((w) => (
              <div key={w.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className={`rounded-md px-2 py-1 text-[10px] font-bold uppercase ${WITHDRAWAL_STATUS_META[w.status] ?? 'bg-slate-100'}`}>
                  {w.status}
                </span>
                <span className="font-mono text-xs text-slate-500">{w.requestCode}</span>
                <span className="text-sm font-bold text-slate-800">{formatPKR(w.amount)}</span>
                <span className="text-xs text-slate-500">
                  @{w.username} · {METHOD_LABEL[w.method] ?? w.method} → {w.accountNumber} ({w.accountHolderName})
                </span>
                {w.paymentReference && <span className="text-xs text-slate-400">ref {w.paymentReference}</span>}
                <span className="ml-auto text-[11px] text-slate-400">{formatDateTime(w.paidAt ?? w.decidedAt ?? w.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function WithdrawalCard({
  withdrawal: w,
  onDone,
  onFail
}: {
  withdrawal: Withdrawal;
  onDone: (m: string) => void;
  onFail: (m: string) => void;
}) {
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function decide(action: 'approve' | 'reject' | 'mark_paid') {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/wallet/withdrawals/${w.id}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, payment_reference: action === 'mark_paid' ? reference : undefined, note })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) onFail(data.error || 'Decision failed');
      else onDone(data.message);
    } catch {
      onFail('Network error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-slate-100 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-black text-slate-800">
            <span className="font-mono">{w.requestCode}</span> · {formatPKR(w.amount)} ·{' '}
            <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${WITHDRAWAL_STATUS_META[w.status] ?? 'bg-slate-100'}`}>
              {w.status}
            </span>
          </p>
          <p className="text-xs text-slate-500">
            @{w.username} · {METHOD_LABEL[w.method] ?? w.method} → <span className="font-mono">{w.accountNumber}</span> ({w.accountHolderName})
          </p>
          <p className="text-[11px] text-slate-400">
            {formatDateTime(w.createdAt)}
            {w.instructions ? ` · instructions: ${w.instructions}` : ''}
          </p>
        </div>
      </div>

      <div className="mt-3 space-y-2">
        <input
          type="text"
          maxLength={100}
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          placeholder="Payment transaction ID (required when marking PAID)"
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 outline-none focus:border-brand-400"
        />
        <input
          type="text"
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional note (shared with the customer in chat)"
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 outline-none focus:border-brand-400"
        />
        <div className="flex flex-wrap items-center gap-2">
          {w.status === 'pending' && (
            <button
              onClick={() => decide('approve')}
              disabled={busy}
              className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-sky-600 disabled:opacity-60"
            >
              Approve (hold stays)
            </button>
          )}
          <button
            onClick={() => decide('mark_paid')}
            disabled={busy || !reference}
            title={reference ? '' : 'Enter the outgoing payment transaction ID first'}
            className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-600 disabled:opacity-60"
          >
            Mark PAID (debit wallet)
          </button>
          <button
            onClick={() => decide('reject')}
            disabled={busy}
            className="rounded-xl border border-red-200 px-4 py-2 text-xs font-bold text-red-500 transition-colors hover:bg-red-500/10 disabled:opacity-60"
          >
            Reject (release hold)
          </button>
        </div>
        <p className="text-[11px] text-slate-400">
          Send the payment MANUALLY from the admin account first — only then mark it PAID with the real
          payment reference. Marking PAID debits the ledger exactly once and refuses negative balances.
        </p>
      </div>
    </div>
  );
}

/* ================================================================== */
/* FRAUD FLAGS TAB                                                     */
/* ================================================================== */

function FraudTab({ flags, audit }: { flags: FraudFlag[]; audit: AuditRow[] }) {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
          Fraud flags — AI high-risk deposits & confirmed fraud
        </h2>
        <p className="mt-1 text-[11px] text-slate-400">
          AI can flag suspicious evidence but NEVER bans accounts automatically: review the evidence and
          make the final decision here. Confirmed fraud is auditable; suspensions remain a manual,
          separate admin action.
        </p>
        {flags.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">No fraud flags — nothing suspicious flagged yet</p>
        ) : (
          <div className="mt-4 divide-y divide-slate-50">
            {flags.map((f) => (
              <div key={f.id} className="py-3">
                <p className="text-sm font-bold text-slate-800">
                  <span
                    className={`mr-2 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                      f.source === 'fraud_confirmed' ? 'bg-red-500/12 text-red-500' : 'bg-amber-500/12 text-amber-500'
                    }`}
                  >
                    {f.source === 'fraud_confirmed' ? 'confirmed fraud' : 'AI high risk'}
                  </span>
                  {f.request_code ? <span className="font-mono">{f.request_code}</span> : `audit #${f.id}`}
                  {f.amount ? ` · ${formatPKR(f.amount)}` : ''} · @{f.username}
                </p>
                <p className="max-w-[720px] break-words text-[11px] text-slate-500">
                  {f.detail ?? ''} · {formatDateTime(f.created_at)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-line bg-surface shadow-card">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Audit trail — every admin payment action
          </h2>
        </div>
        {audit.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-400">No audit entries yet</p>
        ) : (
          <div className="divide-y divide-slate-50">
            {audit.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center gap-2 px-5 py-2.5 text-xs">
                <span className="rounded-md bg-brand-500/8 px-2 py-0.5 font-bold uppercase text-brand-700">{a.action}</span>
                <span className="font-mono text-slate-500">
                  {a.entityType}#{a.entityId}
                </span>
                <span className="text-slate-600">
                  by @{a.actor ?? 'system'} · {formatDateTime(a.createdAt)}
                </span>
                <span className="min-w-0 flex-1 truncate text-slate-400">
                  {a.detail ? JSON.stringify(a.detail).slice(0, 120) : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ================================================================== */
/* LEDGER TAB (balances / manual adjust / full ledger)                 */
/* ================================================================== */

function LedgerTab({
  data,
  onDone,
  onFail
}: {
  data: Overview;
  onDone: (m: string) => void;
  onFail: (m: string) => void;
}) {
  const [users, setUsers] = useState<{ id: number; username: string }[]>([]);
  const [userId, setUserId] = useState('');
  const [amount, setAmount] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustBusy, setAdjustBusy] = useState(false);
  const [adjustError, setAdjustError] = useState('');

  useEffect(() => {
    fetch('/api/admin/users')
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) {
          setUsers((d.users ?? []).map((u: { id: number; username: string }) => ({ id: u.id, username: u.username })));
        }
      })
      .catch(() => {});
  }, []);

  async function adjust(e: FormEvent) {
    e.preventDefault();
    setAdjustBusy(true);
    setAdjustError('');
    try {
      const res = await fetch('/api/admin/wallet/adjust', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userId: Number(userId), amount: Number(amount), note: adjustNote })
      });
      const d = await res.json();
      if (!res.ok || !d.ok) setAdjustError(d.error || 'Adjustment failed');
      else {
        onDone(d.message);
        setAmount('');
        setAdjustNote('');
      }
    } catch {
      setAdjustError('Network error');
    } finally {
      setAdjustBusy(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form onSubmit={adjust} className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">Manual wallet adjustment</h2>
        <p className="mt-1 text-xs text-slate-400">
          Every adjustment is written to the append-only ledger, audited and messaged to the customer.
          Debits cannot overdraw the available balance.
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
            <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-500">{adjustError}</p>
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

      <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
          Customer balances ({data.balances.length})
        </h2>
        <div className="mt-3 max-h-72 divide-y divide-slate-50 overflow-y-auto">
          {data.balances.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">No wallet activity yet</p>
          ) : (
            data.balances.map((b) => (
              <div key={b.user_id} className="flex items-center justify-between py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-800">@{b.username}</p>
                  <p className="truncate text-[11px] text-slate-400">{b.email}</p>
                </div>
                <div className="text-right">
                  <p className={`text-sm font-black ${b.total < 0 ? 'text-red-500' : 'text-slate-900'}`}>
                    {formatPKR(b.total)}
                  </p>
                  {b.held > 0 && <p className="text-[10px] font-bold text-sky-500">{formatPKR(b.held)} held</p>}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-surface shadow-card lg:col-span-2">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Wallet ledger — all customers (latest {data.transactions.length})
          </h2>
        </div>
        <div className="divide-y divide-slate-50">
          {data.transactions.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-400">No transactions yet</p>
          ) : (
            data.transactions.map((t) => (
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
