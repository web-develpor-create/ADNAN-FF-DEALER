/**
 * Server-side validation for chat payment-screenshot attachments.
 * Storage is PostgreSQL BYTEA (private), so there is no filesystem path at
 * all — `stored_name` is a server-generated random token used only for
 * Content-Disposition, never for file access. File type is verified by
 * magic bytes; client-provided name/content-type are never trusted.
 */
import crypto from 'node:crypto';
import { ACCEPTED_MIME_TYPES, detectImageMimeType } from './images';

export const MAX_CHAT_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB per payment screenshot
export const MIN_CHAT_ATTACHMENT_BYTES = 1024; // reject tiny invalid payloads
export const MAX_REQUEST_BYTES = 7 * 1024 * 1024; // multipart overhead margin; reject early

export interface ChatAttachmentValidation {
  ok: boolean;
  error?: string;
  mime?: string;
}

export function validateChatAttachment(buffer: Buffer): ChatAttachmentValidation {
  if (buffer.length > MAX_CHAT_ATTACHMENT_BYTES) {
    return { ok: false, error: 'Screenshot exceeds the 5 MB size limit' };
  }
  if (buffer.length < MIN_CHAT_ATTACHMENT_BYTES) {
    return { ok: false, error: 'The file is invalid or corrupted' };
  }
  const mime = detectImageMimeType(buffer);
  if (!mime || !(ACCEPTED_MIME_TYPES as readonly string[]).includes(mime)) {
    return { ok: false, error: 'Only JPG, JPEG, PNG or WebP screenshots are allowed' };
  }
  return { ok: true, mime };
}

/** Server-generated random filename — no user input is ever part of it. */
export function generateStoredName(mime: string): string {
  const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : 'webp';
  return `${crypto.randomBytes(24).toString('base64url')}.${ext}`;
}

/**
 * Display-only original filename: strip any path components (path-traversal
 * defense), allow a conservative charset, hard-cap length. If nothing safe
 * remains, fall back to a generic label.
 */
export function sanitizeOriginalName(name: string | undefined | null): string | null {
  if (!name) return null;
  const base = name.split(/[/\\]/).pop() ?? '';
  const cleaned = base.replace(/[^A-Za-z0-9._ -]/g, '_').replace(/\s+/g, ' ').trim();
  if (cleaned.length === 0 || cleaned === '.' || cleaned === '..') return null;
  return cleaned.slice(0, 120);
}

/** SHA-256 of the exact bytes stored, for auditability. */
export function sha256Hex(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}
