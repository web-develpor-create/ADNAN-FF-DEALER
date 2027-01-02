import AdminPaymentsPanel from '@/components/AdminPaymentsPanel';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Wallet & Payments — Admin' };

/**
 * ADMIN payment management: deposit requests with original evidence and AI
 * verification reports, withdrawal lifecycle (hold -> paid), fraud flags and
 * the audited ledger. Every credit requires explicit confirmation that the
 * payment was actually received — nothing is credited automatically.
 */
export default function AdminWalletPage() {
  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Wallet & Payments</h1>
      <p className="mt-1 text-sm text-slate-500">
        Verify deposits against the receiving account, manage withdrawal payouts, review fraud flags
        and audit every action. Nothing is credited without your explicit confirmation.
      </p>
      <div className="mt-6">
        <AdminPaymentsPanel />
      </div>
    </div>
  );
}
