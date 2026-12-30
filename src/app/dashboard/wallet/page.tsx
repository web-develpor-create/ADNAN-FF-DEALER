import { redirect } from 'next/navigation';
import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { getSettings, hasPaymentDetails } from '@/lib/settings';
import { formatPKR, formatDateTime } from '@/lib/format';
import { METHOD_LABEL } from '@/lib/format';
import WalletTopupForm from '@/components/WalletTopupForm';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'My Vault / Wallet' };

const KIND_META: Record<string, { label: string; positive: boolean }> = {
  topup: { label: 'Top-up (verified)', positive: true },
  admin_credit: { label: 'Admin credit', positive: true },
  admin_debit: { label: 'Admin debit', positive: false }
};

/**
 * Customer wallet. Balance = real SUM of the append-only ledger; pending
 * top-up requests and the configured JazzCash/EasyPaisa numbers come from
 * the admin-managed settings. Nothing is ever auto-credited.
 */
export default async function WalletPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/dashboard/wallet');

  if (user.role === 'admin') redirect('/dashboard/wallet/admin');

  const [balance, pending, recent, settings] = await Promise.all([
    query<{ total: number }>(
      'SELECT COALESCE(SUM(amount), 0)::int AS total FROM wallet_transactions WHERE user_id = $1',
      [user.id]
    ),
    query<{ id: number; amount: number; method: string; status: string; created_at: Date }>(
      `SELECT id, amount, method, status, created_at
       FROM wallet_topups WHERE user_id = $1
       ORDER BY created_at DESC LIMIT 5`,
      [user.id]
    ),
    query<{ id: number; amount: number; kind: string; note: string | null; created_at: Date }>(
      `SELECT id, amount, kind, note, created_at
       FROM wallet_transactions WHERE user_id = $1
       ORDER BY created_at DESC, id DESC LIMIT 5`,
      [user.id]
    ),
    getSettings()
  ]);

  const methods = [
    { key: 'jazzcash' as const, label: 'JazzCash', number: settings.jazzcash_number },
    { key: 'easypaisa' as const, label: 'EasyPaisa', number: settings.easypaisa_number }
  ].filter((m) => Boolean(m.number));

  const balanceValue = balance.rows[0].total;

  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">My Vault / Wallet</h1>
      <p className="mt-1 text-sm text-slate-500">
        Your verified balance and real transaction history. Funds are credited only after the
        admin verifies your payment.
      </p>

      {/* Balance + top-up */}
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <div className="rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 p-6 text-white shadow-lg">
            <p className="text-xs font-bold uppercase tracking-widest text-white/70">
              Available balance
            </p>
            <p className="mt-2 text-3xl font-black tracking-tight">{formatPKR(balanceValue)}</p>
            <p className="mt-3 text-xs text-white/70">
              @ {user.username} · verified funds only
            </p>
          </div>

          <div className="mt-5">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
              Request a top-up
            </h2>
            <div className="mt-3">
              <WalletTopupForm methods={methods} />
            </div>
          </div>
        </div>

        <div className="space-y-6">
          {/* Pending top-up requests */}
          <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
              My top-up requests
            </h2>
            <div className="mt-3 divide-y divide-slate-50">
              {pending.rows.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-400">No top-up requests yet</p>
              ) : (
                pending.rows.map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-800">
                        {formatPKR(t.amount)}{' '}
                        <span className="text-xs font-semibold text-slate-400">
                          · {METHOD_LABEL[t.method] ?? t.method}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-400">{formatDateTime(t.created_at)}</p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${
                        t.status === 'pending'
                          ? 'bg-amber-500/12 text-amber-500'
                          : t.status === 'verified'
                            ? 'bg-emerald-500/12 text-emerald-500'
                            : 'bg-red-500/12 text-red-500'
                      }`}
                    >
                      {t.status}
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
                  No transactions yet — your verified credits and admin adjustments will appear here.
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
                      <span
                        className={`text-sm font-black ${
                          t.amount > 0 ? 'text-emerald-500' : 'text-red-500'
                        }`}
                      >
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
              <strong className="font-bold text-emerald-500">Payment safety:</strong> always send
              money only to the account numbers shown above (configured by the admin), keep your
              receipt, and never share your account password. Wallet credit happens only after
              admin verification.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
