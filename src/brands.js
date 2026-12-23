// Per-brand settings (G2). Anything not listed falls back to DEFAULTS.
const DEFAULTS = {
  tone: 'friendly', // 'friendly' | 'formal'
  actions: ['reattempt', 'address', 'prepaid', 'rto'], // what the agent may do on its own
  languages: ['en', 'hi', 'hinglish', 'ta'],
  defaultLanguage: 'en',
};

const BRANDS = {
  Wakefit: { tone: 'formal' },
  'Lenskart Lite': { tone: 'formal' },
  'Bombay Shaving Co': { tone: 'formal' },
  Bewakoof: { defaultLanguage: 'hinglish' },
};

export const brandConfig = (brand) => ({ ...DEFAULTS, ...BRANDS[brand] });
export const allBrands = (names) => names.map((name) => ({ name, ...brandConfig(name) }));

/** The brand's nearest allowed language. */
export function allowedLanguage(brand, lang) {
  const { languages, defaultLanguage } = brandConfig(brand);
  if (languages.includes(lang)) return lang;
  if (lang === 'hi' && languages.includes('hinglish')) return 'hinglish';
  return defaultLanguage;
}
