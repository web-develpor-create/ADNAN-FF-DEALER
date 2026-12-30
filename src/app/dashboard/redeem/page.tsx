import { redirect } from 'next/navigation';
import { query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import RedeemForm from '@/components/RedeemForm';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Redeem Gift Card' };

/**
 * Customer gift card redemption. The form posts to
 * /api/gift-cards/redeem which validates codes server-side, is rate
 * limited, and enforces exactly-once redemption with a permanent record.
 */
export default async function RedeemPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/dashboard/redeem');
  if (user.role === 'admin') redirect('/dashboard/gift-cards');

  // The customer's own genuine redemption history (with the reward credited).
  const myRedemptions = await query<{
    code: string;
    card_name: string;
    card_price: number;
    reward_value: number;
    redeemed_at: Date;
  }>(
    `SELECT c.code, g.name AS card_name, g.price AS card_price, g.reward_value, c.redeemed_at
     FROM gift_card_codes c
     JOIN gift_cards g ON g.id = c.card_id
     WHERE c.redeemed_by = $1 AND c.status = 'redeemed'
     ORDER BY c.redeemed_at DESC LIMIT 20`,
    [user.id]
  );

  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Redeem Gift Card</h1>
      <p className="mt-1 text-sm text-slate-500">
        Enter the code you received from the admin. Codes are verified securely and can only be
        used once.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <RedeemForm />

        <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            My redemptions
          </h2>
          <div className="mt-3 divide-y divide-slate-50">
            {myRedemptions.rows.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-400">
                No redemptions yet. Codes you redeem will be listed here with their details.
              </p>
            ) : (
              myRedemptions.rows.map((r) => (
                <div key={r.code} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-800">{r.card_name}</p>
                    <p className="font-mono text-[11px] text-slate-400">{r.code}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-black text-brand-700">
                      {r.reward_value > 0
                        ? `+PKR ${r.reward_value.toLocaleString('en-PK')}`
                        : r.card_price > 0
                          ? `PKR ${r.card_price.toLocaleString('en-PK')}`
                          : ''}
                    </p>
                    <p className="text-[11px] text-slate-400">{formatDateTime(r.redeemed_at)}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
