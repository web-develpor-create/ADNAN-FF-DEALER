import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Server-side admin authorization for this admin-only dashboard section.
 * Customers are redirected to their own dashboard before any admin UI
 * renders; the underlying /api/admin/* routes enforce the same rule.
 */
export default async function AdminOnlyLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user || user.role !== 'admin') redirect('/dashboard');
  return <>{children}</>;
}
