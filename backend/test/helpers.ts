import { openConversation, reply } from '../src/agent/agent.js';
import type { AgentConversation, AgentIo, Lang, Ndr, ReasonCode, Shipment, WriteAction, WriteResult } from '../src/agent/types.js';

export interface ChatOptions {
  reason?: ReasonCode;
  lang?: Lang;
  now?: number;
  brand?: string;
  shipment?: Partial<Shipment> | null;
  results?: Partial<Record<WriteAction, WriteResult[]>>;
  model?: AgentIo['askModel'];
}
export type Written = { action: WriteAction } & Record<string, string>;

export const WED = Date.parse('2026-12-23T04:00:00Z'); // Wed 23 Dec 2026, 09:30 IST
export const FRI = Date.parse('2026-12-25T04:00:00Z'); // the next Sunday is two days away

/** Plays a conversation against an in-memory TMS and returns everything that happened. */
export async function chat(turns: string[], { reason = 'CUSTOMER_NOT_REACHABLE', lang = 'en', now = WED, brand = 'Plum', shipment = null, results = {}, model }: ChatOptions = {}) {
  const ndr: Ndr = {
    ndr_id: 'NDR1',
    awb: 'DLVTEST1', brand, reason_code: reason, cod_amount: 899, items: [{ name: 'Kurta' }],
    customer: { name: 'Asha Rao', phone: '9000000000', preferred_language: lang },
    address: { line1: '108, Civil Lines', city: 'Mumbai', pincode: '400013' },
  };
  const conv: AgentConversation = { lang, status: 'active', mode: 'agent', state: { draft: {}, awaiting: null, misses: 0, notes: [] }, llm_usd: 0 };
  const writes: Written[] = [];
  const io: AgentIo = {
    askModel: model || (async () => null),
    write: async (action, body) => {
      const result: WriteResult = results[action]?.shift?.() || { ok: true, data: { payment_link: 'https://pay.example/x' } };
      if (!result.error) writes.push({ ...body, action });
      return result;
    },
    checkPincode: async (pin) => (!/^[1-9]\d{5}$/.test(pin) ? 'invalid' : pin === '999999' ? 'unserviceable' : 'ok'),
  };
  const opening = openConversation(conv, ndr, shipment as Shipment | null, now);
  const replies: string[] = [];
  for (const turn of turns) replies.push((await reply(conv, ndr, turn, io, now)).join('\n'));
  return { conv, ndr, writes, opening, replies, last: replies.at(-1) ?? '', io };
}
export const brief = (writes: Written[]) =>
  writes.map((w) => ({
    reattempt: `${w.date?.slice(8)} ${w.slot}`, address: `addr ${w.line1} | ${w.landmark} | ${w.pincode}`,
    'payment-mode': 'prepaid', rto: 'rto', 'opt-out': 'opt-out',
  })[w.action]).join(' + ');
