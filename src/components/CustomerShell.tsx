'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import SocialLinks from './SocialLinks';

/**
 * Customer dashboard shell — GamerCave-style left sidebar.
 *
 * QUICK ACCESS lists every signed-in feature that genuinely exists (Add
 * Funds / Withdraw Funds open dedicated routes of the SAME wallet; no
 * Disputes item — no disputes implementation exists in this app).
 * MARKETPLACE links the real commerce surfaces: buy/sell listings (the
 * existing Sell page), the working Diamond Top-Up service and Support
 * (the existing live chat).
 */
const QUICK_ACCESS = [
  { href: '/dashboard', label: 'Dashboard', icon: 'M3 12 12 3l9 9M5 10v10h14V10' },
  { href: '/dashboard/wallet', label: 'My Vault / Wallet', icon: 'M3 7h18a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Zm0 4h18M16 15h2' },
  { href: '/dashboard/wallet/deposit', label: 'Add Funds', icon: 'M12 5v14M5 12h14' },
  { href: '/dashboard/wallet/withdraw', label: 'Withdraw Funds', icon: 'M12 19V5M5 12l7 7 7-7' },
  { href: '/dashboard/gift-cards', label: 'Gift Cards', icon: 'M4 10h16v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V10Zm-1-4h18v4H3V6Zm9 0v14M12 6c-2 0-4-1-4-2.5S10 1 12 3c2-2 4-1 4 .5S14 6 12 6Z' },
  { href: '/dashboard/redeem', label: 'Redeem Gift Card', icon: 'M20 12v9H4v-9M2 7h20v5H2V7Zm10 5v9M12 7c-2 0-4-1-4-2.5S10 2 12 4c2-2 4-1 4 .5S14 7 12 7Z' },
  { href: '/dashboard/wishlist', label: 'Wishlist', icon: 'M12 21s-8-4.6-10-9.5C.7 8 2.6 4.5 6.2 4.5c2.3 0 4.2 1.3 5.8 3.3 1.6-2 3.5-3.3 5.8-3.3 3.6 0 5.5 3.5 4.2 7-2 4.9-10 9.5-10 9.5Z' },
  { href: '/dashboard/orders', label: 'My Orders', icon: 'M6 2 4 6v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6l-2-4H6ZM4 6h16M16 10a4 4 0 0 1-8 0' },
  { href: '/dashboard/transactions', label: 'Transactions', icon: 'M3 7h18M3 12h18M3 17h10M16 15l3 3-3 3' },
  { href: '/chat', label: 'My Chats', badge: true, icon: 'M21 12a8 8 0 1 0-3.5 6.6L21 21l-1.2-3.4A7.97 7.97 0 0 0 21 12Z' },
  { href: '/dashboard/account', label: 'Settings', icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2-1.2L14.5 2h-5l-.4 2.6a7.5 7.5 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.5 7.5 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z' }
];

const MARKETPLACE = [
  { href: '/listings?type=sell', label: 'Buy Free Fire ID', icon: 'M3 3h7v7H3V3Zm11 0h7v7h-7V3ZM3 14h7v7H3v-7Zm11 0h7v7h-7v-7Z' },
  { href: '/sell', label: 'Sell Free Fire ID', icon: 'M12 16V8m0 0 3 3m-3-3-3 3M4 20h16a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1Z' },
  { href: '/dashboard/topup', label: 'Diamond Top-Up', icon: 'M13 2 3 14h7l-1 8 10-12h-7l1-8Z' },
  { href: '/chat', label: 'Support', icon: 'M12 3a9 9 0 0 0-9 9v5a2 2 0 0 0 2 2h2v-7H5v-.2A7 7 0 0 1 19 12v.2h-2v7h2a2 2 0 0 0 2-2v-5a9 9 0 0 0-9-9Z' }
];

export default function CustomerShell({
  username,
  children
}: {
  username: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function loadUnread() {
      try {
        const res = await fetch('/api/auth/me', { cache: 'no-store' });
        const data = await res.json();
        if (!cancelled && data?.ok) setUnread(data.unreadCount ?? 0);
      } catch {
        /* ignore */
      }
    }
    loadUnread();
    const timer = setInterval(loadUnread, 15000);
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

  // Marketplace links are path-based (query params are not part of pathname):
  // "/listings?type=sell" highlights whenever the customer is browsing listings.
  const isActive = (href: string) => {
    const base = href.split('?')[0];
    if (base === '/dashboard' || base === '/chat') return pathname === base;
    return pathname.startsWith(base);
  };

  const NavLink = ({
    item,
    onNavigate
  }: {
    item: { href: string; label: string; icon: string; badge?: boolean };
    onNavigate?: () => void;
  }) => (
    <Link
      href={item.href}
      onClick={onNavigate}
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
      {item.badge && unread > 0 && (
        <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
          {unread > 9 ? '9+' : unread}
        </span>
      )}
    </Link>
  );

  const SectionLabel = ({ children }: { children: React.ReactNode }) => (
    <p className="px-3 pb-1 pt-3 text-[10px] font-black uppercase tracking-widest text-slate-400">
      {children}
    </p>
  );

  return (
    <div className="mx-auto flex max-w-7xl gap-6 px-4 py-8 sm:px-6">
      {/* Sidebar (desktop) */}
      <aside className="hidden w-60 shrink-0 lg:block">
        <div className="sticky top-24 rounded-2xl border border-slate-100 bg-surface p-3 shadow-card">
          <div className="flex items-center gap-2.5 px-3 py-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-sm font-black text-white">
              {username.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-slate-900">{username}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-brand-600">
                Customer
              </div>
            </div>
          </div>

          <nav className="mt-2 flex flex-col">
            <SectionLabel>Quick Access</SectionLabel>
            <div className="flex flex-col gap-0.5">
              {QUICK_ACCESS.map((item) => (
                <NavLink key={item.label} item={item} />
              ))}
            </div>
            <SectionLabel>Marketplace</SectionLabel>
            <div className="flex flex-col gap-0.5">
              {MARKETPLACE.map((item) => (
                <NavLink key={item.label} item={item} />
              ))}
            </div>
          </nav>

          {/* Follow us — official social links */}
          <div className="mt-3 border-t border-slate-100 px-3 pt-3">
            <p className="pb-2 text-[10px] font-black uppercase tracking-widest text-slate-400">
              Follow Us
            </p>
            <SocialLinks size="sm" />
          </div>

          <button
            onClick={logout}
            className="mt-3 flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-500 transition-colors hover:bg-red-500/10 hover:text-red-500"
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
          <h1 className="text-lg font-black text-slate-900">My Dashboard</h1>
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600"
            aria-label="Toggle dashboard menu"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d={menuOpen ? 'M18 6 6 18M6 6l12 12' : 'M4 7h16M4 12h16M4 17h16'} />
            </svg>
          </button>
        </div>

        {menuOpen && (
          <nav className="mb-4 rounded-2xl border border-slate-100 bg-surface p-3 shadow-card lg:hidden animate-fade-in">
            <p className="px-3 pb-1 pt-1 text-[10px] font-black uppercase tracking-widest text-slate-400">Quick Access</p>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {QUICK_ACCESS.map((item) => (
                <NavLink key={item.label} item={item} onNavigate={() => setMenuOpen(false)} />
              ))}
            </div>
            <p className="px-3 pb-1 pt-3 text-[10px] font-black uppercase tracking-widest text-slate-400">Marketplace</p>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {MARKETPLACE.map((item) => (
                <NavLink key={item.label} item={item} onNavigate={() => setMenuOpen(false)} />
              ))}
            </div>
            <div className="mt-3 border-t border-slate-100 px-3 pt-3">
              <p className="pb-2 text-[10px] font-black uppercase tracking-widest text-slate-400">Follow Us</p>
              <SocialLinks size="sm" />
            </div>
            <button
              onClick={logout}
              className="mt-3 w-full rounded-xl px-3 py-2.5 text-sm font-semibold text-red-500 hover:bg-red-500/10"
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
