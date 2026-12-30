import { query } from '@/lib/db';
import {
  getSessionUser,
  verifyPassword,
  hashPassword,
  createSession,
  destroyAllSessionsForUser,
  destroySession
} from '@/lib/auth';
import { changePasswordSchema, firstZodError } from '@/lib/validation';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/* POST /api/auth/change-password                                      */
/* Signed-in account settings: verifies the CURRENT password, updates  */
/* the hash, then destroys every OTHER session so stolen sessions are  */
/* invalidated. The current session is preserved (re-issued cookie).   */
/* ------------------------------------------------------------------ */
export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError('You must be signed in to change your password', 401);

    const raw = await readJson(req);
    if (!raw) return jsonError('Invalid request body', 400);
    const parsed = changePasswordSchema.safeParse(raw);
    if (!parsed.success) return jsonError(firstZodError(parsed.error), 400);
    const { currentPassword, newPassword } = parsed.data;

    if (currentPassword === newPassword) {
      return jsonError('The new password must be different from the current one', 400);
    }

    const rows = await query<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE id = $1 LIMIT 1',
      [user.id]
    );
    const current = rows.rows[0];
    if (!current || !(await verifyPassword(currentPassword, current.password_hash))) {
      return jsonError('Your current password is incorrect', 401);
    }

    const hash = await hashPassword(newPassword);
    await query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, user.id]);

    // Invalidate all other sessions; keep the current one alive.
    await destroyAllSessionsForUser(user.id);
    await destroySession();
    // Re-create a fresh session for the current device.
    await createSession(user.id);

    return jsonOk({ message: 'Password updated. Other devices have been signed out.' });
  } catch (error) {
    console.error('[auth:change-password] error:', error);
    return jsonError('Failed to change the password', 500);
  }
}
