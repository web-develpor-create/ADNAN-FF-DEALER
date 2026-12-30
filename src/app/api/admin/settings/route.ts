import { NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { getSettings, setSetting, SETTING_KEYS, SiteSettings } from '@/lib/settings';
import { settingsUpdateSchema, firstZodError } from '@/lib/validation';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* GET /api/admin/settings — current site settings (admin only) */
export async function GET(_req: NextRequest) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const settings = await getSettings();
    return jsonOk({ settings });
  } catch (error) {
    console.error('[admin:settings:GET] error:', error);
    return jsonError('Failed to load settings', 500);
  }
}

/* PUT /api/admin/settings — update settings (admin only) */
export async function PUT(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const body = await readJson(req);
    if (!body) return jsonError('Invalid request body');

    const parsed = settingsUpdateSchema.safeParse(body);
    if (!parsed.success) return jsonError(firstZodError(parsed.error));
    const data = parsed.data;

    for (const key of SETTING_KEYS) {
      const value = data[key];
      if (value !== undefined) {
        await setSetting(key, String(value));
      }
    }

    const settings: SiteSettings = await getSettings();
    return jsonOk({ settings, message: 'Settings saved' });
  } catch (error) {
    console.error('[admin:settings:PUT] error:', error);
    return jsonError('Failed to save settings', 500);
  }
}
