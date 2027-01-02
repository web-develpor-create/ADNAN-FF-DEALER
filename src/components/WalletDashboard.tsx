import { redirect } from 'next/navigation';
import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { getSettings, hasPaymentDetails, withdrawalLimits } from '@/lib/settings';
import { getWalletSummary } from '@/lib/wallet';
import { formatPKR, formatDateTime } from '@/lib/format';
import { METHOD_LABEL } from '@/lib/format';
import WalletTabs from '@/components/WalletTabs';

export const KIND_META: Record<string, { label: string; positive: boolean }> = {
  topup: { label: 'Deposit (approved)', positive: true },
  withdrawal: { label: 'Withdrawal (paid out)', positive: false },
  admin_credit: { label: 'Admin credit', positive: true },
  admin_debit: { label: 'Admin debit', positive: false },
  gift_reward: { label: 'Gift card reward', positive: true },
  topup_order: { label: 'Diamond top-up (paid)', positive: false },
  topup_order_refund: { label: 'Diamond top-up refund', positive: true }
};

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

/**
 * Shared customer wallet view (server component) used by
 * /dashboard/wallet, /dashboard/wallet/deposit (Add Funds) and
 * /dashboard/wallet/withdraw (Withdraw Funds). Every number is REAL:
 *  - balance = SUM of the append-only ledger
 *  - pending deposits = customer's deposit requests still under review
 *  - pending withdrawals = funds HELD for payout requests
 *  - available = balance - held withdrawals
 * Nothing is ever credited or debited automatically.
 */
export default async function WalletDashboard({
  initialTab = 'deposit',
  heading = 'My Vault / Wallet',
  intro = 'Your verified balance, pending deposits, held withdrawals and real transaction history. Funds are credited only after the admin verifies your payment against the receiving account.'
}: {
  initialTab?: 'deposit' | 'withdraw';
  heading?: string;
  intro?: string;
}) {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/dashboard/wallet');
  if (user.role === 'admin') redirect('/dashboard/wallet/admin');

  const [summary, deposits, withdrawals, recent, settings] = await Promise.all([
    getWalletSummary({ query }, user.id),
    query<{ id: number; request_code: string; amount: number; method: string; status: string; ai_risk_level: string | null; created_at: Date; note: string | null }>(
      `SELECT id, request_code, amount, method, status, ai_risk_level, created_at, note
       FROM wallet_topups WHERE user_id = $1
       ORDER BY created_at DESC, id DESC LIMIT 8`,
      [user.id]
    ),
    query<{ id: number; request_code: string; amount: number; method: string; status: string; created_at: Date; admin_note: string | null; payment_reference: string | null }>(
      `SELECT id, request_code, amount, method, status, created_at, admin_note, payment_reference
       FROM wallet_withdrawals WHERE user_id = $1
       ORDER BY created_at DESC, id DESC LIMIT 8`,
      [user.id]
    ),
    query<{ id: number; amount: number; kind: string; note: string | null; created_at: Date }>(
      `SELECT id, amount, kind, note, created_at
       FROM wallet_transactions WHERE user_id = $1
       ORDER BY created_at DESC, id DESC LIMIT 6`,
      [user.id]
    ),
    getSettings()
  ]);

  const methods = [
    { key: 'jazzcash' as const, label: 'JazzCash', number: settings.jazzcash_number },
    { key: 'easypaisa' as const, label: 'EasyPaisa', number: settings.easypaisa_number }
  ].filter((m) => Boolean(m.number));

  const limits = withdrawalLimits(settings);

  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">{heading}</h1>
      <p className="mt-1 text-sm text-slate-500">{intro}</p>

      {/* Balance overview */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 p-5 text-white shadow-lg">
          <p className="text-xs font-bold uppercase tracking-widest text-white/70">Available balance</p>
          <p className="mt-2 text-2xl font-black tracking-tight">{formatPKR(summary.available)}</p>
          <p className="mt-2 text-[11px] text-white/70">@ {user.username} · spendable funds</p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Ledger balance</p>
          <p className="mt-2 text-2xl font-black tracking-tight text-slate-900">{formatPKR(summary.balance)}</p>
          <p className="mt-2 text-[11px] text-slate-400">Total verified credits − debits</p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Pending deposits</p>
          <p className="mt-2 text-2xl font-black tracking-tight text-amber-500">
            {formatPKR(summary.pendingDepositsSum)}
          </p>
          <p className="mt-2 text-[11px] text-slate-400">
            {summary.pendingDepositsCount} request{summary.pendingDepositsCount === 1 ? '' : 's'} under review
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Held for withdrawals</p>
          <p className="mt-2 text-2xl font-black tracking-tight text-sky-600">
            {formatPKR(summary.heldWithdrawalsSum)}
          </p>
          <p className="mt-2 text-[11px] text-slate-400">
            {summary.heldWithdrawalsCount} request{summary.heldWithdrawalsCount === 1 ? '' : 's'} awaiting payout
          </p>
        </div>
      </div>

      {/* Actions + lists */}
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <WalletTabs
          methods={methods}
          accountHolderName={settings.account_holder_name}
          limits={limits}
          available={summary.available}
          initialTab={initialTab}
        />

        <div className="space-y-6">
          {/* Deposit requests */}
          <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
              My deposit requests
            </h2>
            <div className="mt-3 divide-y divide-slate-50">
              {deposits.rows.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-400">No deposit requests yet</p>
              ) : (
                deposits.rows.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-800">
                        {formatPKR(d.amount)}{' '}
                        <span className="text-xs font-semibold text-slate-400">
                          · {METHOD_LABEL[d.method] ?? d.method} ·{' '}
                          <span className="font-mono">{d.request_code ?? `DEP-${String(d.id).padStart(6, '0')}`}</span>
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {formatDateTime(d.created_at)}
                        {d.note ? ` · ${d.note}` : ''}
                        {d.ai_risk_level ? ` · AI risk: ${d.ai_risk_level}` : ''}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${
                        DEPOSIT_STATUS_META[d.status] ?? 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {d.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Withdrawal requests */}
          <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
              My withdrawal requests
            </h2>
            <div className="mt-3 divide-y divide-slate-50">
              {withdrawals.rows.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-400">No withdrawal requests yet</p>
              ) : (
                withdrawals.rows.map((w) => (
                  <div key={w.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-800">
                        {formatPKR(w.amount)}{' '}
                        <span className="text-xs font-semibold text-slate-400">
                          · {METHOD_LABEL[w.method] ?? w.method} ·{' '}
                          <span className="font-mono">{w.request_code}</span>
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {formatDateTime(w.created_at)}
                        {w.status === 'paid' && w.payment_reference ? ` · ref ${w.payment_reference}` : ''}
                        {w.admin_note ? ` · ${w.admin_note}` : ''}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${
                        WITHDRAWAL_STATUS_META[w.status] ?? 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {w.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Recent transactions */}
          <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
                Recent transactions
              </h2>
              <a href="/dashboard/transactions" className="text-xs font-bold text-brand-600 hover:underline">
                View all
              </a>
            </div>
            <div className="mt-3 divide-y divide-slate-50">
              {recent.rows.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-400">
                  No transactions yet — approved deposits and paid withdrawals will appear here.
                </p>
              ) : (
                recent.rows.map((t) => {
                  const meta = KIND_META[t.kind] ?? { label: t.kind, positive: t.amount > 0 };
                  return (
                    <div key={t.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-800">{meta.label}</p>
                        <p className="max-w-[280px] truncate text-[11px] text-slate-400">
                          {t.note ?? formatDateTime(t.created_at)}
                        </p>
                      </div>
                      <span className={`text-sm font-black ${t.amount > 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                        {t.amount > 0 ? '+' : ''}
                        {formatPKR(t.amount)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {hasPaymentDetails(settings) && (
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/8 p-4 text-xs leading-relaxed text-slate-600">
              <strong className="font-bold text-emerald-500">Payment safety:</strong> always send money
              only to the account numbers shown above (configured by the admin), keep your original
              receipt, and never share your account password. Wallet credit happens only after admin
              verification — the AI report is an automatic pre-check, not a payment confirmation.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
