/**
 * Server-side image validation.
 * Uploaded screenshots are stored securely inside PostgreSQL (BYTEA) and
 * served exclusively through /api/images/[id]. File type is verified by
 * magic bytes — never by client-provided file name or content type.
 */
import crypto from 'node:crypto';


export const ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB hard limit per image
export const MAX_IMAGES_PER_LISTING = 6;
export const MIN_IMAGE_BYTES = 1024; // reject tiny invalid payloads

export function detectImageMimeType(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

export interface ImageValidationResult {
  ok: boolean;
  error?: string;
  mime?: string;
}

export function validateUploadedImage(buffer: Buffer): ImageValidationResult {
  if (buffer.length > MAX_IMAGE_BYTES) {
    return { ok: false, error: 'An image exceeds the 4 MB size limit' };
  }
  if (buffer.length < MIN_IMAGE_BYTES) {
    return { ok: false, error: 'An image file is invalid or corrupted' };
  }
  const mime = detectImageMimeType(buffer);
  if (!mime || !(ACCEPTED_MIME_TYPES as readonly string[]).includes(mime)) {
    return {
      ok: false,
      error: 'Only JPG, PNG or WebP images are allowed'
    };
  }
  return { ok: true, mime };
}

export function generatePublicListingId(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no confusing chars
  let id = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    id += alphabet[bytes[i] % alphabet.length];
  }
  return `FF-${id}`;
}
