import crypto from 'node:crypto';
import { config } from './config.js';

export const newId = (prefix) => `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 20)}`;
export const hash = (value) => crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, 32);
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function sameSecret(a, b) {
  const digest = (v) => crypto.createHash('sha256').update(String(v ?? '')).digest();
  return Boolean(b) && crypto.timingSafeEqual(digest(a), digest(b));
}

// --- secrets at rest -------------------------------------------------------
const cipherKey = () => crypto.createHash('sha256').update(`tms-key:${config.appSecret || 'local-dev-only'}`).digest();

export function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', cipherKey(), iv);
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

export function decrypt(blob) {
  const raw = Buffer.from(blob, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', cipherKey(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}

// --- India time --------------------------------------------------------------
const IST_MS = 5.5 * 3600e3;
const DAY_MS = 864e5;

export const istDate = (now, offset = 0) => new Date(now + IST_MS + offset * DAY_MS).toISOString().slice(0, 10);
export const istHour = (now) => new Date(now + IST_MS).getUTCHours();
export const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
export const dayOffset = (date, now) => Math.round((Date.parse(date) - Date.parse(istDate(now))) / DAY_MS);

// --- logging: structured, and masked as a last line of defence ----------------
export const maskDigits = (text) => String(text).replace(/\d(?:[\s-]?\d){4,}/g, '[NUMBER]');

export function log(event, fields = {}) {
  if (process.env.NODE_ENV === 'test') return;
  const safe = Object.fromEntries(
    Object.entries(fields).map(([k, v]) => [k, typeof v === 'string' && k !== 'awb' && k !== 'id' ? maskDigits(v) : v]),
  );
  console.log(JSON.stringify({ at: new Date().toISOString(), event, ...safe }));
}
