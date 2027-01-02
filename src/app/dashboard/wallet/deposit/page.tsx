import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import WalletDashboard from '@/components/WalletDashboard';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Add Funds' };

/**
 * Add Funds — dedicated wallet route opening the deposit tab (manual
 * JazzCash/EasyPaisa payment with evidence upload + AI pre-check and admin
 * verification). Part of the SAME wallet — no second wallet, no duplicate
 * ledger.
 */
export default async function AddFundsPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/dashboard/wallet/deposit');
  if (user.role === 'admin') redirect('/dashboard/wallet/admin');
  return (
    <WalletDashboard
      initialTab="deposit"
      heading="Add Funds"
      intro="Send money manually to the admin-configured JazzCash/EasyPaisa account, submit the transaction reference and your ORIGINAL payment screenshot. The wallet is credited only after the admin verifies the payment — never automatically."
    />
  );
}
