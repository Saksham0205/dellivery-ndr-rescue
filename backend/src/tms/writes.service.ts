import { Injectable } from '@nestjs/common';
import type { Shipment, WriteAction, WriteBody, WriteResult } from '../agent/types.js';
import { newId } from '../common/secrets.js';
import { DatabaseService } from '../database/database.service.js';
import { TmsClient, TmsError } from './tms.client.js';

export interface WriteRow {
  id: string;
  tenant: string;
  awb: string;
  conversation_id: string;
  action: WriteAction;
  body: WriteBody;
  idempotency_key: string;
  status: 'pending' | 'done' | 'failed' | 'superseded';
}

// Only one of these can be the current plan for a parcel.
const FAMILY: Partial<Record<WriteAction, WriteAction[]>> = { reattempt: ['reattempt', 'rto'], rto: ['reattempt', 'rto'] };

/**
 * Write-ahead queue for TMS changes.
 *
 * 1. The write and its idempotency key are saved before anything is sent.
 * 2. Every retry, in this request or an hour later, reuses that saved key.
 * 3. The answer is compared with what we asked for, because the TMS replays an
 *    old answer with a 200 when a key is reused.
 */
@Injectable()
export class WritesService {
  constructor(private readonly db: DatabaseService) {}

  async queue(conv: { id: string; tenant: string; awb: string }, action: WriteAction, body: WriteBody): Promise<WriteRow> {
    const family = FAMILY[action] ?? [action];
    const latest = await this.db.one<WriteRow>(
      `select * from writes where tenant=$1 and awb=$2 and action = any($3) and status in ('pending','done') order by seq desc limit 1`,
      [conv.tenant, conv.awb, family],
    );
    // Same decision as the one already queued or done: reuse it, never duplicate.
    // (A, then B, then A again is a real change, and correctly gets a new key.)
    if (latest?.action === action && sameBody(latest.body, body)) return latest;

    // An older plan that never got a clear answer must not be sent after this one.
    await this.db.query(`update writes set status='superseded' where tenant=$1 and awb=$2 and action = any($3) and status='pending'`, [conv.tenant, conv.awb, family]);
    const id = newId('w');
    const [write] = await this.db.query<WriteRow>(
      `insert into writes (id, tenant, awb, conversation_id, action, body, idempotency_key)
       values ($1,$2,$3,$4,$5,$6::jsonb,$7) returning *`,
      [id, conv.tenant, conv.awb, conv.id, action, JSON.stringify(body), `ndr-rescue-${conv.awb}-${action}-${id}`],
    );
    await this.record(write, 'tms.write_queued');
    return write;
  }

  /** Safe to call again at any time. */
  async send(write: WriteRow, tms: TmsClient): Promise<WriteResult> {
    if (write.status === 'done') return { ok: true };
    try {
      let shipment = await tms.write(write.awb, write.action, write.body, write.idempotency_key);
      if (!applied(write, shipment)) shipment = await tms.getShipment(write.awb);
      if (!applied(write, shipment)) throw new TmsError(409, 'STATE_MISMATCH', 'TMS state does not match the write');
      await this.db.query(`update writes set status='done', attempts=attempts+1, error=null, done_at=now() where id=$1`, [write.id]);
      await this.record(write, 'tms.write_done', { status: shipment.status });
      return { ok: true, data: shipment };
    } catch (error) {
      if (!(error instanceof TmsError)) throw error;
      await this.db.query('update writes set status=$2, attempts=attempts+1, error=$3 where id=$1', [write.id, error.uncertain ? 'pending' : 'failed', error.code]);
      await this.record(write, error.uncertain ? 'tms.write_delayed' : 'tms.write_failed', { error: error.code });
      return error.uncertain ? { pending: true } : { error: error.code };
    }
  }

  pending(conversationId: string) {
    return this.db.query<WriteRow>(`select * from writes where conversation_id=$1 and status='pending' order by seq`, [conversationId]);
  }

  private record(w: WriteRow, type: string, extra = {}) {
    return this.db.addEvent({
      tenant: w.tenant, awb: w.awb, conversationId: w.conversation_id, type, actor: 'system',
      detail: { action: w.action, body: w.body, key: w.idempotency_key, ...extra },
    });
  }
}

/** Does the shipment now show the change we asked for? */
function applied({ action, body }: WriteRow, shipment: Shipment): boolean {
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
}

const sameBody = (a: WriteBody, b: WriteBody) => Object.keys({ ...a, ...b }).every((k) => k === 'note' || (a[k] ?? '') === (b[k] ?? ''));
