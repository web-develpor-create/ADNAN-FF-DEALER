import { NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { getAdminStatus } from '@/lib/chat';
import { setSetting, getSettings } from '@/lib/settings';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET — public admin online status. Admin requests also act as heartbeat. */
export async function GET(_req: NextRequest) {
  try {
    const status = await getAdminStatus();
    return jsonOk({ online: status.online });
  } catch (error) {
    console.error('[chat:status:GET] error:', error);
    return jsonOk({ online: false });
  }
}

/** POST — admin toggles availability. */
export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    if (!admin) return jsonError('Admin access required', 403);

    const body = await readJson(req);
    if (!body || typeof body.online !== 'boolean') {
      return jsonError('online (boolean) is required');
    }

    await setSetting('admin_online', body.online ? 'true' : 'false');
    const settings = await getSettings();
    return jsonOk({ online: settings.admin_online === 'true' });
  } catch (error) {
    console.error('[chat:status:POST] error:', error);
    return jsonError('Failed to update status', 500);
  }
}
