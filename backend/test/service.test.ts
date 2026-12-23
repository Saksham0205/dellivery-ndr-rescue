// End to end over HTTP: our API, a real (embedded) Postgres, and a misbehaving TMS.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { startFakeTms } from './fake-tms.js';

const tms = await startFakeTms();
Object.assign(process.env, {
  NODE_ENV: 'test', LOCAL_DB_PATH: 'memory', DATABASE_URL: process.env.TEST_DATABASE_URL || '', TMS_BASE_URL: tms.url, TMS_API_KEY: 'pilot-key', APP_SECRET: 'test-secret',
  CONSOLE_PASSWORD: 'pw', CRON_SECRET: 'cron', WEBHOOK_TOKEN: 'hook', EVAL_HOOKS: '1', TMS_DEADLINE_MS: '4000', TMS_TIMEOUT_MS: '1000',
  TMS_RATE_LIMIT: '1000', TMS_BACKGROUND_LIMIT: '1000', AUTO_OUTREACH: '1', OUTREACH_START_HOUR: '0', OUTREACH_END_HOUR: '24', LLM_ENABLED: '0', RUN_JOBS: '0',
});
// Imported after the settings above, because config is read once at start.
const { createApp } = await import('../src/create-app.js');
const { DatabaseService } = await import('../src/database/database.service.js');
const { istDate, weekday } = await import('../src/common/time.js');
const { RateLimitService } = await import('../src/tms/rate-limit.service.js');

const app = await createApp();
const db = app.get(DatabaseService);
let base: string;
let cookie: string | undefined;
before(async () => {
  await app.listen(0, '127.0.0.1');
  base = (await app.getUrl()).replace('[::1]', '127.0.0.1');
});
after(async () => { await app.close(); tms.close(); });
beforeEach(() => { tms.state.faults.length = 0; tms.state.down = false; tms.state.calls.length = 0; });

async function call(method: string, path: string, body?: object, headers: Record<string, string> = {}): Promise<{ status: number; headers: Headers; body: any }> {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', cookie: cookie || '', ...headers }, body: body && JSON.stringify(body) });
  return { status: res.status, headers: res.headers, body: await res.json() };
}
const start = async (awb: string) => (await call('POST', '/api/eval/conversations', { awb, tms_api_key: 'grader-key' })).body;
const say = async (id: string, text: string): Promise<string> => (await call('POST', `/api/eval/conversations/${id}/messages`, { text })).body.messages.map((m: { text: string }) => m.text).join('\n');
const tick = () => call('POST', '/api/tick', undefined, { authorization: 'Bearer cron' });
const login = async () => { cookie = (await call('POST', '/api/login', { user: 'ops', password: 'pw' })).headers.get('set-cookie')!.split(';')[0]; };
// The next bookable day by name, so these tests pass on any day of the week.
const offset = weekday(istDate(Date.now(), 1)) === 0 ? 2 : 1;
const dayText = offset === 1 ? 'tomorrow' : 'day after tomorrow';
const day = istDate(Date.now(), offset);

test('eval hook follows the contract and writes to the TMS', async () => {
  tms.add('A1');
  const conv = await start('A1');
  assert.ok(conv.conversation_id);
  assert.equal(typeof conv.messages[0].text, 'string');
  assert.match(await say(conv.conversation_id, `${dayText} evening`), /confirm/i);
  assert.deepEqual(tms.timeline('A1'), [], 'nothing is written before the customer confirms');
  assert.match(await say(conv.conversation_id, 'yes'), /Done/);
  assert.deepEqual(tms.ship('A1').next_attempt, { date: day, slot: 'evening' });
});

for (const kind of ['drop', 'garbled', '500', '429'] as const) {
  test(`a write that meets "${kind}" is applied exactly once`, async () => {
    const awb = `F-${kind}`;
    tms.add(awb);
    const { conversation_id: id } = await start(awb);
    await say(id, `${dayText} morning`);
    tms.failWrites(kind, kind);
    assert.match(await say(id, 'yes'), /Done/);
    assert.deepEqual(tms.timeline(awb), ['reattempt']);
    const keys = new Set(tms.state.calls.filter((c) => c.path.endsWith('/reattempt')).map((c) => c.key));
    assert.equal(keys.size, 1, 'every retry reuses one idempotency key');
  });
}

test('changing back to an earlier slot is a new booking, not a replay of the old answer', async () => {
  tms.add('ABA');
  const { conversation_id: id } = await start('ABA');
  for (const t of [`${dayText} morning`, 'yes', 'make it evening', 'yes', 'make it morning', 'yes']) await say(id, t);
  assert.equal(tms.ship('ABA').next_attempt.slot, 'morning');
  assert.equal(tms.timeline('ABA').length, 3);
});

test('double taps and parallel messages book once', async () => {
  tms.add('P1');
  const { conversation_id: id } = await start('P1');
  await say(id, `${dayText} morning`);
  await Promise.all([say(id, 'yes'), say(id, 'yes'), say(id, 'YES')]);
  assert.deepEqual(tms.timeline('P1'), ['reattempt']);
});

test('starting twice, even at once, greets once', async () => {
  tms.add('S1');
  const [a, b] = await Promise.all([start('S1'), start('S1')]);
  assert.equal(a.conversation_id, b.conversation_id);
  assert.deepEqual(a.messages, b.messages);
  assert.equal((await db.one(`select count(*)::int as n from events where conversation_id=$1 and type='message'`, [a.conversation_id]))!.n, 1);
});

test('a long outage: the customer is told the truth and the write finishes later, once', async () => {
  tms.add('O1');
  const { conversation_id: id } = await start('O1');
  await say(id, `${dayText} morning`);
  tms.state.down = true;
  assert.match(await say(id, 'yes'), /saved this.*slow/i);
  tms.state.down = false;
  assert.equal((await tick()).body.writes, 1);
  await tick();
  assert.deepEqual(tms.timeline('O1'), ['reattempt']);
  const last = await db.one(`select detail->>'text' as text from events where conversation_id=$1 and type='message' order by id desc limit 1`, [id]);
  assert.match(last!.text, /Done/);
});

test('STOP reaches the TMS, survives an outage, and silences everything after it', async () => {
  tms.add('X1');
  const { conversation_id: id } = await start('X1');
  tms.state.down = true;
  assert.match(await say(id, 'STOP'), /opted out/i);
  assert.equal(await say(id, `${dayText} morning`), '');
  assert.equal(await say(id, 'yes'), '');
  tms.state.down = false;
  await tick();
  assert.equal(tms.ship('X1').opted_out, true);
  assert.deepEqual(tms.timeline('X1'), ['opt-out']);
  assert.deepEqual((await start('X1')).messages, [], 'a new conversation may not message them either');
});

test('unserviceable pincode is refused before any address is written', async () => {
  tms.add('AD', { reason_code: 'ADDRESS_ISSUE' });
  const { conversation_id: id } = await start('AD');
  assert.match(await say(id, 'Flat 9, Shanti Apartments, near SBI ATM, 999999'), /999999/);
  assert.deepEqual(tms.timeline('AD'), []);
  await say(id, '400021');
  await say(id, 'yes');
  assert.deepEqual(tms.ship('AD').address, { line1: 'Flat 9, Shanti Apartments', landmark: 'SBI ATM', city: 'Mumbai', pincode: '400021' });
});

test('a TMS key saved under another APP_SECRET is replaced, not kept', async () => {
  tms.add('SECRET1');
  await start('SECRET1');
  await db.query(`update tenants set key_enc = 'written-with-another-secret'`);
  tms.add('SECRET2');
  assert.ok((await start('SECRET2')).conversation_id);
});

test('bad input gets clear errors', async () => {
  assert.equal((await call('POST', '/api/eval/conversations', { awb: 'NOPE', tms_api_key: 'grader-key' })).status, 404);
  assert.equal((await call('POST', '/api/eval/conversations', {})).status, 400);
  assert.deepEqual((await call('POST', '/api/eval/conversations/none/messages', { text: 5 })).body, { error: 'text must be a string' });
  assert.equal((await call('POST', '/api/eval/conversations/none/messages', { text: 'hi' })).status, 404);
  assert.equal((await call('GET', '/api/ops/metrics', undefined, { cookie: '' })).status, 401);
  assert.equal((await call('POST', '/api/tick')).status, 401);
  assert.deepEqual((await call('GET', '/ping')).body, { ok: true });
  assert.equal((await call('POST', '/api/login', { user: 'ops', password: 'no' })).status, 401);
});

test('polling pages through every NDR; webhook adds one; the reminder is sent once, then the desk takes it', async () => {
  for (let i = 0; i < 120; i++) tms.add(`N${i}`);
  const first = (await tick()).body;
  assert.ok(first.synced >= 120, JSON.stringify(first));
  assert.equal(first.contacted, 14);
  tms.add('W1');
  assert.equal((await call('POST', '/api/webhooks/tms?token=hook', { event: 'ndr.created', awb: 'W1' })).body.ok, true);
  assert.equal((await call('POST', '/api/webhooks/tms?token=bad', { awb: 'W1' })).status, 401);

  const age = () => db.query(`update conversations set last_agent_at = now() - interval '3 hours' where source='pilot'`);
  await db.query(`update conversations set status='closed' where source='pilot' and awb <> (select min(awb) from conversations where source='pilot' and status='active')`);
  const { id } = (await db.one(`select id from conversations where source='pilot' and status='active'`))!;
  const messages = async () => (await db.one(`select count(*)::int as n from events where conversation_id=$1 and type='message'`, [id]))!.n;
  await age();
  assert.equal((await tick()).body.reminders, 1);
  assert.equal((await tick()).body.reminders, 0);
  assert.equal(await messages(), 2);
  await age();
  assert.equal((await tick()).body.handoffs, 1);
  assert.equal((await db.one('select status from conversations where id=$1', [id]))!.status, 'needs_human');
  assert.equal(await messages(), 2, 'one reminder only');
});

test('a new failure behind a long list is found and messaged in the next run; old ones are left to the desk', async () => {
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
  for (let i = 0; i < 400; i++) tms.add(`B${i}`, { attempted_at: hoursAgo(48) });
  await db.query(`update conversations set status='closed'`);
  while ((await tick()).body.contacted); // clear what earlier tests left waiting
  tms.add('LATE', { attempted_at: hoursAgo(2) });
  tms.add('FRESH');
  tms.state.calls.length = 0;
  assert.equal((await tick()).body.contacted, 2);
  assert.equal(tms.state.calls.filter((c) => c.path.startsWith('/v1/shipments/')).length, 2, 'one call per first message');
  const order = await db.query<{ awb: string }>(`select awb from conversations where awb in ('LATE','FRESH') order by first_contact_at`);
  assert.deepEqual(order.map((r) => r.awb), ['FRESH', 'LATE'], 'those still inside 30 minutes go first');
  assert.equal((await db.one(`select count(*)::int as n from conversations where awb like 'B%'`))!.n, 0);
  await login();
  const { on_time_pct: onTime } = (await call('GET', '/api/ops/metrics')).body;
  assert.ok(onTime > 0 && onTime <= 100, String(onTime));
});

test('desk takeover silences the agent, the desk can book, and STOP still works', async () => {
  await login();
  tms.add('T1');
  await call('POST', '/api/webhooks/tms?token=hook', { awb: 'T1' });
  const { id } = (await call('POST', '/api/ops/shipments/T1/start')).body;
  const { token } = (await db.one('select token from conversations where id=$1', [id]))!;
  assert.equal((await call('POST', `/api/ops/conversations/${id}/message`, { text: 'Hi' })).status, 409, 'must take over first');
  await call('POST', `/api/ops/conversations/${id}/takeover`);
  await call('POST', `/api/chat/${token}`, { text: `${dayText} morning` });
  await call('POST', `/api/ops/conversations/${id}/message`, { text: 'This is Fatima from Dellivery.' });
  await call('POST', `/api/ops/conversations/${id}/action`, { action: 'reattempt', date: day, slot: 'afternoon' });
  assert.deepEqual(tms.ship('T1').next_attempt, { date: day, slot: 'afternoon' });
  const { messages } = (await call('GET', `/api/chat/${token}`)).body;
  assert.deepEqual(messages.map((m: { actor: string }) => m.actor), ['agent', 'customer', 'desk', 'agent']);
  await call('POST', `/api/chat/${token}`, { text: 'STOP' });
  assert.equal(tms.ship('T1').opted_out, true);
  assert.equal((await call('POST', `/api/ops/conversations/${id}/message`, { text: 'Hello?' })).status, 409);
  const detail = (await call('GET', '/api/ops/shipments/T1')).body;
  assert.match(detail.ndr.customer.phone, /^•+\d{4}$/);
  assert.ok(detail.events.some((e: { type: string }) => e.type === 'tms.write_done') && detail.events.some((e: { type: string }) => e.type === 'desk.took_over'));
  const m = (await call('GET', '/api/ops/metrics')).body;
  assert.ok(m.contacted >= 1);
});

test('TMS keys are encrypted at rest', async () => {
  for (const { key_enc: value } of await db.query('select key_enc from tenants')) assert.doesNotMatch(value, /grader|pilot/);
});

test('the limiter never allows more than the budget in any 60 seconds, even in parallel', async () => {
  const limiter = app.get(RateLimitService, { strict: false });
  const now = Date.now();
  const waits = await Promise.all(Array.from({ length: 50 }, () => limiter.takeSlot('k', 28, now)));
  assert.equal(waits.filter((w) => w === 0).length, 28);
  assert.ok(Math.min(...waits.filter(Boolean)) > 59_000);
  assert.equal(await limiter.takeSlot('k', 28, now + 60_001), 0);
});

test('wrong passwords lock that address, not the desk, even when sent all at once', async () => {
  const attempt = (password: string, from: string) => call('POST', '/api/login', { user: 'ops', password }, { 'x-forwarded-for': `${from}, 10.0.0.1` });
  const guesses = await Promise.all(Array.from({ length: 12 }, () => attempt('guess', '203.0.113.9')));
  assert.equal(guesses.filter((r) => r.status === 401).length, 5);
  assert.equal(guesses.filter((r) => r.status === 429).length, 7);
  const locked = await attempt('pw', '203.0.113.9');
  assert.equal(locked.status, 429, 'the right password does not end the lock');
  assert.match(locked.body.error, /Try again in 1[45] minutes/);
  assert.equal((await attempt('pw', '198.51.100.7')).status, 200, 'others can still sign in');
  await db.query(`update sign_in_failures set times = array(select t - 16 * 60000 from unnest(times) t)`);
  assert.equal((await attempt('pw', '203.0.113.9')).status, 200);
  const spread = await Promise.all(Array.from({ length: 60 }, (_, i) => attempt('guess', `192.0.2.${i + 10}`)));
  assert.equal(spread.filter((r) => r.status === 401).length, 50);
  assert.equal((await attempt('guess', '192.0.2.1')).status, 429, 'changing address does not get past the overall limit');
  await db.query('delete from sign_in_failures');
});

test('personal data is deleted after the retention period; metrics and STOP are kept', async () => {
  const address = { line1: '77 Secret Street', city: 'Pune', pincode: '411001' };
  const person = (name: string, phone: string) => ({ customer: { name, phone, preferred_language: 'en' }, address, attempted_at: new Date(Date.now() - 48 * 3_600_000).toISOString() });
  tms.add('OLD', person('Zoya Private', '9811111111'));
  tms.add('QUIET', person('Yash Private', '9822222222'));
  tms.add('RECENT', person('Xena Private', '9833333333'));
  await login();
  for (const awb of ['OLD', 'QUIET', 'RECENT']) await call('POST', '/api/webhooks/tms?token=hook', { awb });
  const { id } = (await call('POST', '/api/ops/shipments/OLD/start')).body;
  await call('POST', '/api/ops/shipments/RECENT/start');
  const { token } = (await db.one('select token from conversations where id=$1', [id]))!;
  assert.equal((await call('POST', `/api/chat/${token}`, { text: 'STOP' })).status, 200);
  await db.query(`update ndrs set created_at = now() - interval '91 days' where awb in ('OLD','QUIET','RECENT')`);
  await db.query(`update conversations set updated_at = now() - interval '91 days' where id=$1`, [id]);

  assert.equal((await tick()).body.erased, 2);
  const left = async (awb: string) => JSON.stringify([
    await db.query('select * from ndrs where awb=$1', [awb]), await db.query('select * from conversations where awb=$1', [awb]),
    await db.query('select * from events where awb=$1', [awb]), await db.query('select * from writes where awb=$1', [awb])]);
  for (const awb of ['OLD', 'QUIET']) assert.doesNotMatch(await left(awb), /Private|98[12]{8}|Secret|411001|STOP/);
  assert.match(await left('RECENT'), /Xena Private/, 'a recent chat keeps its data');
  assert.equal((await call('GET', `/api/chat/${token}`)).status, 404, 'the old chat link is dead');
  assert.deepEqual(await db.one('select status, outcome from conversations where id=$1', [id]), { status: 'opted_out', outcome: 'opt_out' });

  await call('POST', '/api/webhooks/tms?token=hook', { awb: 'OLD' });
  assert.doesNotMatch(await left('OLD'), /Private/, 'the TMS still lists it, but it is not collected again');
  assert.equal((await call('POST', '/api/ops/shipments/OLD/start')).status, 410);
  assert.equal((await call('GET', '/api/ops/shipments/OLD')).status, 200, 'the console still opens it');
  tms.add('AGAIN', person('Zoya Private', '9811111111'));
  await call('POST', '/api/webhooks/tms?token=hook', { awb: 'AGAIN' });
  await call('POST', '/api/ops/shipments/AGAIN/start');
  assert.equal((await db.one(`select status from conversations where awb='AGAIN'`))!.status, 'opted_out', 'STOP outlives the data');
});
