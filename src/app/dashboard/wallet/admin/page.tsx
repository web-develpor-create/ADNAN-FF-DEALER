import AdminWalletPanel from '@/components/AdminWalletPanel';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Wallet — Admin' };

/**
 * ADMIN wallet management: verify/reject customer top-up requests and
 * make audited manual adjustments. Reached only by admins — the section
 * layout redirects everyone else, and the underlying APIs re-check.
 */
export default function AdminWalletPage() {
  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Wallet operations</h1>
      <p className="mt-1 text-sm text-slate-500">
        Verify customer top-up requests and manage balances. Every action is recorded in the
        append-only ledger — nothing is credited automatically or without verification.
      </p>
      <div className="mt-6">
        <AdminWalletPanel />
      </div>
    </div>
  );
}
