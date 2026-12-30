import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** Server-side admin authorization for the admin wallet operations page. */
export default async function AdminOnlyLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user || user.role !== 'admin') redirect('/dashboard');
  return <>{children}</>;
}
