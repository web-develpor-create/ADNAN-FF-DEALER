import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import ChangePasswordForm from '@/components/ChangePasswordForm';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Settings' };

/**
 * Customer account settings — real account information and a secure
 * change-password flow. Admins are redirected to the admin website
 * settings page.
 */
export default async function AccountPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/dashboard/account');
  if (user.role === 'admin') redirect('/dashboard/settings');

  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Settings</h1>
      <p className="mt-1 text-sm text-slate-500">Your account details and security.</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {/* Account info */}
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Account information
          </h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
              <dt className="text-xs font-bold uppercase tracking-wider text-slate-400">Username</dt>
              <dd className="font-bold text-slate-800">@{user.username}</dd>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
              <dt className="text-xs font-bold uppercase tracking-wider text-slate-400">Email</dt>
              <dd className="truncate pl-3 font-semibold text-slate-800">{user.email}</dd>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
              <dt className="text-xs font-bold uppercase tracking-wider text-slate-400">Member since</dt>
              <dd className="font-semibold text-slate-800">{formatDate(user.createdAt)}</dd>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
              <dt className="text-xs font-bold uppercase tracking-wider text-slate-400">Account type</dt>
              <dd className="font-semibold text-slate-800">Customer</dd>
            </div>
          </dl>
          <p className="mt-4 text-xs leading-relaxed text-slate-400">
            Need your contact number or other details changed? Message the admin in{' '}
            <a href="/chat" className="font-semibold text-brand-600 hover:underline">
              private chat
            </a>{' '}
            — changes are made after verification.
          </p>
        </div>

        {/* Security */}
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Change password
          </h2>
          <div className="mt-4">
            <ChangePasswordForm />
          </div>
        </div>
      </div>
    </div>
  );
}
