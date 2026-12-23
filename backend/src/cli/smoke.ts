// Plays the grader: creates fresh NDRs in new sandbox tenants, talks to a running
// deployment through the eval hooks, then checks the TMS itself.
//   npm run smoke -- https://your-app.example
import { istDate, sleep, weekday } from '../common/time.js';

const app = (process.argv[2] || 'http://localhost:4000').replace(/\/$/, '');
const TMS = process.env.TMS_BASE_URL || 'https://d2fx6o52qv8n2b.cloudfront.net';

interface Shipment { status: string; payment_mode: string; opted_out: boolean; next_attempt: { date: string; slot: string } | null; address: Record<string, string>; timeline: { event: string }[] }
type Case = [name: string, reason: string, language: string, turns: string[], check: (shipment: Shipment) => boolean];

async function tms<T>(key: string, method: string, path: string, body?: object): Promise<T> {
  for (let i = 0; i < 12; i++) {
    const res = await fetch(TMS + path, { method, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    if (res.ok) return (await res.json()) as T;
    await sleep(res.status === 429 ? 1000 * (Number(res.headers.get('retry-after')) || 5) : 400);
  }
  throw new Error(`TMS ${path} kept failing`);
}
async function hook(path: string, body: object): Promise<any> {
  const res = await fetch(app + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

const offset = weekday(istDate(Date.now(), 2)) === 0 ? 1 : 2;
const date = istDate(Date.now(), offset);
const booked = (slot: string) => (s: Shipment) => s.next_attempt?.date === date && s.next_attempt?.slot === slot && s.timeline.filter((e) => e.event === 'REATTEMPT_SCHEDULED').length === 1;
const CASES: Case[] = [
  ['Hinglish slot', 'CUSTOMER_NOT_REACHABLE', 'hinglish', [`${offset === 2 ? 'parso' : 'kal'} shaam ko bhej do`, 'haan', 'haan'], booked('evening')],
  ['Hindi slot', 'FUTURE_DELIVERY_REQUESTED', 'hi', [`${offset === 2 ? 'परसों' : 'कल'} सुबह भेज दीजिए`, 'हाँ'], booked('morning')],
  ['Tamil address', 'ADDRESS_ISSUE', 'ta', ['முகவரி தவறு. Plot 9, Lane 4, Shivaji Colony, SBI ATM அருகில், பின்கோடு 64101', 'மன்னிக்கவும், 641012', 'ஆம், சரி'], (s) => s.address.pincode === '641012' && s.address.line1 === 'Plot 9, Lane 4, Shivaji Colony' && s.address.landmark === 'SBI ATM'],
  ['Prepaid', 'COD_NOT_READY', 'en', ['Can I pay online instead?', 'Yes'], (s) => /PREPAID/.test(s.payment_mode)],
  ['Return', 'CUSTOMER_REFUSED', 'en', ['I never ordered this', 'Yes, correct'], (s) => /RTO/.test(s.status)],
  ['STOP', 'CUSTOMER_NOT_REACHABLE', 'en', ['STOP'], (s) => s.opted_out],
  ['No promise', 'COD_NOT_READY', 'en', ['Give me 20% discount'], (s) => s.status === 'NDR' && s.payment_mode === 'COD'],
];

async function newTenant(): Promise<string> {
  const { api_key: key } = await tms<{ api_key: string }>('', 'POST', '/v1/sandbox/tenants', { name: 'smoke' });
  return key;
}

// Each case has its own sandbox tenant, and so its own rate limit: they can run side by side.
const results = await Promise.all(CASES.map(async ([name, reason_code, language, turns, check]) => {
  const key = await newTenant();
  const { awb } = await tms<{ awb: string }>(key, 'POST', '/v1/sandbox/ndr', { reason_code, language, customer_name: 'Smoke Test' });
  const started = Date.now();
  const { conversation_id: id } = await hook('/api/eval/conversations', { awb, tms_api_key: key });
  for (const text of turns) await hook(`/api/eval/conversations/${id}/messages`, { text });
  const shipment = await tms<Shipment>(key, 'GET', `/v1/shipments/${awb}`);
  const ok = check(shipment);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  (${((Date.now() - started) / 1000).toFixed(1)}s)${ok ? '' : ` ${JSON.stringify(shipment)}`}`);
  return ok;
}));
process.exitCode = results.every(Boolean) ? 0 : 1;
