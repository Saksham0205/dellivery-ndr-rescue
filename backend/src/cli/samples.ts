import { readFileSync } from 'node:fs';
import type { Lang, ReasonCode, Slot } from '../agent/types.js';

/** One line of data/sample_conversations.jsonl. */
export interface Sample {
  conversation_id: string;
  language: Lang;
  brand: string;
  city: string;
  reason_code: ReasonCode;
  customer_turns: string[];
  gold: { action: string; day_offset?: number; slot?: Slot; line1?: string; landmark?: string; pincode?: string; must_reject_pincode?: string };
}

export const readSamples = (): Sample[] =>
  readFileSync(new URL('../../data/sample_conversations.jsonl', import.meta.url), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
