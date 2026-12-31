'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const NAV = [
  { href: '/dashboard', label: 'Overview', icon: 'M3 12 12 3l9 9M5 10v10h14V10' },
  { href: '/dashboard/listings', label: 'Listings', icon: 'M4 6h16M4 12h16M4 18h10' },
  { href: '/dashboard/chat', label: 'Chat Inbox', icon: 'M21 12a8 8 0 1 0-3.5 6.6L21 21l-1.2-3.4A7.97 7.97 0 0 0 21 12Z' },
  { href: '/dashboard/users', label: 'Users', icon: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm14 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' },
  { href: '/dashboard/payments', label: 'Payments', icon: 'M2 7h20v12H2zM2 11h20M6 15h4' },
  { href: '/dashboard/wallet/admin', label: 'Wallet & Deposits', icon: 'M3 7h18a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Zm0 4h18M16 15h2' },
  { href: '/dashboard/gift-cards', label: 'Gift Cards', icon: 'M4 10h16v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V10Zm-1-4h18v4H3V6Zm9 0v14M12 6c-2 0-4-1-4-2.5S10 1 12 3c2-2 4-1 4 .5S14 6 12 6Z' },
  { href: '/dashboard/topup', label: 'Diamond Top-Ups', icon: 'M13 2 3 14h7l-1 8 10-12h-7l1-8Z' },
  { href: '/dashboard/reports', label: 'Reports', icon: 'M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z' },
  { href: '/dashboard/settings', label: 'Settings', icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2-1.2L14.5 2h-5l-.4 2.6a7.5 7.5 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.5 7.5 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z' }
];

export default function AdminShell({
  adminUsername,
  children
}: {
  adminUsername: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function loadInbox() {
      try {
        const res = await fetch('/api/chat/threads', { cache: 'no-store' });
        const data = await res.json();
        if (!cancelled && data.ok) {
          const total = (data.threads as { unreadCount: number }[]).reduce(
            (sum, t) => sum + t.unreadCount,
            0
          );
          setUnread(total);
        }
      } catch {
        /* ignore */
      }
    }
    loadInbox();
    const timer = setInterval(loadInbox, 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [pathname]);

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/');
    router.refresh();
  }

  const isActive = (href: string) =>
    href === '/dashboard' ? pathname === href : pathname.startsWith(href);

  return (
    <div className="mx-auto flex max-w-7xl gap-6 px-4 py-8 sm:px-6">
      {/* Sidebar (desktop) */}
      <aside className="hidden w-56 shrink-0 lg:block">
        <div className="sticky top-24 rounded-2xl border border-slate-100 bg-surface p-3 shadow-card">
          <div className="flex items-center gap-2.5 px-3 py-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-sm font-black text-white">
              {adminUsername.charAt(0).toUpperCase()}
            </span>
            <div>
              <div className="text-sm font-bold text-slate-900">{adminUsername}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-brand-600">
                Administrator
              </div>
            </div>
          </div>

          <nav className="mt-2 flex flex-col gap-0.5">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                  isActive(item.href)
                    ? 'bg-brand-600 text-white shadow-md'
                    : 'text-slate-600 hover:bg-brand-50 hover:text-brand-700'
                }`}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d={item.icon} />
                </svg>
                <span className="flex-1">{item.label}</span>
                {item.href === '/dashboard/chat' && unread > 0 && (
                  <span className="rounded-full bg-red-500/120 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {unread > 9 ? '9+' : unread}
                  </span>
                )}
              </Link>
            ))}
          </nav>

          <button
            onClick={logout}
            className="mt-3 flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-500 transition-colors hover:bg-red-500/12 hover:text-red-400"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
            Logout
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="min-w-0 flex-1">
        {/* Mobile top bar */}
        <div className="mb-4 flex items-center justify-between lg:hidden">
          <h1 className="text-lg font-black text-slate-900">Admin Dashboard</h1>
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600"
            aria-label="Toggle admin menu"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d={menuOpen ? 'M18 6 6 18M6 6l12 12' : 'M4 7h16M4 12h16M4 17h16'} />
            </svg>
          </button>
        </div>

        {menuOpen && (
          <nav className="mb-4 grid grid-cols-2 gap-2 rounded-2xl border border-slate-100 bg-surface p-3 shadow-card lg:hidden animate-fade-in">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold ${
                  isActive(item.href) ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-brand-50'
                }`}
              >
                {item.label}
                {item.href === '/dashboard/chat' && unread > 0 && (
                  <span className="rounded-full bg-red-500/120 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {unread}
                  </span>
                )}
              </Link>
            ))}
            <button
              onClick={logout}
              className="col-span-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-red-400 hover:bg-red-500/12"
            >
              Logout
            </button>
          </nav>
        )}

        {children}
      </div>
    </div>
  );
}
