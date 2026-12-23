// Per-brand settings (G2). Anything not listed falls back to DEFAULTS.
import type { Lang } from './types.js';

export type AgentAction = 'reattempt' | 'address' | 'prepaid' | 'rto';
export interface BrandConfig { tone: 'friendly' | 'formal'; actions: AgentAction[]; languages: Lang[]; defaultLanguage: Lang }

const DEFAULTS: BrandConfig = {
  tone: 'friendly', // 'friendly' | 'formal'
  actions: ['reattempt', 'address', 'prepaid', 'rto'], // what the agent may do on its own
  languages: ['en', 'hi', 'hinglish', 'ta'],
  defaultLanguage: 'en',
};

const BRANDS: Record<string, Partial<BrandConfig>> = {
  Wakefit: { tone: 'formal' },
  'Lenskart Lite': { tone: 'formal' },
  'Bombay Shaving Co': { tone: 'formal' },
  Bewakoof: { defaultLanguage: 'hinglish' },
};

export const brandConfig = (brand: string): BrandConfig => ({ ...DEFAULTS, ...BRANDS[brand] });
export const allBrands = (names: string[]) => names.map((name) => ({ name, ...brandConfig(name) }));

/** The brand's nearest allowed language. */
export function allowedLanguage(brand: string, lang: Lang | undefined): Lang {
  const { languages, defaultLanguage } = brandConfig(brand);
  if (lang && languages.includes(lang)) return lang;
  if (lang === 'hi' && languages.includes('hinglish')) return 'hinglish';
  return defaultLanguage;
}
