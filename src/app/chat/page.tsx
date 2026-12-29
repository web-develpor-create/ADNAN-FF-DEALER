import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { getSettings, hasPaymentDetails } from '@/lib/settings';
import CustomerChat from '@/components/CustomerChat';

export const metadata = {
  title: 'Live Chat',
  description: 'Chat privately with the ADNAN FF DEALER admin about listings and deals.'
};

export default async function ChatPage() {
  const user = await getSessionUser();

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <div className="rounded-2xl border border-slate-100 bg-surface p-8 text-center shadow-card animate-fade-in-up">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M21 12a8 8 0 1 0-3.5 6.6L21 21l-1.2-3.4A7.97 7.97 0 0 0 21 12Z" />
            </svg>
          </span>
          <h1 className="mt-4 text-2xl font-hero font-black italic tracking-tight text-slate-900">
            Sign in to use live chat
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
            Private conversations are tied to your account so the admin knows exactly
            who they are talking to and your messages stay secure.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <a
              href="/login?next=/chat"
              className="rounded-xl bg-brand-600 px-6 py-3 text-sm font-bold text-white shadow-lg transition-all hover:bg-brand-700"
            >
              Sign in
            </a>
            <a
              href="/register?next=/chat"
              className="rounded-xl border border-slate-200 px-6 py-3 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
            >
              Create account
            </a>
          </div>
        </div>
      </div>
    );
  }

  // Admins have their own customer inbox — the customer thread UI would
  // silently show the admin's own (always empty) thread and hide the inbox.
  if (user.role === 'admin') {
    redirect('/dashboard/chat');
  }

  // Payment details come from admin-managed site settings (database-backed).
  let paymentInfo = null;
  try {
    const settings = await getSettings();
    if (hasPaymentDetails(settings)) {
      paymentInfo = {
        jazzcash: settings.jazzcash_number,
        easypaisa: settings.easypaisa_number,
        holder: settings.account_holder_name
      };
    }
  } catch {
    // settings unavailable — the chat still works without the strip
  }

  return <CustomerChat username={user.username} paymentInfo={paymentInfo} />;
}
