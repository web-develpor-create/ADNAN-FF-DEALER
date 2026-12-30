import Link from 'next/link';
import { redirect } from 'next/navigation';
import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { formatPKR } from '@/lib/format';
import AdminGiftCardsPanel from '@/components/AdminGiftCardsPanel';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Gift Cards' };

/**
 * Role-aware Gift Cards page:
 *  - admins manage genuine inventory (cards + codes + redemptions)
 *  - customers browse the catalog showing only REAL remaining stock
 *    (derived from unredeemed codes). Empty inventory = empty catalog.
 */
export default async function GiftCardsPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/dashboard/gift-cards');
  if (user.role === 'admin') return <AdminInventory />;

  const cards = await query<{
    id: number;
    name: string;
    description: string;
    price: number;
    available: number;
  }>(
    `SELECT g.id, g.name, g.description, g.price,
            COUNT(c.id) FILTER (WHERE c.status = 'available')::int AS available
     FROM gift_cards g
     LEFT JOIN gift_card_codes c ON c.card_id = g.id
     WHERE g.active = TRUE
     GROUP BY g.id
     HAVING COUNT(c.id) FILTER (WHERE c.status = 'available') > 0
     ORDER BY g.created_at DESC LIMIT 100`
  );

  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Gift Cards</h1>
      <p className="mt-1 text-sm text-slate-500">
        Currently available gift cards with their real remaining stock. Codes are delivered by the
        admin — redeem them on the Redeem page.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Link
          href="/dashboard/redeem"
          className="glow-accent inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-brand-700"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 12v9H4v-9M2 7h20v5H2V7Zm10 5v9" />
          </svg>
          Redeem a code
        </Link>
        <Link
          href="/chat"
          className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-slate-700 transition-colors hover:border-brand-300 hover:text-brand-700"
        >
          Ask the admin in chat
        </Link>
      </div>

      {cards.rows.length === 0 ? (
        <div className="mt-6 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          <div className="px-5 py-12 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-500/12 text-brand-600">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 10h16v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V10Zm-1-4h18v4H3V6Zm9 0v14" />
              </svg>
            </span>
            <p className="mt-4 text-sm font-bold text-slate-700">No gift cards available right now</p>
            <p className="mt-1 text-xs text-slate-400">
              When the admin loads real stock, available cards appear here automatically.
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.rows.map((c) => (
            <div
              key={c.id}
              className="card-lift flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card"
            >
              <div className="flex items-start justify-between gap-3 bg-gradient-to-br from-brand-600 to-brand-800 p-5 text-white">
                <div className="min-w-0">
                  <p className="truncate text-base font-extrabold">{c.name}</p>
                  {c.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-white/75">{c.description}</p>
                  )}
                </div>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 10h16v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V10Zm-1-4h18v4H3V6Zm9 0v14" />
                  </svg>
                </span>
              </div>
              <div className="flex items-center justify-between p-4">
                <div>
                  <p className="text-lg font-black text-slate-900">{formatPKR(c.price)}</p>
                  <p className="text-[11px] text-slate-400">
                    {c.available} code{c.available === 1 ? '' : 's'} in stock
                  </p>
                </div>
                <span className="rounded-full bg-emerald-500/12 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-emerald-500">
                  available
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

async function AdminInventory() {
  const [cards, codes] = await Promise.all([
    query<{
      id: number;
      name: string;
      description: string;
      price: number;
      active: boolean;
      created_at: Date;
      available: number;
      redeemed: number;
      disabled: number;
    }>(
      `SELECT g.id, g.name, g.description, g.price, g.active, g.created_at,
              COUNT(c.id) FILTER (WHERE c.status = 'available')::int AS available,
              COUNT(c.id) FILTER (WHERE c.status = 'redeemed')::int AS redeemed,
              COUNT(c.id) FILTER (WHERE c.status = 'disabled')::int AS disabled
       FROM gift_cards g
       LEFT JOIN gift_card_codes c ON c.card_id = g.id
       GROUP BY g.id ORDER BY g.created_at DESC LIMIT 100`
    ),
    query<{
      id: number;
      card_id: number;
      code: string;
      status: string;
      redeemed_by: string | null;
      redeemed_at: Date | null;
      created_at: Date;
    }>(
      `SELECT c.id, c.card_id, c.code, c.status, u.username AS redeemed_by, c.redeemed_at, c.created_at
       FROM gift_card_codes c
       LEFT JOIN users u ON u.id = c.redeemed_by
       ORDER BY c.created_at DESC, c.id DESC LIMIT 300`
    )
  ]);

  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
        Gift card inventory
      </h1>
      <p className="mt-1 text-sm text-slate-500">
        Create cards and load genuine codes. The customer catalog shows only active cards with
        real remaining stock — never fake numbers.
      </p>
      <div className="mt-6">
        <AdminGiftCardsPanel
          cards={cards.rows.map((c) => ({
            ...c,
            created_at: c.created_at.toISOString()
          }))}
          codes={codes.rows.map((c) => ({
            id: c.id,
            cardId: c.card_id,
            code: c.code,
            status: c.status,
            redeemedBy: c.redeemed_by,
            redeemedAt: c.redeemed_at ? c.redeemed_at.toISOString() : null,
            createdAt: c.created_at.toISOString()
          }))}
        />
      </div>
    </div>
  );
}
