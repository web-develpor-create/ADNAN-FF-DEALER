'use client';

import { useCallback, useEffect, useState, FormEvent } from 'react';
import { Spinner, InlineError } from '@/components/ui';

interface Settings {
  site_name: string;
  whatsapp_number: string;
  contact_email: string;
  admin_online: string;
  offline_autoreply: string;
  jazzcash_number: string;
  easypaisa_number: string;
  account_holder_name: string;
  admin_whatsapp_number: string;
  min_withdrawal: string;
  max_withdrawal: string;
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [integrations, setIntegrations] = useState<{ whatsapp: boolean; aiVerification: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/settings', { cache: 'no-store' });
      const data = await res.json();
      if (data.ok) setSettings(data.settings);
      else setError(data.error);
      const intRes = await fetch('/api/admin/wallet', { cache: 'no-store' });
      const intData = await intRes.json();
      if (intData.ok) setIntegrations(intData.integrations);
    } catch {
      setError('Failed to load settings');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          site_name: settings.site_name,
          whatsapp_number: settings.whatsapp_number,
          contact_email: settings.contact_email,
          offline_autoreply: settings.offline_autoreply,
          jazzcash_number: settings.jazzcash_number,
          easypaisa_number: settings.easypaisa_number,
          account_holder_name: settings.account_holder_name,
          admin_whatsapp_number: settings.admin_whatsapp_number,
          min_withdrawal: settings.min_withdrawal === '' ? '' : Number(settings.min_withdrawal),
          max_withdrawal: settings.max_withdrawal === '' ? '' : Number(settings.max_withdrawal)
        })
      });
      const data = await res.json();
      if (data.ok) {
        setSettings(data.settings);
        setSuccess('Settings saved and applied across the website.');
      } else {
        setError(data.error ?? 'Failed to save settings');
      }
    } catch {
      setError('Network error');
    } finally {
      setSaving(false);
    }
  }

  async function toggleOnline() {
    if (!settings) return;
    const next = settings.admin_online === 'true' ? 'false' : 'true';
    try {
      const res = await fetch('/api/chat/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ online: next === 'true' })
      });
      const data = await res.json();
      if (data.ok) {
        setSettings({ ...settings, admin_online: next });
        setSuccess(next === 'true' ? 'Admin marked online.' : 'Admin marked offline.');
      } else {
        setError(data.error);
      }
    } catch {
      setError('Failed to update status');
    }
  }

  if (!settings) {
    return (
      <div className="flex justify-center py-16">
        <Spinner className="text-brand-600" />
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-hero font-black italic tracking-tight text-slate-900">Website settings</h1>
      <p className="mt-1 text-sm text-slate-500">
        These values are used across the whole website — header, footer, contact buttons and chat.
      </p>

      <form onSubmit={save} className="mt-6 max-w-2xl space-y-5">
        {/* Availability */}
        <div className="rounded-2xl border border-slate-100 bg-surface p-5 shadow-card sm:p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Chat availability
          </h2>
          <div className="mt-4 flex items-center justify-between rounded-xl bg-slate-50 p-4">
            <div>
              <div className="text-sm font-bold text-slate-800">
                {settings.admin_online === 'true' ? 'Online' : 'Offline'}
              </div>
              <div className="text-xs text-slate-400">
                When offline, customers instantly receive the auto-reply message below.
              </div>
            </div>
            <button
              type="button"
              onClick={toggleOnline}
              className={`relative h-8 w-14 rounded-full transition-colors ${
                settings.admin_online === 'true' ? 'bg-emerald-500/120' : 'bg-slate-300'
              }`}
              aria-label="Toggle admin online"
            >
              <span
                className={`absolute top-1 h-6 w-6 rounded-full bg-surface shadow transition-all ${
                  settings.admin_online === 'true' ? 'left-7' : 'left-1'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Site identity */}
        <div className="rounded-2xl border border-slate-100 bg-surface p-5 shadow-card sm:p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Site identity & contact
          </h2>
          <div className="mt-4 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-slate-700">Site name</span>
              <input
                required
                value={settings.site_name}
                onChange={(e) => setSettings({ ...settings, site_name: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-slate-700">
                WhatsApp number (international format, digits only)
              </span>
              <input
                required
                value={settings.whatsapp_number}
                onChange={(e) => setSettings({ ...settings, whatsapp_number: e.target.value })}
                placeholder="923XXXXXXXXX"
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              />
              <span className="mt-1 block text-xs text-slate-400">
                Used by the floating WhatsApp button and listing contact links. Leave the default to hide the button.
              </span>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-slate-700">Contact email</span>
              <input
                required
                type="email"
                value={settings.contact_email}
                onChange={(e) => setSettings({ ...settings, contact_email: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              />
            </label>
          </div>
        </div>

        {/* Payment accounts */}
        <div className="rounded-2xl border border-slate-100 bg-surface p-5 shadow-card sm:p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Payment accounts
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            These details are stored in the database and appear automatically to all
            users on listing pages, the live chat and the footer. Never hardcode them
            anywhere else.
          </p>
          <div className="mt-4 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-slate-700">
                JazzCash account number
              </span>
              <input
                value={settings.jazzcash_number}
                onChange={(e) => setSettings({ ...settings, jazzcash_number: e.target.value })}
                placeholder="03XXXXXXXXX or 923XXXXXXXXX"
                inputMode="numeric"
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              />
              <span className="mt-1 block text-xs text-slate-400">
                Digits only (10–15). Leave empty to hide JazzCash everywhere.
              </span>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-slate-700">
                EasyPaisa account number
              </span>
              <input
                value={settings.easypaisa_number}
                onChange={(e) => setSettings({ ...settings, easypaisa_number: e.target.value })}
                placeholder="03XXXXXXXXX or 923XXXXXXXXX"
                inputMode="numeric"
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              />
              <span className="mt-1 block text-xs text-slate-400">
                Digits only (10–15). Leave empty to hide EasyPaisa everywhere.
              </span>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-slate-700">
                Account holder name
              </span>
              <input
                value={settings.account_holder_name}
                onChange={(e) => setSettings({ ...settings, account_holder_name: e.target.value })}
                maxLength={60}
                placeholder="e.g. Adnan Khan"
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              />
              <span className="mt-1 block text-xs text-slate-400">
                Shown next to the payment numbers so customers send money to the right account.
              </span>
            </label>
          </div>
        </div>

        {/* Payments v2: admin alerts + withdrawal limits */}
        <div className="rounded-2xl border border-slate-100 bg-surface p-5 shadow-card sm:p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Wallet payments — admin alerts & withdrawal limits
          </h2>
          <div className="mt-4 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-slate-700">
                Admin WhatsApp number for payment alerts (international, digits only)
              </span>
              <input
                value={settings.admin_whatsapp_number}
                onChange={(e) => setSettings({ ...settings, admin_whatsapp_number: e.target.value })}
                placeholder="923XXXXXXXXX"
                inputMode="numeric"
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              />
              <span className="mt-1 block text-xs text-slate-400">
                Deposit and withdrawal requests are alerted here through the official WhatsApp Business
                Cloud API. Leave empty to fall back to the public WhatsApp number above.
              </span>
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-slate-700">
                  Minimum withdrawal (PKR)
                </span>
                <input
                  type="number"
                  min={100}
                  max={1000000}
                  value={settings.min_withdrawal}
                  onChange={(e) => setSettings({ ...settings, min_withdrawal: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-slate-700">
                  Maximum withdrawal (PKR)
                </span>
                <input
                  type="number"
                  min={100}
                  max={1000000}
                  value={settings.max_withdrawal}
                  onChange={(e) => setSettings({ ...settings, max_withdrawal: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                />
              </label>
            </div>

            {integrations && (
              <div className="rounded-xl bg-slate-50 p-4 text-xs">
                <p className="font-bold uppercase tracking-wider text-slate-400">Integration status (honest, never faked)</p>
                <p className="mt-2 text-slate-600">
                  WhatsApp Cloud API:{' '}
                  <span className={integrations.whatsapp ? 'font-bold text-emerald-600' : 'font-bold text-amber-500'}>
                    {integrations.whatsapp ? 'configured — alerts will be delivered' : 'NOT configured — alerts are recorded as skipped until WHATSAPP_CLOUD_TOKEN and WHATSAPP_PHONE_NUMBER_ID are set in Netlify env'}
                  </span>
                </p>
                <p className="mt-1 text-slate-600">
                  AI vision verification:{' '}
                  <span className={integrations.aiVerification ? 'font-bold text-emerald-600' : 'font-bold text-amber-500'}>
                    {integrations.aiVerification ? 'configured — screenshots are analyzed automatically' : 'NOT configured — deterministic duplicate/consistency checks still run; manual admin review is always required'}
                  </span>
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Auto reply */}
        <div className="rounded-2xl border border-slate-100 bg-surface p-5 shadow-card sm:p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Offline auto-reply message
          </h2>
          <label className="mt-4 block">
            <textarea
              required
              rows={4}
              maxLength={1000}
              value={settings.offline_autoreply}
              onChange={(e) => setSettings({ ...settings, offline_autoreply: e.target.value })}
              className="w-full resize-none rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            />
            <span className="mt-1 block text-xs text-slate-400">
              Sent automatically to customers who message while admin is offline.
            </span>
          </label>
        </div>

        <InlineError message={error} />
        {success && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/12 px-4 py-3 text-sm font-medium text-emerald-400 animate-fade-in">
            {success}
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-8 py-3.5 text-sm font-bold text-white shadow-lg transition-colors hover:bg-brand-700 disabled:opacity-60"
        >
          {saving && <Spinner />}
          Save settings
        </button>
      </form>
    </div>
  );
}
