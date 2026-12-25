import { query } from './db';

export const SETTING_KEYS = [
  'site_name',
  'whatsapp_number',
  'contact_email',
  'admin_online',
  'offline_autoreply'
] as const;

export type SettingKey = (typeof SETTING_KEYS)[number];

export type SiteSettings = Record<SettingKey, string>;

export const SETTING_DEFAULTS: SiteSettings = {
  site_name: 'ADNAN FF DEALER',
  whatsapp_number: '923000000000',
  contact_email: 'support@adnanffdealer.com',
  admin_online: 'false',
  offline_autoreply:
    'Thank you for contacting ADNAN FF DEALER! Our admin is currently offline. Please wait. Your message has been received and our admin will reply when online.'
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

export async function setSetting(key: SettingKey, value: string): Promise<void> {
  await query(
    `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [key, value]
  );
}
