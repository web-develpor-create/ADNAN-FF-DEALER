import { NextRequest, NextResponse } from 'next/server';
import { query, isUniqueViolation } from '@/lib/db';
import { createSession, hashPassword } from '@/lib/auth';
import { registerSchema, firstZodError } from '@/lib/validation';
import { rateLimit, clientIp } from '@/lib/ratelimit';
import { jsonOk, jsonError, readJson } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const ip = clientIp(req);
    const limit = await rateLimit(`register:${ip}`, 5, 3600);
    if (!limit.ok) {
      return jsonError(
        `Too many registration attempts. Please try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.`,
        429
      );
    }

    const body = await readJson(req);
    if (!body) return jsonError('Invalid request body');

    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) return jsonError(firstZodError(parsed.error));

    const { email, username, password, contact } = parsed.data;
    const contactValue = contact && contact.length > 0 ? contact : null;

    const existing = await query(
      'SELECT email, username FROM users WHERE LOWER(email) = $1 OR LOWER(username) = $2 LIMIT 1',
      [email, username.toLowerCase()]
    );
    if (existing.rows.length > 0) {
      const row = existing.rows[0];
      const conflict =
        row.email.toLowerCase() === email
          ? 'An account with this email already exists'
          : 'This username is already taken';
      return NextResponse.json({ ok: false, error: conflict }, { status: 409 });
    }

    const passwordHash = await hashPassword(password);
    const inserted = await query<{ id: number; username: string; email: string; role: string }>(
      `INSERT INTO users (email, username, password_hash, contact, last_active_at)
       VALUES ($1, $2, $3, $4, NOW())
       RETURNING id, username, email, role`,
      [email, username, passwordHash, contactValue]
    );

    const user = inserted.rows[0];
    await createSession(user.id, {
      ip,
      userAgent: req.headers.get('user-agent') ?? undefined
    });

    return jsonOk({
      user: { id: user.id, username: user.username, email: user.email, role: user.role }
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return jsonError('An account with this email or username already exists', 409);
    }
    console.error('[register] error:', error);
    return jsonError('Registration failed. Please try again.', 500);
  }
}
