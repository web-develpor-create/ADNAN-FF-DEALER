import { query } from './db';

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * DB-backed fixed-window rate limiter (works across serverless instances).
 * Returns ok=false once `limit` calls are exceeded within `windowSeconds`.
 */
export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const { rows } = await query(
    `INSERT INTO rate_limits (key, count, window_start)
     VALUES ($1, 1, NOW())
     ON CONFLICT (key) DO UPDATE SET
       count = CASE
         WHEN rate_limits.window_start < NOW() - ($2 * INTERVAL '1 second') THEN 1
         ELSE rate_limits.count + 1 END,
       window_start = CASE
         WHEN rate_limits.window_start < NOW() - ($2 * INTERVAL '1 second') THEN NOW()
         ELSE rate_limits.window_start END
     RETURNING count, window_start`,
    [key, windowSeconds]
  );

  const row = rows[0];
  const count = Number(row.count);
  const windowStart = new Date(row.window_start).getTime();
  const windowEndsAt = windowStart + windowSeconds * 1000;
  const retryAfterSeconds = Math.max(1, Math.ceil((windowEndsAt - Date.now()) / 1000));

  return {
    ok: count <= limit,
    remaining: Math.max(0, limit - count),
    retryAfterSeconds
  };
}

/** Best-effort client IP extraction behind proxies (Netlify / preview gateway). */
export function clientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return req.headers.get('x-real-ip') ?? 'unknown';
}
