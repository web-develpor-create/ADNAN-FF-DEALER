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
    reward_value: number;
    has_image: boolean;
    available: number;
  }>(
    `SELECT g.id, g.name, g.description, g.price, g.reward_value,
            EXISTS (SELECT 1 FROM gift_card_images gi WHERE gi.card_id = g.id) AS has_image,
            COUNT(c.id) FILTER (
              WHERE c.status = 'available'
                AND (c.expires_at IS NULL OR c.expires_at > NOW())
            )::int AS available
     FROM gift_cards g
     LEFT JOIN gift_card_codes c ON c.card_id = g.id
     WHERE g.active = TRUE
     GROUP BY g.id
     HAVING COUNT(c.id) FILTER (
              WHERE c.status = 'available'
                AND (c.expires_at IS NULL OR c.expires_at > NOW())
            ) > 0
     ORDER BY g.created_at DESC LIMIT 100`
  );

  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Gift Cards</h1>
      <p className="mt-1 text-sm text-slate-500">
        Currently available gift cards with their real remaining stock. Codes are delivered by the
        admin — redeem them on the Redeem page; a card's configured reward is credited to your
        wallet automatically on redemption.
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
              {c.has_image ? (
                <div className="aspect-[16/9] w-full overflow-hidden bg-gradient-to-br from-canvas-2 to-surface-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/gift-cards/${c.id}/image`}
                    alt={c.name}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : (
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
              )}
              {c.has_image && (
                <div className="px-4 pt-3">
                  <p className="truncate text-base font-extrabold text-slate-900">{c.name}</p>
                  {c.description && (
                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{c.description}</p>
                  )}
                </div>
              )}
              <div className="flex flex-1 flex-col justify-end gap-3 p-4">
                <div className="flex items-end justify-between">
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
                {c.reward_value > 0 && (
                  <p className="rounded-lg bg-brand-500/8 px-3 py-2 text-[11px] font-bold text-brand-700">
                    Reward: {formatPKR(c.reward_value)} credited to your wallet on redemption
                  </p>
                )}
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
      reward_value: number;
      active: boolean;
      created_at: Date;
      available: number;
      redeemed: number;
      disabled: number;
      image_id: number | null;
    }>(
      `SELECT g.id, g.name, g.description, g.price, g.reward_value, g.active, g.created_at,
              COUNT(c.id) FILTER (WHERE c.status = 'available' AND (c.expires_at IS NULL OR c.expires_at > NOW()))::int AS available,
              COUNT(c.id) FILTER (WHERE c.status = 'redeemed')::int AS redeemed,
              COUNT(c.id) FILTER (WHERE c.status = 'disabled')::int AS disabled,
              (SELECT gi.id FROM gift_card_images gi WHERE gi.card_id = g.id) AS image_id
       FROM gift_cards g
       LEFT JOIN gift_card_codes c ON c.card_id = g.id
       GROUP BY g.id ORDER BY g.created_at DESC LIMIT 100`
    ),
    query<{
      id: number;
      card_id: number;
      code: string;
      status: string;
      expires_at: Date | null;
      redeemed_by: string | null;
      redeemed_at: Date | null;
      created_at: Date;
    }>(
      `SELECT c.id, c.card_id, c.code, c.status, c.expires_at, u.username AS redeemed_by, c.redeemed_at, c.created_at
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
        Create cards with images and configured wallet rewards, load genuine codes (optionally with an
        expiry), manage them, and inspect the permanent redemption records. The customer catalog shows
        only active cards with real remaining stock — never fake numbers.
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
            expiresAt: c.expires_at ? c.expires_at.toISOString() : null,
            redeemedBy: c.redeemed_by,
            redeemedAt: c.redeemed_at ? c.redeemed_at.toISOString() : null,
            createdAt: c.created_at.toISOString()
          }))}
        />
      </div>
    </div>
  );
}
