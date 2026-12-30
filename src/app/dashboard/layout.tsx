import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import AdminShell from '@/components/AdminShell';
import CustomerShell from '@/components/CustomerShell';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: { default: 'Dashboard', template: '%s | ADNAN FF DEALER' },
  robots: { index: false, follow: false }
};

/**
 * Role-aware dashboard shell:
 *  - admins get the admin sidebar (AdminShell, unchanged)
 *  - customers get the GamerCave-style customer sidebar (CustomerShell)
 * Signed-out visitors are redirected to login. Per-page authorization is
 * additionally enforced inside each admin-only page.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();

  if (!user) {
    redirect('/login?next=/dashboard');
  }

  if (user.role === 'admin') {
    return <AdminShell adminUsername={user.username}>{children}</AdminShell>;
  }

  return <CustomerShell username={user.username}>{children}</CustomerShell>;
}
