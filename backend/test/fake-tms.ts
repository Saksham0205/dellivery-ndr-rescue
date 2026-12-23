// A small copy of the TMS sandbox, including the ways it misbehaves.
import http from 'node:http';
import type { AddressInfo } from 'node:net';

type Fault = 'drop' | 'garbled' | '500' | '429';
type Answer = [status: number, body: any];
interface Stored { ndr: any; ship: any; timeline: string[] }

export async function startFakeTms() {
  const shipments = new Map<string, Stored>();
  const replies = new Map<string, Answer>(); // idempotency key -> first response
  const state: { faults: { kind: Fault; writesOnly?: boolean }[]; calls: { method?: string; path: string; key?: string }[]; down: boolean } = { faults: [], calls: [], down: false };

  const add = (awb: string, over: object = {}) => shipments.set(awb, {
    ndr: {
      ndr_id: `NDR-${awb}`, awb, brand: 'Plum', reason_code: 'CUSTOMER_NOT_REACHABLE', courier_remark: 'No answer', attempt_no: 1,
      attempted_at: new Date().toISOString(), payment_mode: 'COD', cod_amount: 899, items: [{ name: 'Kurta' }], status: 'open',
      customer: { name: 'Asha Rao', phone: `98${String(shipments.size).padStart(8, '0')}`, preferred_language: 'en' },
      address: { line1: '108, Civil Lines', city: 'Mumbai', pincode: '400013' }, ...over,
    },
    ship: { awb, status: 'NDR', next_attempt: null, payment_mode: 'COD', payment_link: null, opted_out: false, address: { line1: '108, Civil Lines', city: 'Mumbai', pincode: '400013' } },
    timeline: [],
  });

  function write(record: Stored, action: string, body: any): Answer {
    const { ship, timeline } = record;
    if (action === 'reattempt') {
      if (ship.opted_out) return [409, { error: { code: 'OPTED_OUT', message: 'opted out' } }];
      Object.assign(ship, { status: 'REATTEMPT_SCHEDULED', next_attempt: { date: body.date, slot: body.slot } });
    } else if (action === 'address') {
      if (body.pincode === '999999') return [422, { error: { code: 'NOT_SERVICEABLE', message: 'no' } }];
      ship.address = body;
    } else if (action === 'payment-mode') Object.assign(ship, { payment_mode: 'PREPAID_PENDING', payment_link: `https://pay.example/${ship.awb}` });
    else if (action === 'rto') Object.assign(ship, { status: 'RTO_CONFIRMED', next_attempt: null });
    else if (action === 'opt-out') ship.opted_out = true;
    timeline.push(action);
    return [200, structuredClone(ship)];
  }

  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const url = new URL(req.url!, 'http://x');
    const key = req.headers['idempotency-key'] as string | undefined;
    state.calls.push({ method: req.method, path: url.pathname, key });
    const send = (status: number, body: unknown, headers = {}) => res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(body));

    if (state.down) return send(500, { error: { code: 'INTERNAL' } });
    const isWrite = req.method === 'POST';
    const index = state.faults.findIndex((f) => !f.writesOnly || isWrite);
    const fault = index >= 0 ? state.faults.splice(index, 1)[0].kind : null;
    if (fault === '500') return send(500, { error: { code: 'INTERNAL' } });
    if (fault === '429') return send(429, { error: { code: 'RATE_LIMITED' } }, { 'retry-after': '1' });

    const [, , kind, awb, action] = url.pathname.split('/');
    let status = 200;
    let body: any;
    if (kind === 'ndr' && url.searchParams.get('awb')) body = { data: [shipments.get(url.searchParams.get('awb')!)?.ndr].filter(Boolean), next_page: null };
    else if (kind === 'ndr') {
      const page = Number(url.searchParams.get('page'));
      const all = [...shipments.values()].map((s) => s.ndr);
      body = { data: all.slice((page - 1) * 50, page * 50), page, total: all.length, next_page: page * 50 < all.length ? page + 1 : null };
    } else if (kind === 'pincodes') body = { valid: /^\d{6}$/.test(awb), serviceable: /^\d{6}$/.test(awb) && awb !== '999999' };
    else if (!shipments.has(awb)) [status, body] = [404, { error: { code: 'NOT_FOUND', message: 'No such shipment' } }];
    else if (!isWrite) body = { ...shipments.get(awb)!.ship, timeline: shipments.get(awb)!.timeline };
    else {
      if (!key || !replies.has(key)) {
        const result = write(shipments.get(awb)!, action, JSON.parse(raw));
        if (key) replies.set(key, result);
        [status, body] = result;
      } else [status, body] = replies.get(key)!;
      if (fault === 'drop') return res.destroy(); // applied, but the answer is lost
      if (fault === 'garbled') return res.writeHead(502).end('<html>Bad gateway</html>');
    }
    send(status, body);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, add, state,
    ship: (awb: string) => shipments.get(awb)!.ship, timeline: (awb: string) => shipments.get(awb)!.timeline,
    fail: (...kinds: Fault[]) => state.faults.push(...kinds.map((kind) => ({ kind }))),
    failWrites: (...kinds: Fault[]) => state.faults.push(...kinds.map((kind) => ({ kind, writesOnly: true }))),
    close: () => server.close(),
  };
}
