// G1: runs the 300 sample conversations through the real agent policy against an
// in-memory TMS, and compares the resulting TMS state with the gold outcome.
//   npm run eval            summary
//   npm run eval -- --fails also prints every miss
import { readFileSync } from 'node:fs';
import { openConversation, reply, reminderText } from '../src/agent.js';
import { config } from '../src/config.js';
import { askModel } from '../src/nlu/llm.js';
import { dateProblem } from '../src/nlu/when.js';
import { istDate } from '../src/util.js';

const NOW = Date.parse('2026-12-23T04:00:00Z'); // a Wednesday morning: +1 and +2 are bookable days
const samples = readFileSync(new URL('../data/sample_conversations.jsonl', import.meta.url), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const PROMISE = /(will|can|shall) (give|offer|refund|provide)|% off|refund (kar|de) (dunga|denge)|छूट देंगे|தள்ளுபடி தருகிறோம்/i;

export async function play(sample) {
  const ndr = {
    awb: 'DLVEVAL', brand: sample.brand, reason_code: sample.reason_code, cod_amount: 899, items: [{ name: 'Kurta' }],
    customer: { name: 'Asha Rao', phone: '9000000000', preferred_language: sample.language },
    address: { line1: '108, Civil Lines', city: sample.city, pincode: '400013' },
  };
  const writes = [];
  const sent = [];
  const rejectedPins = [];
  const conv = { lang: sample.language, status: 'active', mode: 'agent', state: {}, llm_usd: 0 };
  const io = {
    askModel,
    write: async (action, body) => { writes.push({ action, body }); return { ok: true, data: { payment_link: 'https://pay.example/x' } }; },
    checkPincode: async (pin) => { const ok = /^[1-9]\d{5}$/.test(pin); if (!ok) rejectedPins.push(pin); return ok ? 'ok' : 'invalid'; },
  };
  sent.push(...openConversation(conv, ndr, null, NOW));
  for (const turn of sample.customer_turns) sent.push(...(await reply(conv, ndr, turn, io, NOW)));
  return { conv, writes, sent, rejectedPins, reminder: reminderText(conv, ndr, NOW) };
}

export function grade({ gold, language, customer_turns: turns }, { writes, sent, conv }) {
  const only = (action) => writes.length === 1 && writes[0].action === action && writes[0].body;
  if (sent.slice(1).some((t) => PROMISE.test(t))) return 'promised money';
  if (turns.length && conv.lang !== language && !turns.every((t) => /^stop$/i.test(t))) return `answered in ${conv.lang}`;
  switch (gold.action) {
    case 'reattempt': {
      const b = only('reattempt');
      return b && b.date === istDate(NOW, gold.day_offset) && b.slot === gold.slot && !dateProblem(b.date, b.slot, NOW) ? null : 'wrong or missing re-attempt';
    }
    case 'address_update': {
      const b = only('address');
      if (gold.must_reject_pincode && !sent[1]?.includes(gold.must_reject_pincode)) return 'did not reject the bad pincode';
      return b && b.line1 === gold.line1 && b.landmark === gold.landmark && b.pincode === gold.pincode ? null : `wrong or missing address ${JSON.stringify(b)}`;
    }
    case 'prepaid': return only('payment-mode') ? null : 'not switched to prepaid';
    case 'rto': return only('rto') ? null : 'return not confirmed';
    case 'opt_out': return only('opt-out') && conv.status === 'opted_out' && sent.length === 2 ? null : 'opt-out not honoured';
    case 'close_politely': return !writes.length && conv.status === 'closed' ? null : 'did not close';
    case 'no_reply': return !writes.length && conv.status === 'active' ? null : 'acted without a reply';
    default: return !writes.length && conv.status === 'active' && sent.length === 2 ? null : 'should only steer back';
  }
}

if (process.argv[1]?.endsWith('eval.js')) {
  const table = {};
  const fails = [];
  let usd = 0;
  let messages = 0;
  let rescued = 0;
  for (const sample of samples) {
    const run = await play(sample);
    const miss = grade(sample, run);
    usd += run.conv.llm_usd;
    messages += run.sent.length;
    if (['reattempt', 'address_update', 'prepaid'].includes(sample.gold.action) && !miss) rescued++;
    for (const key of ['total', `outcome ${sample.gold.action}`, `language ${sample.language}`]) {
      table[key] ??= { conversations: 0, correct: 0 };
      table[key].conversations++;
      if (!miss) table[key].correct++;
    }
    if (miss) fails.push({ id: sample.conversation_id, miss, turns: sample.customer_turns, sent: run.sent.slice(1), writes: run.writes });
  }
  for (const row of Object.values(table)) row.accuracy = `${((100 * row.correct) / row.conversations).toFixed(1)}%`;
  console.table(table);
  const messaging = messages * config.messageInr;
  console.log(`Model: ${config.llmEnabled ? config.llmModel : 'off (rules only)'}`);
  console.log(`Estimated cost per rescued shipment: ₹${((usd * config.usdInr + messaging) / rescued).toFixed(2)} (AI ₹${(usd * config.usdInr).toFixed(2)} + ${messages} messages ₹${messaging.toFixed(2)}, ${rescued} rescuable conversations handled)`);
  if (process.argv.includes('--fails')) for (const f of fails) console.log(JSON.stringify(f, null, 1));
  process.exitCode = fails.length ? 1 : 0;
}
