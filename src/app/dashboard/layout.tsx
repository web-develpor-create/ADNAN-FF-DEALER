import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import AdminShell from '@/components/AdminShell';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: { default: 'Admin Dashboard', template: '%s | Admin — ADNAN FF DEALER' },
  robots: { index: false, follow: false }
};

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();

  // Server-side admin authorization
  if (!user) {
    redirect('/login?next=/dashboard');
  }
  if (user.role !== 'admin') {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center sm:px-6">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-red-500/12 text-red-500">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
          </svg>
        </span>
        <h1 className="mt-4 text-2xl font-hero font-black italic tracking-tight text-slate-900">
          Admin access required
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          This area is restricted to authorized administrators. Your account does not
          have admin permissions.
        </p>
        <a
          href="/"
          className="mt-6 inline-block rounded-xl bg-brand-600 px-6 py-3 text-sm font-bold text-white shadow-lg transition-colors hover:bg-brand-700"
        >
          Back to marketplace
        </a>
      </div>
    );
  }

  return <AdminShell adminUsername={user.username}>{children}</AdminShell>;
}
