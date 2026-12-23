import crypto from 'node:crypto';
import { config } from '../config/config.js';

export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 20)}`;
export const hash = (value: string) => crypto.createHash('sha256').update(value).digest('hex').slice(0, 32);

/** Compares two secrets in constant time. An empty expected secret never matches. */
export function sameSecret(given: unknown, expected: string) {
  const digest = (v: unknown) => crypto.createHash('sha256').update(String(v ?? '')).digest();
  return Boolean(expected) && crypto.timingSafeEqual(digest(given), digest(expected));
}

// TMS keys are encrypted before they are stored.
const cipherKey = () => crypto.createHash('sha256').update(`tms-key:${config.appSecret || 'local-dev-only'}`).digest();

export function encrypt(text: string) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', cipherKey(), iv);
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

export function decrypt(blob: string) {
  const raw = Buffer.from(blob, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', cipherKey(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}
