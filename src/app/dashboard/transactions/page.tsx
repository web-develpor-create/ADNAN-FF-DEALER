import { redirect } from 'next/navigation';
import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { formatPKR, formatDateTime } from '@/lib/format';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Transactions' };

const KIND_META: Record<string, string> = {
  topup: 'Deposit (approved)',
  withdrawal: 'Withdrawal (paid out)',
  admin_credit: 'Admin credit',
  admin_debit: 'Admin debit',
  gift_reward: 'Gift card reward',
  topup_order: 'Diamond top-up (paid)',
  topup_order_refund: 'Diamond top-up refund'
};

/**
 * Real wallet transaction records.
 *  - customers see their own ledger (user-specific by WHERE user_id)
 *  - admins see the full ledger across all customers (inspection view)
 */
export default async function TransactionsPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/dashboard/transactions');

  const isAdmin = user.role === 'admin';

  const rows = await query<{
    id: number;
    amount: number;
    kind: string;
    note: string | null;
    created_at: Date;
    username: string;
    actor: string | null;
    balance_after: number;
  }>(
    `SELECT w.id, w.amount, w.kind, w.note, w.created_at, u.username,
            a.username AS actor,
            SUM(w.amount) OVER (PARTITION BY w.user_id ORDER BY w.created_at, w.id) AS balance_after
     FROM wallet_transactions w
     JOIN users u ON u.id = w.user_id
     LEFT JOIN users a ON a.id = w.created_by
     ${isAdmin ? '' : 'WHERE w.user_id = $1'}
     ORDER BY w.created_at DESC, w.id DESC
     LIMIT 200`,
    isAdmin ? [] : [user.id]
  );

  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Transactions</h1>
      <p className="mt-1 text-sm text-slate-500">
        {isAdmin
          ? 'Every wallet movement across all customers — approved deposits, paid withdrawals and audited admin adjustments.'
          : 'Your complete wallet history: approved deposits, paid withdrawals and admin adjustments. Running balance shown in real PKR.'}
      </p>

      <div className="mt-6 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] font-black uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3">Date</th>
                {isAdmin && <th className="px-5 py-3">Customer</th>}
                <th className="px-5 py-3">Type</th>
                <th className="px-5 py-3">Detail</th>
                <th className="px-5 py-3 text-right">Amount</th>
                {!isAdmin && <th className="px-5 py-3 text-right">Balance</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {rows.rows.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 5 : 5} className="px-5 py-10 text-center text-slate-400">
                    No transactions yet.
                  </td>
                </tr>
              ) : (
                rows.rows.map((t) => (
                  <tr key={t.id} className="transition-colors hover:bg-slate-50/60">
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-500">
                      {formatDateTime(t.created_at)}
                    </td>
                    {isAdmin && <td className="px-5 py-3 font-bold text-slate-800">@{t.username}</td>}
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-md px-2 py-1 text-[10px] font-bold uppercase ${
                          t.amount > 0
                            ? 'bg-emerald-500/12 text-emerald-500'
                            : 'bg-red-500/12 text-red-500'
                        }`}
                      >
                        {KIND_META[t.kind] ?? t.kind}
                      </span>
                    </td>
                    <td className="max-w-[280px] truncate px-5 py-3 text-xs text-slate-500">
                      {t.note}
                      {isAdmin && t.actor ? ` — by @${t.actor}` : ''}
                    </td>
                    <td
                      className={`whitespace-nowrap px-5 py-3 text-right font-black ${
                        t.amount > 0 ? 'text-emerald-500' : 'text-red-500'
                      }`}
                    >
                      {t.amount > 0 ? '+' : ''}
                      {formatPKR(t.amount)}
                    </td>
                    {!isAdmin && (
                      <td className="whitespace-nowrap px-5 py-3 text-right font-bold text-slate-700">
                        {formatPKR(Number(t.balance_after))}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
