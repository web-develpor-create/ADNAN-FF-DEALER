import Link from 'next/link';

export default function Footer({
  siteName,
  contactEmail
}: {
  siteName: string;
  contactEmail: string;
}) {
  return (
    <footer className="border-t border-slate-100 bg-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-3">
          {/* Brand */}
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-sm font-black text-white">
                AF
              </span>
              <span className="text-base font-extrabold tracking-tight text-slate-900">
                {siteName}
              </span>
            </div>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-slate-500">
              Pakistan&apos;s trusted marketplace for buying and selling Free Fire
              IDs. Real screenshots, transparent prices, and safe deals through
              direct chat with our admin.
            </p>
          </div>

          {/* Quick links */}
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-900">
              Marketplace
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link href="/listings" className="text-slate-500 transition-colors hover:text-brand-700">
                  Browse Free Fire IDs
                </Link>
              </li>
              <li>
                <Link href="/sell" className="text-slate-500 transition-colors hover:text-brand-700">
                  Sell your ID
                </Link>
              </li>
              <li>
                <Link href="/chat" className="text-slate-500 transition-colors hover:text-brand-700">
                  Live chat with admin
                </Link>
              </li>
              <li>
                <Link href="/register" className="text-slate-500 transition-colors hover:text-brand-700">
                  Create an account
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact + safety */}
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-900">
              Contact & Safety
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-500">
              <li>
                Email:{' '}
                <a href={`mailto:${contactEmail}`} className="font-medium text-brand-700 hover:underline">
                  {contactEmail}
                </a>
              </li>
              <li className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-800">
                <strong className="font-bold">Safety first:</strong> We never ask
                for your Gmail or Free Fire password in listing forms. Account
                transfer details are only discussed privately with our admin
                after a deal is confirmed.
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-slate-200 pt-6 text-xs text-slate-400 sm:flex-row">
          <span>
            © {new Date().getFullYear()} {siteName}. All rights reserved.
          </span>
          <span>Built for the Free Fire community in Pakistan</span>
        </div>
      </div>
    </footer>
  );
}
