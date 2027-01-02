import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import WalletDashboard from '@/components/WalletDashboard';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Withdraw Funds' };

/**
 * Withdraw Funds — dedicated wallet route opening the withdrawal tab
 * (JazzCash/EasyPaisa payout request; the amount is HELD until the admin
 * pays it out or rejects it). Part of the SAME wallet — no second wallet,
 * no duplicate ledger.
 */
export default async function WithdrawFundsPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/dashboard/wallet/withdraw');
  if (user.role === 'admin') redirect('/dashboard/wallet/admin');
  return (
    <WalletDashboard
      initialTab="withdraw"
      heading="Withdraw Funds"
      intro="Request a payout to your own JazzCash/EasyPaisa account. The amount is held from your available balance until the admin pays it out and marks it PAID — a rejection releases the hold automatically."
    />
  );
}
