'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, useCallback } from 'react';
import { Logo, SITE_TAGLINE } from './Logo';
import ThemeSwitcher from './ThemeSwitcher';

interface Me {
  id: number;
  username: string;
  email: string;
  role: 'user' | 'admin';
}

const NAV_LINKS = [
  { href: '/listings', label: 'Browse IDs' },
  { href: '/sell', label: 'Sell Your ID' },
  { href: '/chat', label: 'Live Chat' }
];

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [unread, setUnread] = useState(0);
  const [unreadPayments, setUnreadPayments] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  const loadMe = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      const data = await res.json();
      if (data.ok) {
        setMe(data.user);
        setUnread(data.unreadCount ?? 0);
        setUnreadPayments(data.unreadPayments ?? 0);
      }
    } catch {
      /* network hiccup — keep previous state */
    }
  }, []);

  useEffect(() => {
    loadMe();
    const timer = setInterval(loadMe, 30000);
    return () => clearInterval(timer);
  }, [loadMe, pathname]);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    setMe(null);
    router.push('/');
    router.refresh();
  }

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');

  // Admins are routed to the customer inbox, not the customer chat thread UI —
  // /chat renders the admin's own (always empty) thread, which hid the inbox.
  const isAdmin = me?.role === 'admin';
  const chatHref = isAdmin ? '/dashboard/chat' : '/chat';
  const chatLabel = isAdmin ? 'Inbox' : 'Live Chat';
  const links = NAV_LINKS.map((l) =>
    l.href === '/chat' ? { ...l, href: chatHref, label: chatLabel } : l
  );
  // Amber payment badge takes priority while screenshots await review;
  // red badge covers the remaining unread (or all unread for customers).
  const chatBadgeCount = isAdmin && unreadPayments > 0 ? unreadPayments : unread;
  const chatBadgeAmber = isAdmin && unreadPayments > 0;

  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-canvas/80 backdrop-blur-xl">
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        {/* Logo */}
        <Logo
          href="/"
          tagline={SITE_TAGLINE}
          taglineClassName="hidden sm:block"
          wordmarkClassName="text-sm sm:text-[15px]"
        />

        {/* Desktop links */}
        <div className="hidden items-center gap-1 md:flex">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`relative rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
                isActive(link.href)
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-brand-700'
              }`}
            >
              {link.label}
              {link.href === chatHref && chatBadgeCount > 0 && (
                <span
                  className={`absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${
                    chatBadgeAmber ? 'bg-amber-500' : 'bg-red-500/120'
                  }`}
                  title={chatBadgeAmber ? 'Payment screenshots awaiting review' : 'Unread messages'}
                >
                  {chatBadgeCount > 9 ? '9+' : chatBadgeCount}
                </span>
              )}
            </Link>
          ))}
          {me?.role === 'admin' && (
            <Link
              href="/dashboard"
              className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
                pathname.startsWith('/dashboard') && !pathname.startsWith('/dashboard/chat')
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-brand-700'
              }`}
            >
              Admin
            </Link>
          )}
        </div>

        {/* Desktop auth area */}
        <div className="hidden items-center gap-2.5 md:flex">
          <ThemeSwitcher compact />
          {me ? (
            <>
              <span className="max-w-[140px] truncate text-sm font-semibold text-slate-700">
                {me.username}
              </span>
              <button
                onClick={handleLogout}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-600 transition-colors hover:border-red-500/30 hover:bg-red-500/12 hover:text-red-400"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-lg px-3.5 py-2 text-sm font-semibold text-slate-600 transition-colors hover:text-brand-700"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-md transition-all hover:bg-brand-700 hover:shadow-lg"
              >
                Create account
              </Link>
            </>
          )}
        </div>

        {/* Mobile hamburger + theme */}
        <div className="flex items-center gap-2 md:hidden">
          <ThemeSwitcher compact />
          <button
            className="flex h-10 w-10 items-center justify-center rounded-lg text-n-700 hover:bg-n-100"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Toggle menu"
          >
          {menuOpen ? (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          ) : (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          )}
          </button>
        </div>
      </nav>

      {/* Mobile menu */}
      {menuOpen && (
        <div className="border-t border-line/70 bg-canvas/95 px-4 py-3 backdrop-blur-xl md:hidden animate-fade-in">
          <div className="flex flex-col gap-1">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`flex items-center justify-between rounded-lg px-3.5 py-2.5 text-sm font-semibold ${
                  isActive(link.href) ? 'bg-brand-50 text-brand-700' : 'text-slate-600'
                }`}
              >
                {link.label}
                {link.href === chatHref && chatBadgeCount > 0 && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold text-white ${
                      chatBadgeAmber ? 'bg-amber-500' : 'bg-red-500/120'
                    }`}
                  >
                    {chatBadgeCount}
                  </span>
                )}
              </Link>
            ))}
            {me?.role === 'admin' && (
              <Link
                href="/dashboard"
                className={`rounded-lg px-3.5 py-2.5 text-sm font-semibold ${
                  isActive('/dashboard') ? 'bg-brand-50 text-brand-700' : 'text-slate-600'
                }`}
              >
                Admin Dashboard
              </Link>
            )}
            <div className="mt-2 border-t border-slate-100 pt-2">
              {me ? (
                <>
                  <div className="px-3.5 pb-1.5 text-xs font-medium text-slate-400">
                    Signed in as {me.username}
                  </div>
                  <button
                    onClick={handleLogout}
                    className="w-full rounded-lg px-3.5 py-2.5 text-left text-sm font-semibold text-red-400 hover:bg-red-500/12"
                  >
                    Logout
                  </button>
                </>
              ) : (
                <div className="flex gap-2">
                  <Link
                    href="/login"
                    className="flex-1 rounded-lg border border-slate-200 px-4 py-2.5 text-center text-sm font-semibold text-slate-700"
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/register"
                    className="flex-1 rounded-lg bg-brand-600 px-4 py-2.5 text-center text-sm font-semibold text-white"
                  >
                    Create account
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
