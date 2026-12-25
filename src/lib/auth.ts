import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import { query } from './db';

export const SESSION_COOKIE = 'afd_session';
const SESSION_TTL_DAYS = 7;
const ADMIN_HEARTBEAT_WINDOW_SECONDS = 120;

export interface SessionUser {
  id: number;
  email: string;
  username: string;
  role: 'user' | 'admin';
  contact: string | null;
  createdAt: Date;
}

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

function cookieOptions() {
  return {
    httpOnly: true as const,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60
  };
}

/** Create a DB-backed session and set the HttpOnly cookie. */
export async function createSession(
  userId: number,
  meta: { ip?: string; userAgent?: string } = {}
): Promise<void> {
  const raw = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(raw);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await query(
    `INSERT INTO sessions (token_hash, user_id, expires_at, ip, user_agent)
     VALUES ($1, $2, $3, $4, $5)`,
    [tokenHash, userId, expiresAt, meta.ip ?? null, (meta.userAgent ?? '').slice(0, 250)]
  );

  const store = await cookies();
  store.set(SESSION_COOKIE, raw, cookieOptions());
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE)?.value;
  if (raw) {
    await query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(raw)]);
  }
  store.set(SESSION_COOKIE, '', { ...cookieOptions(), maxAge: 0 });
}

export async function destroyAllSessionsForUser(userId: number): Promise<void> {
  await query('DELETE FROM sessions WHERE user_id = $1', [userId]);
}

/** Resolve the current user from the session cookie (null when signed out). */
export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE)?.value;
  if (!raw) return null;

  const tokenHash = hashToken(raw);
  const { rows } = await query(
    `SELECT u.id, u.email, u.username, u.role, u.contact, u.created_at,
            u.is_banned, s.id AS session_id, s.last_seen_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
    [tokenHash]
  );

  if (rows.length === 0) return null;
  const row = rows[0];
  if (row.is_banned) return null;

  // Throttled heartbeat: refresh last-seen at most once per 45s
  await query(
    `UPDATE sessions SET last_seen_at = NOW()
     WHERE id = $1 AND last_seen_at < NOW() - INTERVAL '45 seconds'`,
    [row.session_id]
  );
  await query(
    `UPDATE users SET last_active_at = NOW()
     WHERE id = $1 AND (last_active_at IS NULL OR last_active_at < NOW() - INTERVAL '45 seconds')`,
    [row.id]
  );

  return {
    id: row.id,
    email: row.email,
    username: row.username,
    role: row.role === 'admin' ? 'admin' : 'user',
    contact: row.contact,
    createdAt: row.created_at
  };
}

export async function requireUser(): Promise<SessionUser | null> {
  return getSessionUser();
}

/** Server-side admin authorization gate for API routes. */
export async function requireAdmin(): Promise<SessionUser | null> {
  const user = await getSessionUser();
  if (!user || user.role !== 'admin') return null;
  return user;
}

export async function countActiveAdminSessions(): Promise<number> {
  const { rows } = await query(
    `SELECT COUNT(*)::int AS n
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE u.role = 'admin' AND s.expires_at > NOW()
       AND s.last_seen_at > NOW() - INTERVAL '${ADMIN_HEARTBEAT_WINDOW_SECONDS} seconds'`
  );
  return rows[0].n;
}
