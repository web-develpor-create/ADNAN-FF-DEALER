import { getSessionUser } from '@/lib/auth';
import SellForm from '@/components/SellForm';
import { InlineSuccess } from '@/components/ui';

export const metadata = {
  title: 'Submit a Free Fire ID',
  description:
    'Submit your Free Fire ID for sale with real screenshots. Valid listings are published automatically.'
};

export default async function SellPage({
  searchParams
}: {
  searchParams: Promise<{ submitted?: string }>;
}) {
  const user = await getSessionUser();
  const { submitted } = await searchParams;

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <div className="rounded-2xl border border-slate-100 bg-surface p-8 text-center shadow-card animate-fade-in-up">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <rect x="3" y="11" width="18" height="10" rx="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </span>
          <h1 className="mt-4 text-2xl font-hero font-black italic tracking-tight text-slate-900">
            Sign in to submit a listing
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
            An account keeps you connected to your listings, lets buyers reach you
            safely, and protects the marketplace from spam.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <a
              href="/login?next=/sell"
              className="rounded-xl bg-brand-600 px-6 py-3 text-sm font-bold text-white shadow-lg transition-all hover:bg-brand-700"
            >
              Sign in
            </a>
            <a
              href="/register?next=/sell"
              className="rounded-xl border border-slate-200 px-6 py-3 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
            >
              Create account
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-hero font-black italic tracking-tight text-slate-900">Submit a Free Fire ID</h1>
      <p className="mt-1.5 text-sm text-slate-500">
        Fill in the details and upload real screenshots. Valid listings are{' '}
        <strong className="font-bold text-slate-700">published automatically</strong> — no waiting.
      </p>

      {submitted && (
        <div className="mt-4">
          <InlineSuccess message="Your listing was published successfully!" />
        </div>
      )}

      <div className="mt-6 rounded-2xl border border-amber-500/30 bg-amber-500/12 p-4 text-xs leading-relaxed text-amber-400">
        <strong className="font-bold">Important security notice:</strong> Never enter
        your Gmail password, Free Fire password, or OTP codes in this form. This
        website never stores account passwords. Account transfer details are only
        shared privately with admin after a deal is confirmed.
      </div>

      <SellForm />
    </div>
  );
}
