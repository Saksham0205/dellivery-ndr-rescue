// Text helpers shared by the understanding code.
const INDIC_ZERO = [0x0966, 0x0be6]; // Devanagari, Tamil

/** Same words, one spelling: ASCII digits, no nukta dots, straight quotes. */
export function tidy(text: string) {
  return String(text)
    .normalize('NFD').replace(/\u093c/g, '').normalize('NFC')
    .replace(/[\u0966-\u096f\u0be6-\u0bef]/g, (d) => {
      const zero = INDIC_ZERO.find((z) => d.charCodeAt(0) >= z && d.charCodeAt(0) < z + 10)!;
      return String(d.charCodeAt(0) - zero);
    })
    .replace(/[‘’`]/g, "'").replace(/[“”]/g, '"').replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/(?<![.,;:!?।\s])[ \t]*[\r\n]+/g, ', ') // an address typed over several lines
    .replace(/\s+/g, ' ').trim();
}

/** Builds one regex from Latin words (matched as whole words) and Indic stems. */
export function words(latin: string, indic = '', flags = 'iu') {
  const parts: string[] = [];
  if (latin) parts.push(`(?<![\\p{L}\\p{N}])(?:${latin})(?![\\p{L}\\p{N}])`);
  if (indic) parts.push(`(?:${indic})`);
  return new RegExp(parts.join('|'), flags);
}
