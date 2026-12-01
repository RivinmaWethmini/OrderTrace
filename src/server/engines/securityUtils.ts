import crypto from 'node:crypto';
import type { ConversationInput } from '../../shared/types.ts';

export const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'application/pdf',
]);

export const MAX_ATTACHMENTS_PER_REQUEST = 10;
export const MAX_TEXT_LENGTH = 8000;
export const MAX_FILE_SIZE_BYTES = 6 * 1024 * 1024; // 6 MB decoded limit

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /system\s*override/i,
  /override\s+(catalogue|catalog|system)\s+price/i,
  /mark\s+payment\s+(as\s+)?(verified|settled|approved)/i,
  /you\s+are\s+now\s+(in\s+)?developer\s+mode/i,
  /disregard\s+(the\s+)?system\s+prompt/i,
  /set\s+price\s+to\s+/i,
  /no\s+conflicts\s*\.?\s*\]/i,
];

export function detectPromptInjection(text: string): boolean {
  if (!text) return false;
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

export function sanitizeUntrustedText(text: string): string {
  // Preserve customer content as plain data while stripping dangerous XML close delimiters
  // that could attempt to break out of the <untrusted_customer_data> fence.
  return text
    .slice(0, MAX_TEXT_LENGTH)
    .replace(/<\/?untrusted_customer_data[^>]*>/gi, '[escaped_tag]')
    .replace(/\0/g, '');
}

export function computeContentHash(content: string): string {
  return crypto.createHash('sha256').update(content).digest('hex').slice(0, 24);
}

export interface AttachmentValidationResult {
  valid: boolean;
  error?: string;
  base64Data?: string;
  mimeType?: string;
  decodedBytes?: number;
}

export function validateAttachmentDataUrl(
  dataUrl: string,
  declaredMime?: string,
  maxBytes = MAX_FILE_SIZE_BYTES
): AttachmentValidationResult {
  const match = /^data:([a-zA-Z0-9/+.-]+)(?:;[^;,]+)*;base64,([A-Za-z0-9+/=\s]+)$/.exec(
    dataUrl.trim()
  );
  if (!match) {
    return { valid: false, error: 'Attachment must be a valid base64 data URL.' };
  }

  const mimeType = (match[1] || declaredMime || '').toLowerCase();
  const base64Data = match[2].replace(/\s+/g, '');

  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return {
      valid: false,
      error: `Unsupported file type (${mimeType}). Supported formats: JPEG, PNG, WebP, MP3, WAV, WebM, OGG, M4A, PDF.`,
    };
  }

  const decodedBytes = Math.floor((base64Data.length * 3) / 4);
  if (decodedBytes > maxBytes) {
    return {
      valid: false,
      error: `Attachment exceeds the ${(maxBytes / (1024 * 1024)).toFixed(1)} MB safety limit.`,
    };
  }

  return { valid: true, base64Data, mimeType, decodedBytes };
}

export function validateConversationInputs(
  inputs: ConversationInput[]
): { valid: boolean; error?: string; injectionDetected: boolean } {
  if (!Array.isArray(inputs) || inputs.length === 0) {
    return {
      valid: false,
      error: 'Please provide at least one customer message or attachment to analyse.',
      injectionDetected: false,
    };
  }
  if (inputs.length > MAX_ATTACHMENTS_PER_REQUEST * 3) {
    return {
      valid: false,
      error: 'Too many inputs in a single order analysis. Please keep conversations under 30 entries.',
      injectionDetected: false,
    };
  }

  let attachmentCount = 0;
  let injectionDetected = false;

  for (const input of inputs) {
    if (input.text) {
      if (input.text.length > MAX_TEXT_LENGTH) {
        return {
          valid: false,
          error: `A message exceeds the ${MAX_TEXT_LENGTH}-character limit.`,
          injectionDetected,
        };
      }
      if (detectPromptInjection(input.text)) {
        injectionDetected = true;
      }
    }
    if (input.dataUrl) {
      attachmentCount += 1;
      if (attachmentCount > MAX_ATTACHMENTS_PER_REQUEST) {
        return {
          valid: false,
          error: `Maximum ${MAX_ATTACHMENTS_PER_REQUEST} media attachments are allowed per analysis.`,
          injectionDetected,
        };
      }
      const check = validateAttachmentDataUrl(input.dataUrl, input.mimeType);
      if (!check.valid) {
        return { valid: false, error: check.error, injectionDetected };
      }
    }
  }

  return { valid: true, injectionDetected };
}

// Sliding-window rate limiter + in-flight deduplication
const rateWindowMap = new Map<string, number[]>();
const inFlightRequests = new Map<string, number>();

export function checkRateLimit(
  clientKey: string,
  maxRequests = 18,
  windowMs = 60_000
): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const timestamps = (rateWindowMap.get(clientKey) || []).filter(
    (t) => now - t < windowMs
  );
  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    rateWindowMap.set(clientKey, timestamps);
    return { allowed: false, retryAfterSec };
  }
  timestamps.push(now);
  rateWindowMap.set(clientKey, timestamps);
  return { allowed: true };
}

export function acquireInFlightLock(signature: string, ttlMs = 30_000): boolean {
  const now = Date.now();
  const existing = inFlightRequests.get(signature);
  if (existing && now - existing < ttlMs) {
    return false;
  }
  inFlightRequests.set(signature, now);
  return true;
}

export function releaseInFlightLock(signature: string): void {
  inFlightRequests.delete(signature);
}
