import Link from 'next/link';
import { Logo } from './Logo';
import SocialLinks from './SocialLinks';
import { SOCIAL_LINKS } from '@/lib/social';

export default function Footer({
  siteName,
  contactEmail,
  jazzcashNumber,
  easypaisaNumber,
  accountHolderName
}: {
  siteName: string;
  contactEmail: string;
  jazzcashNumber?: string;
  easypaisaNumber?: string;
  accountHolderName?: string;
}) {
  return (
    <footer className="relative border-t border-line/70 bg-canvas-2/70">
      {/* Neon top accent line */}
      <div
        className="absolute inset-x-0 top-0 h-px"
        style={{
          background:
            'linear-gradient(90deg, transparent, rgb(var(--accent) / 0.7), rgb(var(--glow-2) / 0.7), transparent)'
        }}
        aria-hidden="true"
      />
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-4">
          {/* Brand */}
          <div>
            <Logo siteName={siteName} wordmarkClassName="text-base" />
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

          {/* Follow us — official social media */}
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-900">
              Follow Us
            </h3>
            <p className="mt-4 text-sm leading-relaxed text-slate-500">
              Join our community for the latest Free Fire IDs, deals and updates.
            </p>
            <SocialLinks className="mt-4" />
            <ul className="mt-3 space-y-1 text-[11px] text-slate-400">
              {SOCIAL_LINKS.map((s) => (
                <li key={s.name} className="flex items-center gap-1.5">
                  <svg width="3" height="3" viewBox="0 0 4 4" fill="currentColor" aria-hidden="true">
                    <circle cx="2" cy="2" r="2" />
                  </svg>
                  <a
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition-colors hover:text-brand-600"
                  >
                    {s.name}
                  </a>
                </li>
              ))}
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
              {(jazzcashNumber || easypaisaNumber) && (
                <li className="rounded-xl border border-emerald-500/30 bg-emerald-500/8 p-3 text-xs leading-relaxed">
                  <strong className="font-bold text-emerald-500">Payments:</strong>{' '}
                  {jazzcashNumber && (
                    <span className="whitespace-nowrap">
                      JazzCash <span className="font-mono font-bold text-slate-700">{jazzcashNumber}</span>
                    </span>
                  )}
                  {jazzcashNumber && easypaisaNumber && ' · '}
                  {easypaisaNumber && (
                    <span className="whitespace-nowrap">
                      EasyPaisa <span className="font-mono font-bold text-slate-700">{easypaisaNumber}</span>
                    </span>
                  )}
                  {accountHolderName && (
                    <span className="block mt-1 text-slate-500">
                      Account holder: <span className="font-bold text-slate-700">{accountHolderName}</span>
                    </span>
                  )}
                  <span className="block mt-1 text-slate-400">
                    Always confirm payment details in private chat before sending money.
                  </span>
                </li>
              )}
              <li className="badge-warn rounded-xl p-3 text-xs leading-relaxed">
                <strong className="font-bold">Safety first:</strong> We never ask
                for your Gmail or Free Fire password in listing forms. Account
                transfer details are only discussed privately with our admin
                after a deal is confirmed.
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-line/70 pt-6 text-xs text-n-400 sm:flex-row">
          <span>
            © {new Date().getFullYear()} {siteName}. All rights reserved.
          </span>
          <span>Built for the Free Fire community in Pakistan</span>
        </div>
      </div>
    </footer>
  );
}
