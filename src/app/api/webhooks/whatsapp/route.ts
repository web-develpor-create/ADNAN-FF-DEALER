import { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { verifyWhatsAppSignature } from '@/lib/whatsapp';
import { jsonError, jsonOk } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* ------------------------------------------------------------------ */
/* WhatsApp Business Cloud API webhook                                  */
/*                                                                      */
/* GET  /api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=...   */
/*      Meta's subscription handshake — requires WHATSAPP_VERIFY_TOKEN.  */
/*                                                                      */
/* POST /api/webhooks/whatsapp                                           */
/*      Delivery-status events. The raw body's X-Hub-Signature-256 is    */
/*      ALWAYS verified against WHATSAPP_APP_SECRET (constant-time);     */
/*      unsigned or forged payloads are rejected.                        */
/*                                                                      */
/* SECURITY INVARIANT: incoming WhatsApp payloads are only used to       */
/* update delivery status of previously sent notifications. They are     */
/* NEVER interpreted as payment approvals — free-text WhatsApp messages  */
/* can not authorize wallet credits or any other action. All approvals   */
/* happen through authenticated admin sessions + single-use tokens.      */
/* ------------------------------------------------------------------ */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const mode = params.get('hub.mode');
  const token = params.get('hub.verify_token');
  const challenge = params.get('hub.challenge') ?? '';

  if (mode === 'subscribe' && token && challenge) {
    const expected = process.env.WHATSAPP_VERIFY_TOKEN;
    if (!expected) {
      return new Response('Forbidden', { status: 403 });
    }
    const a = Buffer.from(token);
    const b = Buffer.from(expected);
    if (a.length === b.length && a.equals(b)) {
      return new Response(challenge, { status: 200, headers: { 'content-type': 'text/plain' } });
    }
  }
  return new Response('Forbidden', { status: 403 });
}

interface WhatsAppStatusEvent {
  entry?: {
    changes?: {
      value?: {
        statuses?: { id: string; status: string; errors?: { title?: string; message?: string }[] }[];
      };
    }[];
  }[];
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get('x-hub-signature-256');

    if (!process.env.WHATSAPP_APP_SECRET) {
      // Secure default: without the app secret configured, webhook payloads
      // cannot be authenticated and are therefore NEVER processed.
      return jsonError('Webhook signature verification is not configured', 503);
    }
    if (!verifyWhatsAppSignature(rawBody, signature)) {
      return jsonError('Invalid signature', 401);
    }

    let payload: WhatsAppStatusEvent;
    try {
      payload = JSON.parse(rawBody) as WhatsAppStatusEvent;
    } catch {
      return jsonError('Invalid payload', 400);
    }

    // Delivery-status bookkeeping only (see security invariant above).
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        for (const status of change.value?.statuses ?? []) {
          const state = status.status;
          const error = status.errors?.[0]?.title ?? status.errors?.[0]?.message ?? null;
          if (['sent', 'delivered', 'read', 'failed', 'deleted'].includes(state)) {
            await query(
              `UPDATE whatsapp_outbox
               SET status = CASE
                     WHEN $2 = 'failed' THEN 'failed'
                     ELSE status END,
                   error = CASE WHEN $2 = 'failed' THEN COALESCE($3, error) ELSE error END,
                   provider_message_id = COALESCE(provider_message_id, $1)
               WHERE provider_message_id = $1`,
              [status.id, state, error]
            );
          }
        }
      }
    }

    return jsonOk({ received: true });
  } catch (error) {
    console.error('[webhooks:whatsapp] error:', error);
    return jsonError('Webhook processing failed', 500);
  }
}
