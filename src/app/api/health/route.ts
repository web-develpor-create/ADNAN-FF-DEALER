import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Read-only operations health probe: GET /api/health
 *
 * Reports whether this deployment can reach PostgreSQL. Deliberately never
 * echoes connection strings, hosts, driver error messages or environment
 * values — only an up/down flag and a coarse reason, so the endpoint is
 * safe to expose publicly.
 */
export async function GET() {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({
      ok: true,
      db: 'down',
      reason: 'DATABASE_URL is not set on this deployment'
    });
  }
  try {
    const { query } = await import('@/lib/db');
    await query('SELECT 1');
    return NextResponse.json({ ok: true, db: 'up' });
  } catch {
    return NextResponse.json({
      ok: true,
      db: 'down',
      reason: 'database connection failed'
    });
  }
}
