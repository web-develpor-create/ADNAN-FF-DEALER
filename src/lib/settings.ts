import { query } from './db';

export const SETTING_KEYS = [
  'site_name',
  'whatsapp_number',
  'contact_email',
  'admin_online',
  'offline_autoreply',
  'jazzcash_number',
  'easypaisa_number',
  'account_holder_name',
  'admin_whatsapp_number',
  'min_withdrawal',
  'max_withdrawal'
] as const;

export type SettingKey = (typeof SETTING_KEYS)[number];

export type SiteSettings = Record<SettingKey, string>;

export const SETTING_DEFAULTS: SiteSettings = {
  site_name: 'ADNAN FF DEALER',
  whatsapp_number: '923000000000',
  contact_email: 'support@adnanffdealer.com',
  admin_online: 'false',
  offline_autoreply:
    'Thank you for contacting ADNAN FF DEALER! Our admin is currently offline. Please wait. Your message has been received and our admin will reply when online.',
  // Payment account details are stored in the database (never hardcoded).
  // Empty by default: the customer-facing payment sections stay hidden
  // until the admin fills them in Admin Settings.
  jazzcash_number: '',
  easypaisa_number: '',
  account_holder_name: '',
  // Payments v2 — admin notification target for WhatsApp Cloud API alerts and
  // the admin-configured withdrawal limits. Defaults are safe fallbacks.
  admin_whatsapp_number: '',
  min_withdrawal: '500',
  max_withdrawal: '100000'
};

export const WITHDRAWAL_FLOOR = 100; // absolute system floor (settings cannot go below)
export const WITHDRAWAL_CEILING = 1_000_000; // absolute system ceiling

/** Parse the admin-configured withdrawal limits with safe clamping. */
export function withdrawalLimits(s: SiteSettings): { min: number; max: number } {
  const parse = (raw: string, fallback: number) => {
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n) || n <= 0) return fallback;
    return Math.min(Math.max(n, WITHDRAWAL_FLOOR), WITHDRAWAL_CEILING);
  };
  const min = parse(s.min_withdrawal, 500);
  const rawMax = parse(s.max_withdrawal, 100_000);
  return { min, max: Math.max(rawMax, min) };
}

export async function getSettings(): Promise<SiteSettings> {
  const { rows } = await query<{ key: string; value: string }>(
    'SELECT key, value FROM settings'
  );
  const map = { ...SETTING_DEFAULTS };
  for (const row of rows) {
    if ((SETTING_KEYS as readonly string[]).includes(row.key)) {
      map[row.key as SettingKey] = row.value;
    }
  }
  return map;
}

/** True when at least one payment detail is configured. */
export function hasPaymentDetails(s: SiteSettings): boolean {
  return Boolean(s.jazzcash_number || s.easypaisa_number || s.account_holder_name);
}

/** Admin WhatsApp notification target: dedicated admin number, falling back to the public support WhatsApp. */
export function adminWhatsAppTarget(s: SiteSettings): string | null {
  const raw = (s.admin_whatsapp_number || s.whatsapp_number || '').trim();
  return /^\d{10,15}$/.test(raw) ? raw : null;
}

export async function setSetting(key: SettingKey, value: string): Promise<void> {
  await query(
    `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [key, value]
  );
}
