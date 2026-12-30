import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import WalletDashboard from '@/components/WalletDashboard';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'My Vault / Wallet' };

export default async function WalletPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/dashboard/wallet');
  if (user.role === 'admin') redirect('/dashboard/wallet/admin');
  return <WalletDashboard initialTab="deposit" />;
}
