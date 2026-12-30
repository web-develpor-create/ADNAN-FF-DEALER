'use client';

import { useState } from 'react';
import DepositForm, { type PayMethod } from './DepositForm';
import WithdrawForm from './WithdrawForm';

/**
 * Tabbed wallet actions: Add Funds (deposit with evidence + AI pre-check)
 * and Withdraw Funds (held payout request). Client-side tabs only — all
 * validation and money movement is server-side. `initialTab` lets the
 * /dashboard/wallet/deposit and /dashboard/wallet/withdraw routes open the
 * matching tab directly.
 */
export default function WalletTabs({
  methods,
  accountHolderName,
  limits,
  available,
  initialTab = 'deposit'
}: {
  methods: PayMethod[];
  accountHolderName: string;
  limits: { min: number; max: number };
  available: number;
  initialTab?: 'deposit' | 'withdraw';
}) {
  const [tab, setTab] = useState<'deposit' | 'withdraw'>(initialTab);

  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
      <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => setTab('deposit')}
          className={`rounded-lg px-3 py-2.5 text-sm font-bold transition-colors ${
            tab === 'deposit' ? 'bg-surface text-brand-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          Add Funds
        </button>
        <button
          type="button"
          onClick={() => setTab('withdraw')}
          className={`rounded-lg px-3 py-2.5 text-sm font-bold transition-colors ${
            tab === 'withdraw' ? 'bg-surface text-brand-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          Withdraw Funds
        </button>
      </div>

      {tab === 'deposit' ? (
        <DepositForm methods={methods} accountHolderName={accountHolderName} />
      ) : (
        <WithdrawForm limits={limits} available={available} />
      )}
    </div>
  );
}
