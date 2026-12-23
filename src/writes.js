// Write-ahead queue for TMS changes.
//
// 1. The write and its idempotency key are saved before anything is sent.
// 2. Every retry, in this request or an hour later, reuses that saved key.
// 3. The answer is compared with what we asked for, because the TMS replays an
//    old answer with a 200 when a key is reused.
import { addEvent, one, query } from './db.js';
import { newId } from './util.js';
import { TmsError } from './tms.js';

// Only one of these can be the current plan for a parcel.
const FAMILY = { reattempt: ['reattempt', 'rto'], rto: ['reattempt', 'rto'] };

export async function queueWrite(conv, action, body) {
  const family = FAMILY[action] || [action];
  const latest = await one(
    `select * from writes where tenant=$1 and awb=$2 and action = any($3) and status in ('pending','done')
     order by seq desc limit 1`,
    [conv.tenant, conv.awb, family],
  );
  // Same decision as the one already queued or done: reuse it, never duplicate.
  // (A, then B, then A again is a real change, and correctly gets a new key.)
  if (latest?.action === action && sameBody(latest.body, body)) return latest;

  // An older plan that never got a clear answer must not be sent after this one.
  await query(
    `update writes set status='superseded' where tenant=$1 and awb=$2 and action = any($3) and status='pending'`,
    [conv.tenant, conv.awb, family],
  );
  const id = newId('w');
  const write = await one(
    `insert into writes (id, tenant, awb, conversation_id, action, body, idempotency_key)
     values ($1,$2,$3,$4,$5,$6::jsonb,$7) returning *`,
    [id, conv.tenant, conv.awb, conv.id, action, JSON.stringify(body), `ndr-rescue-${conv.awb}-${action}-${id}`],
  );
  await record(write, 'tms.write_queued');
  return write;
}

/** Returns {ok, data} | {pending} | {error: code}. Safe to call again at any time. */
export async function sendWrite(write, tms) {
  if (write.status === 'done') return { ok: true, repeated: true };
  try {
    let data = await tms.write(write.awb, write.action, write.body, write.idempotency_key);
    if (!applied(write, data)) data = await tms.getShipment(write.awb);
    if (!applied(write, data)) throw new TmsError(409, 'STATE_MISMATCH', 'TMS state does not match the write');
    await query(`update writes set status='done', attempts=attempts+1, error=null, done_at=now() where id=$1`, [write.id]);
    await record(write, 'tms.write_done', { status: data.status });
    return { ok: true, data };
  } catch (error) {
    if (!(error instanceof TmsError)) throw error;
    const status = error.uncertain ? 'pending' : 'failed';
    await query('update writes set status=$2, attempts=attempts+1, error=$3 where id=$1', [write.id, status, error.code]);
    await record(write, error.uncertain ? 'tms.write_delayed' : 'tms.write_failed', { error: error.code });
    return error.uncertain ? { pending: true } : { error: error.code };
  }
}

export function applied({ action, body }, shipment) {
  switch (action) {
    case 'reattempt':
      return shipment.next_attempt?.date === body.date && shipment.next_attempt?.slot === body.slot;
    case 'address':
      return shipment.address?.pincode === body.pincode && shipment.address?.line1 === body.line1;
    case 'payment-mode':
      return /^prepaid/i.test(shipment.payment_mode || '');
    case 'rto':
      return /^RTO/.test(shipment.status || '');
    case 'opt-out':
      return shipment.opted_out === true;
  }
  return false;
}

const sameBody = (a, b) => Object.keys({ ...a, ...b }).every((k) => k === 'note' || (a[k] ?? '') === (b[k] ?? ''));

const record = (w, type, extra = {}) =>
  addEvent({
    tenant: w.tenant, awb: w.awb, conversationId: w.conversation_id, type, actor: 'system',
    detail: { action: w.action, body: w.body, key: w.idempotency_key, ...extra },
  });
