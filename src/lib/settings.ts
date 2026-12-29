import { query } from './db';

export const SETTING_KEYS = [
  'site_name',
  'whatsapp_number',
  'contact_email',
  'admin_online',
  'offline_autoreply',
  'jazzcash_number',
  'easypaisa_number',
  'account_holder_name'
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
  account_holder_name: ''
};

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

export async function setSetting(key: SettingKey, value: string): Promise<void> {
  await query(
    `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [key, value]
  );
}
