/**
 * AI-ASSISTED PAYMENT VERIFICATION AGENT.
 *
 * What this engine is:
 *  - A structured PRE-CHECK that helps the admin review a deposit.
 *  - Deterministic duplicate/consistency checks ALWAYS run server-side
 *    (no AI needed): transaction-reference reuse, reused screenshots
 *    (exact sha256 match), receiver-account mismatch, amount mismatch,
 *    missing fields, non-completed transaction status.
 *  - When an AI vision provider is configured (any OpenAI-compatible
 *    endpoint via AI_VERIFICATION_API_URL / AI_VERIFICATION_API_KEY /
 *    AI_VERIFICATION_MODEL), the screenshot is ALSO analyzed to extract
 *    the visible payment details for comparison.
 *
 * What this engine can NEVER do (enforced by the callers, which only read
 * the report — no code path credits a wallet from this file):
 *  - Confirm that money was actually received. An image is not a bank record.
 *  - Approve a deposit or change any balance. Every deposit requires
 *    explicit admin approval against the REAL receiving account.
 * Therefore `adminReviewRequired` is ALWAYS true in every report.
 */
import crypto from 'node:crypto';
import { normalizeTrxRef } from './wallet';
import type { SiteSettings } from './settings';

export type RiskLevel = 'low' | 'medium' | 'high' | 'unknown';

export interface AiExtraction {
  amount: string | null;
  senderName: string | null;
  receiverNameOrAccount: string | null;
  transactionId: string | null;
  dateTime: string | null;
  method: string | null;
  status: string | null;
  manipulationSuspected: boolean;
  manipulationNotes: string | null;
  confidence: number | null;
  raw: string | null;
}

export interface DetailComparison {
  label: string;
  submitted: string | null;
  onScreenshot: string | null;
  match: 'match' | 'mismatch' | 'not_visible' | 'not_checked';
}

export interface AiVerificationReport {
  engine: 'deterministic+ai' | 'deterministic-only';
  generatedAt: string;
  adminReviewRequired: true;
  disclaimer: string;
  verifiedDetails: DetailComparison[];
  mismatches: { field: string; severity: 'high' | 'medium'; detail: string }[];
  duplicateCheck: {
    transactionRefReused: boolean;
    screenshotReused: boolean;
    details: string[];
  };
  fraudRiskIndicators: { code: string; severity: 'high' | 'medium' | 'low'; detail: string }[];
  riskLevel: RiskLevel;
  aiConfidence: number | null;
  extraction: AiExtraction | null;
}

export const AI_DISCLAIMER =
  'AI analysis is an automated pre-check of the submitted evidence only. It does NOT confirm ' +
  'that money was received. Every deposit must be verified by the admin against the actual ' +
  'receiving payment account or official provider records before approval.';

export function isAiVerificationConfigured(): boolean {
  return Boolean(
    process.env.AI_VERIFICATION_API_URL &&
      process.env.AI_VERIFICATION_API_KEY &&
      process.env.AI_VERIFICATION_MODEL
  );
}

const AI_TIMEOUT_MS = 45_000;

/** Ask the configured vision model to extract the visible payment details. */
async function extractWithAi(
  buffer: Buffer,
  mime: string,
  submitted: { amount: number; senderName: string; trxRef: string; method: string }
): Promise<{ ok: true; extraction: AiExtraction } | { ok: false; error: string }> {
  const apiUrl = process.env.AI_VERIFICATION_API_URL!.trim();
  const model = process.env.AI_VERIFICATION_MODEL!.trim();
  const dataUrl = `data:${mime};base64,${buffer.toString('base64')}`;

  const prompt = `You are a payment-screenshot analysis agent for a marketplace wallet. Read the attached payment screenshot and extract ONLY what is visibly written in it.
Respond with ONLY a JSON object, no prose, using exactly these keys:
{"amount": string|null, "senderName": string|null, "receiverNameOrAccount": string|null, "transactionId": string|null, "dateTime": string|null, "method": string|null, "status": string|null, "manipulationSuspected": boolean, "manipulationNotes": string|null, "confidence": number}
Rules:
- amount: the transaction amount visible in the screenshot (digits only).
- transactionId: the transaction/reference/TxnID visible in the screenshot.
- method: the payment service shown (e.g. JazzCash, EasyPaisa) or null.
- status: the visible transaction status (e.g. Completed, Pending, Failed) or null.
- manipulationSuspected: true ONLY if you see clear signs of image editing (mismatched fonts, patchy pixels, inconsistent alignment, overlapping elements); note why in manipulationNotes.
- confidence: your overall reading confidence 0-100.
- Use null for anything not visible. NEVER guess. NEVER claim money was received — you can only read the image.
For context only (do not trust, verify visually): customer submitted amount=${submitted.amount}, sender="${submitted.senderName}", ref="${submitted.trxRef}", method=${submitted.method}.`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${process.env.AI_VERIFICATION_API_KEY}`
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 700,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: dataUrl } }
            ]
          }
        ]
      }),
      signal: controller.signal
    });
    if (!res.ok) {
      return { ok: false, error: `AI provider returned HTTP ${res.status}` };
    }
    const payload = (await res.json().catch(() => null)) as
      | { choices?: { message?: { content?: string } }[] }
      | null;
    const text = payload?.choices?.[0]?.message?.content ?? '';
    const jsonStart = text.indexOf('{');
    const jsonEnd = text.lastIndexOf('}');
    if (jsonStart < 0 || jsonEnd <= jsonStart) {
      return { ok: false, error: 'AI provider returned an unparsable response' };
    }
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(text.slice(jsonStart, jsonEnd + 1));
    } catch {
      return { ok: false, error: 'AI provider returned invalid JSON' };
    }
    const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : null);
    const confidenceRaw = typeof parsed.confidence === 'number' ? parsed.confidence : null;
    return {
      ok: true,
      extraction: {
        amount: str(parsed.amount),
        senderName: str(parsed.senderName),
        receiverNameOrAccount: str(parsed.receiverNameOrAccount),
        transactionId: str(parsed.transactionId),
        dateTime: str(parsed.dateTime),
        method: str(parsed.method),
        status: str(parsed.status),
        manipulationSuspected: parsed.manipulationSuspected === true,
        manipulationNotes: str(parsed.manipulationNotes),
        confidence: confidenceRaw === null ? null : Math.max(0, Math.min(100, Math.round(confidenceRaw))),
        raw: text.slice(0, 4000)
      }
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'AI provider request failed' };
  } finally {
    clearTimeout(timer);
  }
}

function looksLikeNumberMatch(a: string, b: string): boolean {
  const digits = (s: string) => s.replace(/\D/g, '');
  const da = digits(a);
  const db = digits(b);
  if (!da || !db) return false;
  return da.endsWith(db.slice(-9)) || db.endsWith(da.slice(-9));
}

function namesSimilar(a: string, b: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return false;
  return na === nb || na.includes(nb) || nb.includes(na);
}

export interface DepositVerificationInput {
  settings: SiteSettings;
  screenshot: { buffer: Buffer; mime: string; sha256: string };
  submitted: { amount: number; senderName: string; trxRef: string; method: 'jazzcash' | 'easypaisa' };
  /** Pre-computed duplicate results from the deposit route (DB-level checks). */
  duplicates: {
    transactionRefReused: boolean;
    screenshotReusedBySameUser: boolean;
    screenshotUsedByOtherUser: boolean;
    details: string[];
  };
}

/** Build the full structured verification report for a deposit. */
export async function verifyDeposit(input: DepositVerificationInput): Promise<{
  report: AiVerificationReport;
  aiStatus: 'analyzed' | 'unavailable' | 'failed';
}> {
  const { settings, submitted, duplicates, screenshot } = input;
  const mismatches: AiVerificationReport['mismatches'] = [];
  const indicators: AiVerificationReport['fraudRiskIndicators'] = [];

  // 1) AI extraction (only when a real provider is configured).
  let extraction: AiExtraction | null = null;
  let aiStatus: 'analyzed' | 'unavailable' | 'failed' = 'unavailable';
  if (isAiVerificationConfigured()) {
    const result = await extractWithAi(screenshot.buffer, screenshot.mime, submitted);
    if (result.ok) {
      extraction = result.extraction;
      aiStatus = 'analyzed';
    } else {
      aiStatus = 'failed';
      indicators.push({
        code: 'ai_analysis_failed',
        severity: 'low',
        detail: `AI provider could not analyze the screenshot (${result.error}). Manual admin review is mandatory.`
      });
    }
  }

  const configuredNumber =
    submitted.method === 'jazzcash' ? settings.jazzcash_number : settings.easypaisa_number;
  const configuredHolder = settings.account_holder_name || null;

  // 2) Verified-details comparison table.
  const details: DetailComparison[] = [
    {
      label: 'Requested amount (PKR)',
      submitted: String(submitted.amount),
      onScreenshot: extraction?.amount ?? null,
      match: extraction?.amount
        ? Number(extraction.amount.replace(/[^\d.]/g, '')) === submitted.amount
          ? 'match'
          : 'mismatch'
        : 'not_visible'
    },
    {
      label: 'Sender name',
      submitted: submitted.senderName,
      onScreenshot: extraction?.senderName ?? null,
      match: extraction?.senderName
        ? namesSimilar(extraction.senderName, submitted.senderName)
          ? 'match'
          : 'mismatch'
        : 'not_visible'
    },
    {
      label: 'Transaction ID / reference',
      submitted: submitted.trxRef,
      onScreenshot: extraction?.transactionId ?? null,
      match: extraction?.transactionId
        ? normalizeTrxRef(extraction.transactionId) === normalizeTrxRef(submitted.trxRef)
          ? 'match'
          : 'mismatch'
        : 'not_visible'
    },
    {
      label: `Receiving account (${submitted.method === 'jazzcash' ? 'JazzCash' : 'EasyPaisa'})`,
      submitted: configuredNumber ? `${configuredNumber}${configuredHolder ? ` — ${configuredHolder}` : ''}` : null,
      onScreenshot: extraction?.receiverNameOrAccount ?? null,
      match: 'not_checked'
    },
    {
      label: 'Payment method',
      submitted: submitted.method === 'jazzcash' ? 'JazzCash' : 'EasyPaisa',
      onScreenshot: extraction?.method ?? null,
      match: extraction?.method
        ? /jazz/i.test(extraction.method) === (submitted.method === 'jazzcash') ||
          /easy|paisa/i.test(extraction.method) === (submitted.method === 'easypaisa')
          ? 'match'
          : 'mismatch'
        : 'not_visible'
    },
    {
      label: 'Visible transaction status',
      submitted: null,
      onScreenshot: extraction?.status ?? null,
      match: 'not_checked'
    },
    {
      label: 'Transaction date & time',
      submitted: null,
      onScreenshot: extraction?.dateTime ?? null,
      match: 'not_checked'
    }
  ];

  // 3) Deterministic mismatch / fraud checks.
  if (!configuredNumber) {
    mismatches.push({
      field: 'receiving_account',
      severity: 'high',
      detail: `No ${submitted.method === 'jazzcash' ? 'JazzCash' : 'EasyPaisa'} receiving account is configured by the admin — the customer was shown no valid number. Reject unless the payment is verified manually.`
    });
  }
  if (extraction?.receiverNameOrAccount) {
    const receiverOk =
      (configuredNumber && looksLikeNumberMatch(extraction.receiverNameOrAccount, configuredNumber)) ||
      (configuredHolder && namesSimilar(extraction.receiverNameOrAccount, configuredHolder));
    if (!receiverOk) {
      mismatches.push({
        field: 'receiving_account',
        severity: 'high',
        detail: `The screenshot appears to show a DIFFERENT receiver ("${extraction.receiverNameOrAccount}") than the admin-configured account${configuredNumber ? ` (${configuredNumber})` : ''}. Wrong-receiving-account payments must be rejected.`
      });
      details[3].match = 'mismatch';
    } else {
      details[3].match = 'match';
    }
  }

  const amountDetail = details[0];
  if (amountDetail.match === 'mismatch') {
    mismatches.push({
      field: 'amount',
      severity: 'high',
      detail: `Customer requested PKR ${submitted.amount} but the screenshot appears to show PKR ${extraction?.amount}.`
    });
  }
  const refDetail = details[2];
  if (refDetail.match === 'mismatch') {
    mismatches.push({
      field: 'transaction_reference',
      severity: 'medium',
      detail: `The reference on the screenshot ("${extraction?.transactionId}") differs from the submitted reference ("${submitted.trxRef}").`
    });
  }
  const senderDetail = details[1];
  if (senderDetail.match === 'mismatch') {
    mismatches.push({
      field: 'sender_name',
      severity: 'medium',
      detail: `The sender visible on the screenshot ("${extraction?.senderName}") does not match the submitted sender name ("${submitted.senderName}").`
    });
  }
  if (extraction?.status && !/complet|success|done|paid/i.test(extraction.status)) {
    indicators.push({
      code: 'transaction_not_completed',
      severity: 'high',
      detail: `The visible transaction status reads "${extraction.status}" — not a completed transfer.`
    });
  }
  if (extraction?.manipulationSuspected) {
    indicators.push({
      code: 'image_manipulation_suspected',
      severity: 'high',
      detail: `AI detected possible image manipulation: ${extraction.manipulationNotes ?? 'signs of editing visible'}. Admin must inspect the original file.`
    });
  }
  if (duplicates.transactionRefReused) {
    indicators.push({
      code: 'duplicate_transaction_reference',
      severity: 'high',
      detail: 'This transaction reference was already submitted before (rejected at submission).'
    });
  }
  if (duplicates.screenshotReusedBySameUser || duplicates.screenshotUsedByOtherUser) {
    indicators.push({
      code: 'reused_screenshot',
      severity: 'high',
      detail: duplicates.screenshotUsedByOtherUser
        ? 'This exact screenshot file was already uploaded under a DIFFERENT account.'
        : 'This exact screenshot file was already uploaded before by this account.'
    });
  }
  if (aiStatus === 'unavailable') {
    indicators.push({
      code: 'ai_not_configured',
      severity: 'low',
      detail: 'AI vision analysis is not configured on this deployment. All deterministic checks still ran; admin manual review is mandatory.'
    });
  }
  if (!extraction && aiStatus !== 'failed') {
    indicators.push({
      code: 'fields_not_machine_readable',
      severity: 'medium',
      detail: 'No on-screenshot details could be extracted automatically; compare the evidence manually field by field.'
    });
  }

  // 4) Risk level.
  let riskLevel: RiskLevel = 'low';
  if (indicators.some((i) => i.severity === 'high') || mismatches.some((m) => m.severity === 'high')) {
    riskLevel = 'high';
  } else if (mismatches.length > 0 || indicators.some((i) => i.severity === 'medium')) {
    riskLevel = 'medium';
  } else if (aiStatus === 'failed') {
    riskLevel = 'unknown';
  }

  return {
    aiStatus,
    report: {
      engine: aiStatus === 'analyzed' ? 'deterministic+ai' : 'deterministic-only',
      generatedAt: new Date().toISOString(),
      adminReviewRequired: true,
      disclaimer: AI_DISCLAIMER,
      verifiedDetails: details,
      mismatches,
      duplicateCheck: {
        transactionRefReused: duplicates.transactionRefReused,
        screenshotReused: duplicates.screenshotReusedBySameUser || duplicates.screenshotUsedByOtherUser,
        details: duplicates.details
      },
      fraudRiskIndicators: indicators,
      riskLevel,
      aiConfidence: extraction?.confidence ?? null,
      extraction
    }
  };
}

/** Convenience for logging/audit: never log the raw screenshot bytes. */
export function screenshotFingerprint(sha256: string): string {
  return crypto.createHash('sha256').update(sha256).digest('hex').slice(0, 16);
}
