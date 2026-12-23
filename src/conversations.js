// Conversation lifecycle: start, receive, take over, remind. One customer message
// is handled at a time per conversation, across all server instances.
import { openConversation, reminderText, reply, settle } from './agent.js';
import { allowedLanguage } from './brands.js';
import { addEvent, one, query } from './db.js';
import { askModel } from './nlu/llm.js';
import { understand } from './nlu/rules.js';
import { TmsClient } from './tms.js';
import { decrypt, encrypt, hash, newId, sleep } from './util.js';
import { queueWrite, sendWrite } from './writes.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// --- tenants and shipments --------------------------------------------------------------
export async function registerTenant(apiKey) {
  const id = hash(apiKey);
  await query('insert into tenants (id, key_enc) values ($1,$2) on conflict (id) do nothing', [id, encrypt(apiKey)]);
  return id;
}
export async function tmsFor(tenant, options) {
  const row = await one('select key_enc from tenants where id=$1', [tenant]);
  return new TmsClient(decrypt(row.key_enc), options);
}
export async function saveNdr(tenant, ndr) {
  const rows = await query(
    `insert into ndrs (tenant, awb, ndr_id, brand, reason_code, status, attempted_at, data)
     values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
     on conflict (tenant, awb) do update set data=excluded.data, status=excluded.status, attempted_at=excluded.attempted_at
     returning (xmax = 0) as created`,
    [tenant, ndr.awb, ndr.ndr_id, ndr.brand, ndr.reason_code, ndr.status || 'open', ndr.attempted_at, JSON.stringify(ndr)],
  );
  if (rows[0].created) {
    await addEvent({ tenant, awb: ndr.awb, type: 'ndr.received', actor: 'tms', detail: { reason: ndr.reason_code, remark: ndr.courier_remark, attempt: ndr.attempt_no } });
  }
  return rows[0].created;
}
const loadNdr = async (conv) => (await one('select data from ndrs where tenant=$1 and awb=$2', [conv.tenant, conv.awb])).data;

// STOP covers the person, so it is stored against the phone number (hashed). The
// eval hook is scoped to one shipment: every sandbox NDR shares one phone number.
const optOutId = (conv, ndr) => (conv.source === 'eval' ? `${conv.tenant}:awb:${conv.awb}` : hash(`${conv.tenant}:${ndr.customer?.phone}`));
export const isOptedOut = async (conv, ndr) => Boolean(await one('select 1 from opt_outs where id=$1', [optOutId(conv, ndr)]));

// --- locking ------------------------------------------------------------------------------
const LEASE_MS = 150_000;

async function withConversation(id, work, { waitMs = 90_000 } = {}) {
  const giveUp = Date.now() + waitMs;
  let conv;
  while (!conv) {
    const now = Date.now();
    conv = await one('update conversations set locked_until=$2 where id=$1 and locked_until < $3 returning *', [id, now + LEASE_MS, now]);
    if (conv) break;
    if (!(await one('select 1 from conversations where id=$1', [id]))) throw new HttpError(404, 'No such conversation');
    if (Date.now() > giveUp) throw new HttpError(409, 'Conversation is busy');
    await sleep(120);
  }
  try {
    return await work(conv);
  } finally {
    await query('update conversations set locked_until=0 where id=$1', [id]);
  }
}

async function save(conv) {
  await query(
    `update conversations set lang=$2, status=$3, mode=$4, outcome=$5, state=$6::jsonb, llm_usd=$7, messages_sent=$8,
       first_contact_at=$9, last_agent_at=$10, last_customer_at=$11, reminded_at=$12,
       resolved_at = case when $3 = 'resolved' then coalesce(resolved_at, now()) else resolved_at end, updated_at=now()
     where id=$1`,
    [conv.id, conv.lang, conv.status, conv.mode, conv.outcome, JSON.stringify(conv.state), conv.llm_usd, conv.messages_sent,
      conv.first_contact_at, conv.last_agent_at, conv.last_customer_at, conv.reminded_at],
  );
}

const event = (conv, type, actor, detail) => addEvent({ tenant: conv.tenant, awb: conv.awb, conversationId: conv.id, type, actor, detail });

async function send(conv, texts, actor = 'agent', extra = {}) {
  for (const text of texts.filter(Boolean)) {
    await event(conv, 'message', actor, { text, ...extra });
    conv.messages_sent += 1;
  }
  if (texts.length) {
    conv.last_agent_at = new Date();
    conv.first_contact_at ??= conv.last_agent_at;
  }
  return texts.filter(Boolean).map((text) => ({ text }));
}

const messagesOf = async (conv, actor) =>
  (await query(`select detail from events where conversation_id=$1 and type='message' and actor=$2 order by id`, [conv.id, actor])).map((e) => ({ text: e.detail.text }));

function tools(conv, tms) {
  return {
    askModel,
    async write(action, body, { hold = false } = {}) {
      const queued = await queueWrite(conv, action, body);
      return hold ? { pending: true } : sendWrite(queued, tms);
    },
    async checkPincode(pincode) {
      try {
        const r = await tms.getPincode(pincode);
        const verdict = !r.valid ? 'invalid' : r.serviceable ? 'ok' : 'unserviceable';
        await event(conv, 'pincode.checked', 'system', { pincode, verdict });
        return verdict;
      } catch (error) {
        if (error.status === undefined) throw error;
        return error.status >= 400 && error.status < 500 ? 'invalid' : 'unknown';
      }
    },
  };
}

// --- start ----------------------------------------------------------------------------------
export async function startConversation(tenant, awb, { source, background = false } = {}) {
  const tms = await tmsFor(tenant, { background });
  const [ndr, shipment] = await Promise.all([tms.getNdr(awb), tms.getShipment(awb).catch((e) => {
    if (e.status === 404) return null;
    throw e;
  })]);
  if (!ndr) throw new HttpError(404, 'No NDR for this shipment');
  await saveNdr(tenant, ndr);

  const id = newId('conv');
  const lang = allowedLanguage(ndr.brand, { hi: 'hi', ta: 'ta', en: 'en', hinglish: 'hinglish' }[ndr.customer?.preferred_language]);
  // The unique index allows one live conversation per shipment, so a repeated
  // or simultaneous start returns the existing one and never greets twice.
  await query(
    `insert into conversations (id, token, tenant, awb, source, lang, status) values ($1,$2,$3,$4,$5,$6,'active')
     on conflict (tenant, awb) where status in ('active','needs_human') do nothing`,
    [id, newId('chat'), tenant, awb, source, lang],
  );
  const live = await one(`select id from conversations where tenant=$1 and awb=$2 and status in ('active','needs_human')`, [tenant, awb]);

  return withConversation(live?.id || id, async (conv) => {
    if (conv.first_contact_at || conv.status === 'opted_out') return { conv, messages: await messagesOf(conv, 'agent') };
    if (shipment?.opted_out || (await isOptedOut(conv, ndr))) {
      Object.assign(conv, { status: 'opted_out', outcome: 'opt_out' });
      await event(conv, 'conversation.blocked', 'system', { reason: 'Customer has opted out' });
      await save(conv);
      return { conv, messages: [] };
    }
    const messages = await send(conv, openConversation(conv, ndr, shipment, Date.now()));
    await save(conv);
    return { conv, messages };
  });
}

// --- customer message -------------------------------------------------------------------------
export function receiveMessage(id, text) {
  return withConversation(id, async (conv) => {
    const ndr = await loadNdr(conv);
    await event(conv, 'message', 'customer', { text });
    conv.last_customer_at = new Date();
    if (conv.status === 'opted_out') {
      await save(conv);
      return [];
    }
    const tms = await tmsFor(conv.tenant);
    const now = Date.now();
    const before = conv.status;

    // While a person is in charge the agent stays quiet, except for STOP.
    if (conv.mode === 'human' && !understand(text, { now, lang: conv.lang }).optOut) {
      await save(conv);
      return [];
    }
    const io = tools(conv, tms);
    const write = io.write;
    io.write = async (action, body, options) => {
      // Block locally before calling the TMS: STOP must hold even if the TMS is down.
      if (action === 'opt-out') await query('insert into opt_outs (id) values ($1) on conflict do nothing', [optOutId(conv, ndr)]);
      return write(action, body, options);
    };
    const texts = await reply(conv, ndr, text, io, now);
    const messages = await send(conv, texts);
    if (conv.status !== before) await event(conv, 'conversation.status', 'agent', { from: before, to: conv.status, outcome: conv.outcome });
    await save(conv);
    return messages;
  });
}

// --- desk actions -------------------------------------------------------------------------------
export const setMode = (id, mode, user) =>
  withConversation(id, async (conv) => {
    if (conv.mode === mode) return;
    conv.mode = mode;
    if (mode === 'agent' && conv.status === 'needs_human') conv.status = 'active';
    await event(conv, mode === 'human' ? 'desk.took_over' : 'desk.released', `desk:${user}`, {});
    await save(conv);
  });

export const deskMessage = (id, text, user) =>
  withConversation(id, async (conv) => {
    const ndr = await loadNdr(conv);
    if (conv.status === 'opted_out' || (await isOptedOut(conv, ndr))) throw new HttpError(409, 'This customer opted out. No messages can be sent.');
    if (conv.mode !== 'human') throw new HttpError(409, 'Take over the conversation first.');
    await send(conv, [text], 'desk', { user });
    await save(conv);
  });

/** A desk member books, returns or corrects on the customer's behalf (same queue, same safety). */
export const deskWrite = (id, action, body, user) =>
  withConversation(id, async (conv) => {
    const ndr = await loadNdr(conv);
    if (conv.mode !== 'human') throw new HttpError(409, 'Take over the conversation first.');
    await event(conv, 'desk.action', `desk:${user}`, { action, body });
    const result = await tools(conv, await tmsFor(conv.tenant, { deadlineMs: 25_000 })).write(action, body);
    if (result.error) throw new HttpError(422, `The TMS rejected this: ${result.error}`);
    if (result.ok) {
      const text = settle(conv, ndr, action, body, result.data, Date.now());
      if (conv.status !== 'opted_out') await send(conv, [text]);
    }
    await save(conv);
    return { pending: Boolean(result.pending) };
  });

// --- background steps (called by jobs.js) -----------------------------------------------------------
export const sendReminder = (id) =>
  withConversation(id, async (conv) => {
    if (conv.status !== 'active' || conv.mode !== 'agent' || conv.reminded_at) return;
    const ndr = await loadNdr(conv);
    if (await isOptedOut(conv, ndr)) return;
    conv.reminded_at = new Date();
    await event(conv, 'reminder.sent', 'agent', {});
    await send(conv, [reminderText(conv, ndr, Date.now())]);
    await save(conv);
  }, { waitMs: 1000 });

export const giveToDesk = (id) =>
  withConversation(id, async (conv) => {
    if (conv.status !== 'active' || conv.mode !== 'agent') return;
    Object.assign(conv, { status: 'needs_human', outcome: conv.outcome || 'no_reply' });
    await event(conv, 'conversation.status', 'system', { from: 'active', to: 'needs_human', reason: 'No reply after one reminder' });
    await save(conv);
  }, { waitMs: 1000 });

/** Finishes writes the TMS did not answer clearly the first time. Same key, so never a duplicate. */
export const finishWrites = (id) =>
  withConversation(id, async (conv) => {
    const ndr = await loadNdr(conv);
    const tms = await tmsFor(conv.tenant, { background: true, deadlineMs: 20_000 });
    const pending = await query(`select * from writes where conversation_id=$1 and status='pending' order by seq`, [id]);
    const texts = [];
    for (const write of pending) {
      const result = await sendWrite(write, tms);
      if (result.pending) break;
      if (result.ok) texts.push(settle(conv, ndr, write.action, write.body, result.data, Date.now()));
      else conv.status = 'needs_human';
    }
    if (conv.status !== 'opted_out' && !(await isOptedOut(conv, ndr))) await send(conv, texts);
    await save(conv);
  }, { waitMs: 1000 });

