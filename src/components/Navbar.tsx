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
    <header className="sticky top-0 z-40 bg-canvas/75 backdrop-blur-md">
      <nav className="mx-auto max-w-7xl px-3 pt-3 sm:px-5">
        <div className="pill-nav flex h-14 items-center justify-between gap-3 rounded-2xl px-3 sm:px-4">
          {/* Logo */}
          <Logo
            href="/"
            tagline={SITE_TAGLINE}
            taglineClassName="hidden lg:block"
            wordmarkClassName="text-sm sm:text-[15px]"
          />

          {/* Desktop links */}
          <div className="hidden items-center gap-1 md:flex">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`relative rounded-full px-3.5 py-1.5 text-sm font-semibold transition-all ${
                  isActive(link.href)
                    ? 'nav-active'
                    : 'text-n-500 hover:bg-n-100 hover:text-n-800'
                }`}
              >
                {link.label}
                {link.href === chatHref && chatBadgeCount > 0 && (
                  <span
                    className={`absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white shadow-lg ${
                      chatBadgeAmber ? 'bg-amber-500' : 'bg-red-500/120'
                    }`}
                    title={chatBadgeAmber ? 'Payment screenshots awaiting review' : 'Unread messages'}
                  >
                    {chatBadgeCount > 9 ? '9+' : chatBadgeCount}
                  </span>
                )}
              </Link>
            ))}
            {/* Every signed-in user gets an explicit path to their dashboard
                (role-aware: admins land on the admin panel, customers on the
                GamerCave customer sidebar with wallet/gift cards/wishlist). */}
            {me && (
              <Link
                href="/dashboard"
                className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition-all ${
                  pathname.startsWith('/dashboard') && !pathname.startsWith('/dashboard/chat')
                    ? 'nav-active'
                    : 'text-n-500 hover:bg-n-100 hover:text-n-800'
                }`}
              >
                {isAdmin ? 'Admin' : 'Dashboard'}
              </Link>
            )}
          </div>

          {/* Desktop auth area */}
          <div className="hidden items-center gap-2.5 md:flex">
            <ThemeSwitcher compact />
            {me ? (
              <>
                <Link
                  href="/dashboard"
                  title="Open your dashboard"
                  className="max-w-[140px] truncate rounded-full border border-line bg-n-100 px-3 py-1.5 text-sm font-bold text-n-800 transition-colors hover:border-brand-500/50 hover:text-brand-700"
                >
                  {me.username}
                </Link>
                <button
                  onClick={handleLogout}
                  className="rounded-full border border-line px-3.5 py-1.5 text-sm font-semibold text-n-500 transition-colors hover:border-red-500/40 hover:bg-red-500/12 hover:text-red-400"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-full px-3.5 py-1.5 text-sm font-semibold text-n-500 transition-colors hover:text-n-800"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  className="glow-accent rounded-full bg-gradient-to-r from-brand-600 to-brand-800 px-4 py-1.5 text-sm font-bold text-white transition-all hover:-translate-y-0.5"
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
              className="flex h-10 w-10 items-center justify-center rounded-xl text-n-700 hover:bg-n-100"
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
        </div>
      </nav>

      {/* Mobile menu */}
      {menuOpen && (
        <div className="mx-3 mt-2 rounded-2xl border border-line bg-canvas/95 px-4 py-3 backdrop-blur-xl md:hidden animate-fade-in sm:mx-5">
          <div className="flex flex-col gap-1">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold ${
                  isActive(link.href) ? 'nav-active' : 'text-n-500'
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
            {me && (
              <Link
                href="/dashboard"
                className={`rounded-xl px-3.5 py-2.5 text-sm font-semibold ${
                  isActive('/dashboard') ? 'nav-active' : 'text-n-500'
                }`}
              >
                {isAdmin ? 'Admin Dashboard' : 'My Dashboard'}
              </Link>
            )}
            <div className="mt-2 border-t border-line pt-2">
              {me ? (
                <>
                  <div className="px-3.5 pb-1.5 text-xs font-medium text-n-400">
                    Signed in as {me.username}
                  </div>
                  <button
                    onClick={handleLogout}
                    className="w-full rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold text-red-400 hover:bg-red-500/12"
                  >
                    Logout
                  </button>
                </>
              ) : (
                <div className="flex gap-2">
                  <Link
                    href="/login"
                    className="flex-1 rounded-xl border border-line px-4 py-2.5 text-center text-sm font-semibold text-n-700"
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/register"
                    className="flex-1 rounded-xl bg-gradient-to-r from-brand-600 to-brand-800 px-4 py-2.5 text-center text-sm font-bold text-white"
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
