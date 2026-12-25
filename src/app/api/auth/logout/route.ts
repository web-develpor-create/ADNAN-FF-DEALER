import { NextRequest } from 'next/server';
import { destroySession, getSessionUser, countActiveAdminSessions } from '@/lib/auth';
import { setSetting } from '@/lib/settings';
import { jsonOk } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(_req: NextRequest) {
  try {
    const user = await getSessionUser();
    const wasAdmin = user?.role === 'admin';

    await destroySession();

    if (wasAdmin) {
      const activeAdmins = await countActiveAdminSessions();
      if (activeAdmins === 0) {
        await setSetting('admin_online', 'false');
      }
    }

    return jsonOk({ message: 'Logged out' });
  } catch (error) {
    console.error('[logout] error:', error);
    return jsonOk({ message: 'Logged out' });
  }
}
