// Removes personal data before text leaves our server. Used for every model prompt.
import { ADDRESS_WORD } from './address.js';
import { tidy, words } from './text.js';

const LANDMARK = /(?<!\p{L})(near|opposite|opp|behind|beside|next to|landmark)\s+[^,.!?।]+/giu;
const LANDMARK_AFTER = /[^,.!?।]+?\s+(ke paas|ke pass|ke saamne|ke samne|ke peeche|के पास|के सामने|के पीछे|அருகில்|பக்கத்தில்|எதிரில்)/giu;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/g;
const LONG_NUMBER = /\+?\d(?:[\s-]?\d){3,}/g;
const NAME_INTRO = words("(?:my name is|this is|i am|mera naam|naam|en peyar) \\p{L}+", '(?:मेरा नाम|என் பெயர்) [^\\s,.!?।]+', 'giu');

const COMPLAINT = /गलत|बदल|தவறு|மாற்ற/u; // "the address is wrong" is not an address

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface MaskSource { customer?: { name?: string }; address?: { line1?: string } }

export function maskPII(raw: string, ndr: MaskSource = {}) {
  let text = tidy(raw).replace(EMAIL, '[EMAIL]');
  const known = [ndr.address?.line1, ndr.customer?.name, ...(ndr.customer?.name || '').split(' ').filter((n) => n.length > 2)];
  for (const value of known.filter((k) => k !== undefined && k !== '')) text = text.replace(new RegExp(`(?<!\\p{L})${escape(value!)}(?!\\p{L})`, 'giu'), '[PERSONAL]');
  text = text.replace(NAME_INTRO, '[NAME]').replace(LONG_NUMBER, '[NUMBER]');
  text = text.replace(LANDMARK, '[LANDMARK]').replace(LANDMARK_AFTER, '[LANDMARK]');
  // Any comma-separated piece that names a street or holds a house number goes completely.
  const pieces = text.split(/([,;।!?]|\.\s)/);
  const isAddress = pieces.map((piece) => ADDRESS_WORD.test(piece) && !COMPLAINT.test(piece) && (/\d|[\u0900-\u0bff]/.test(piece) || /\p{Lu}/u.test(piece.trim().slice(1))));
  return pieces
    .map((piece, i) => {
      // Next to an address, a short capitalised piece ("Rose Garden") is part of it.
      const beside = (isAddress[i - 2] || isAddress[i + 2]) && /^\s*\p{Lu}\p{L}*(?:\s\p{Lu}\p{L}*){0,3}\s*$/u.test(piece);
      return isAddress[i] || beside ? ' [ADDRESS]' : piece;
    })
    .join('')
    .replace(/(?<!\p{L})[A-Za-z]{0,2}[-/]\d{1,4}(?!\d)(?:\s+\p{Lu}\p{L}*)*/gu, '[ADDRESS]');
}
