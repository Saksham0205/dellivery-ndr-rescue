import express from 'express';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { allBrands } from './brands.js';
import { config } from './config.js';
import {
  HttpError, deskMessage, deskWrite, receiveMessage, registerTenant, saveNdr, setMode, startConversation, tmsFor,
} from './conversations.js';
import { one, query } from './db.js';
import { tick } from './jobs.js';
import { brandNames, listShipments, metrics, shipmentDetail } from './ops.js';
import { TmsError } from './tms.js';
import { log, sameSecret } from './util.js';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '20kb' }));
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
  next();
});

const requireText = (value, max = 1000) => {
  if (typeof value !== 'string') throw new HttpError(400, 'text must be a string');
  if (value.length > max) throw new HttpError(400, `text is longer than ${max} characters`);
  return value.trim();
};

app.get('/healthz', async (req, res) => {
  await query('select 1');
  res.json({ ok: true, evalHooks: config.evalHooks, tmsConfigured: Boolean(config.tmsApiKey) });
});

// --- automated test hooks (contract fixed by the brief) -----------------------------------
const evalOnly = (req, res, next) => (config.evalHooks ? next() : next(new HttpError(404, 'Not found')));

app.post('/api/eval/conversations', evalOnly, async (req, res) => {
  const { awb, tms_api_key: key } = req.body || {};
  if (typeof awb !== 'string' || !awb || typeof key !== 'string' || !key) throw new HttpError(400, 'awb and tms_api_key are required');
  const tenant = await registerTenant(key);
  const { conv, messages } = await startConversation(tenant, awb.trim(), { source: 'eval' });
  res.json({ conversation_id: conv.id, messages });
});

app.post('/api/eval/conversations/:id/messages', evalOnly, async (req, res) => {
  const text = requireText(req.body?.text, 4000);
  const conv = await one(`select id from conversations where id=$1 and source='eval'`, [req.params.id]);
  if (!conv) throw new HttpError(404, 'No such conversation');
  res.json({ messages: text ? await receiveMessage(conv.id, text) : [] });
});

// --- customer chat: the long random token in the link is the customer's access -------------
const byToken = async (token) => {
  const conv = await one('select * from conversations where token=$1', [token]);
  if (!conv) throw new HttpError(404, 'This chat link is not valid');
  return conv;
};
app.get('/api/chat/:token', async (req, res) => {
  const conv = await byToken(req.params.token);
  const { data } = await one('select data from ndrs where tenant=$1 and awb=$2', [conv.tenant, conv.awb]);
  const messages = await query(
    `select id, at, actor, detail->>'text' as text from events where conversation_id=$1 and type='message' and id > $2 order by id`,
    [conv.id, Number(req.query.after) || 0]);
  res.json({ brand: data.brand, awb: conv.awb, item: data.items?.[0]?.name, optedOut: conv.status === 'opted_out', messages });
});
app.post('/api/chat/:token', async (req, res) => {
  const conv = await byToken(req.params.token);
  const text = requireText(req.body?.text);
  if (text) await receiveMessage(conv.id, text);
  res.json({ ok: true });
});

// --- TMS webhook ------------------------------------------------------------------------------
// The payload is unsigned, so it is only a hint: we take the tracking number and
// read the real record from the TMS ourselves.
app.post('/api/webhooks/tms', async (req, res) => {
  if (!sameSecret(req.query.token, config.webhookToken)) throw new HttpError(401, 'Bad webhook token');
  const body = req.body || {};
  const awb = body.awb || body.ndr?.awb || body.data?.awb;
  if (typeof awb !== 'string') return res.json({ ignored: true });
  const tenant = await registerTenant(config.tmsApiKey);
  const ndr = await (await tmsFor(tenant, { deadlineMs: 20_000 })).getNdr(awb);
  if (ndr) await saveNdr(tenant, ndr);
  res.json({ ok: Boolean(ndr) });
});

app.all('/api/tick', async (req, res) => {
  const given = (req.get('authorization') || '').replace(/^Bearer /, '');
  if (!sameSecret(given, config.cronSecret)) throw new HttpError(401, 'Bad cron secret');
  res.json(await tick());
});

// --- ops console ---------------------------------------------------------------------------------
const SESSION_MS = 12 * 3600e3;
const sign = (value) => crypto.createHmac('sha256', `session:${config.appSecret}`).update(value).digest('base64url');

app.post('/api/login', async (req, res) => {
  const { user, password } = req.body || {};
  if (!config.consolePassword || !config.appSecret) throw new HttpError(503, 'Set CONSOLE_PASSWORD and APP_SECRET to enable the console');
  if (!sameSecret(user, config.consoleUser) || !sameSecret(password, config.consolePassword)) throw new HttpError(401, 'Wrong user name or password');
  const value = `${config.consoleUser}.${Date.now() + SESSION_MS}`;
  res.cookie('session', `${value}.${sign(value)}`, { httpOnly: true, sameSite: 'strict', secure: req.secure, maxAge: SESSION_MS });
  res.json({ ok: true });
});
app.post('/api/logout', (req, res) => res.clearCookie('session').json({ ok: true }));

const ops = express.Router();
ops.use((req, res, next) => {
  const raw = /(?:^|;\s*)session=([^;]+)/.exec(req.headers.cookie || '')?.[1];
  const [user, expires, mac] = decodeURIComponent(raw || '').split('.');
  if (!config.appSecret || !mac || !sameSecret(mac, sign(`${user}.${expires}`)) || Number(expires) < Date.now()) return next(new HttpError(401, 'Please sign in'));
  req.user = user;
  next();
});
ops.get('/metrics', async (req, res) => res.json(await metrics(req.query.view)));
ops.get('/shipments', async (req, res) => res.json(await listShipments(req.query)));
ops.get('/brands', async (req, res) => res.json(allBrands(await brandNames())));

const tenantOf = async (awb) => {
  const row = await one('select tenant from ndrs where awb=$1 order by created_at desc limit 1', [awb]);
  if (!row) throw new HttpError(404, 'No such shipment');
  return row.tenant;
};
ops.get('/shipments/:awb', async (req, res) => res.json(await shipmentDetail(await tenantOf(req.params.awb), req.params.awb)));
ops.get('/shipments/:awb/tms', async (req, res) => {
  const tms = await tmsFor(await tenantOf(req.params.awb), { deadlineMs: 20_000 });
  res.json(await tms.getShipment(req.params.awb));
});
ops.post('/shipments/:awb/start', async (req, res) => {
  const { conv } = await startConversation(await tenantOf(req.params.awb), req.params.awb, { source: 'pilot' });
  res.json({ id: conv.id });
});
const changeMode = (mode) => async (req, res) => {
  await setMode(req.params.id, mode, req.user);
  res.json({ ok: true });
};
ops.post('/conversations/:id/takeover', changeMode('human'));
ops.post('/conversations/:id/release', changeMode('agent'));
ops.post('/conversations/:id/message', async (req, res) => {
  const text = requireText(req.body?.text);
  if (!text) throw new HttpError(400, 'Write a message first');
  await deskMessage(req.params.id, text, req.user);
  res.json({ ok: true });
});
ops.post('/conversations/:id/action', async (req, res) => {
  const { action, ...input } = req.body || {};
  const str = (v) => String(v ?? '').trim().slice(0, 200);
  const bodies = {
    reattempt: () => ({ date: str(input.date), slot: str(input.slot), note: 'Booked by NDR desk' }),
    address: () => ({ line1: str(input.line1), landmark: str(input.landmark), city: str(input.city), pincode: str(input.pincode) }),
    'payment-mode': () => ({ mode: 'prepaid' }),
    rto: () => ({ reason: str(input.reason) || 'Confirmed by NDR desk' }),
  };
  if (!Object.hasOwn(bodies, action)) throw new HttpError(400, 'Unknown action');
  res.json(await deskWrite(req.params.id, action, bodies[action](), req.user));
});
ops.post('/sandbox-ndr', async (req, res) => {
  if (!config.tmsApiKey) throw new HttpError(503, 'Set TMS_API_KEY first');
  const tenant = await registerTenant(config.tmsApiKey);
  const tms = await tmsFor(tenant, { deadlineMs: 25_000 });
  const ndr = await tms.createSandboxNdr({
    reason_code: String(req.body?.reason_code || 'CUSTOMER_NOT_REACHABLE'),
    language: String(req.body?.language || 'en'),
    customer_name: String(req.body?.customer_name || 'Test Customer').slice(0, 60),
  });
  await saveNdr(tenant, ndr);
  await startConversation(tenant, ndr.awb, { source: 'pilot' });
  res.json({ awb: ndr.awb });
});
app.use('/api/ops', ops);

// --- pages and errors -------------------------------------------------------------------------------
app.get('/c/:token', (req, res) => res.sendFile('chat.html', { root: publicDir }));
app.use(express.static(publicDir));
app.use((req, res, next) => next(new HttpError(404, 'Not found')));
app.use((error, req, res, next) => { // eslint-disable-line no-unused-vars
  let status = error.status || 500;
  if (error instanceof TmsError) status = { 0: 503, 401: 401, 404: 404 }[error.status] ?? 502;
  if (status >= 500) log('request.failed', { path: req.route?.path || 'unknown', reason: error.code || error.message });
  const known = error instanceof HttpError || error instanceof TmsError || status < 500;
  res.status(status).json({ error: known ? error.message : 'Something went wrong' });
});
