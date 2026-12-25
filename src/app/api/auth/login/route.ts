import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { createSession, verifyPassword, destroyAllSessionsForUser } from '@/lib/auth';
import { loginSchema, firstZodError } from '@/lib/validation';
import { rateLimit, clientIp } from '@/lib/ratelimit';
import { setSetting } from '@/lib/settings';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GENERIC_LOGIN_ERROR = 'Invalid email or password';

export async function POST(req: NextRequest) {
  try {
    const ip = clientIp(req);

    const body = await readJson(req);
    if (!body) return jsonError('Invalid request body');

    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) return jsonError(firstZodError(parsed.error));
    const { email, password } = parsed.data;

    // Rate limit AFTER parsing so we can key on the email too
    const ipLimit = await rateLimit(`login-ip:${ip}`, 10, 900);
    if (!ipLimit.ok) {
      return jsonError(
        `Too many login attempts. Please try again in ${Math.ceil(ipLimit.retryAfterSeconds / 60)} minutes.`,
        429
      );
    }
    const emailLimit = await rateLimit(`login-email:${email}`, 10, 900);
    if (!emailLimit.ok) {
      return jsonError('Too many login attempts for this account. Please try again later.', 429);
    }

    const { rows } = await query<{
      id: number;
      username: string;
      email: string;
      role: string;
      password_hash: string;
      is_banned: boolean;
    }>(
      'SELECT id, username, email, role, password_hash, is_banned FROM users WHERE LOWER(email) = $1 LIMIT 1',
      [email]
    );

    if (rows.length === 0) {
      // Generic response — no user enumeration
      return jsonError(GENERIC_LOGIN_ERROR, 401);
    }

    const user = rows[0];
    if (user.is_banned) {
      return jsonError('This account has been suspended. Contact support for help.', 403);
    }

    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) {
      return jsonError(GENERIC_LOGIN_ERROR, 401);
    }

    await destroyAllSessionsForUser(user.id); // one active session per account
    await createSession(user.id, {
      ip,
      userAgent: req.headers.get('user-agent') ?? undefined
    });
    await query('UPDATE users SET last_active_at = NOW() WHERE id = $1', [user.id]);

    if (user.role === 'admin') {
      await setSetting('admin_online', 'true');
    }

    return jsonOk({
      user: { id: user.id, username: user.username, email: user.email, role: user.role }
    });
  } catch (error) {
    console.error('[login] error:', error);
    return jsonError('Login failed. Please try again.', 500);
  }
}
