import { GoneException, Injectable } from '@nestjs/common';
import type { Ndr } from '../agent/types.js';
import { hash } from '../common/secrets.js';
import { DatabaseService } from '../database/database.service.js';
import type { Conversation } from './conversation.types.js';

/** Failed deliveries as received from the TMS, and who has opted out. */
@Injectable()
export class ShipmentsService {
  constructor(private readonly db: DatabaseService) {}

  /** Returns true when this shipment is new to us. */
  async save(tenant: string, ndr: Ndr): Promise<boolean> {
    const [row] = await this.db.query<{ created: boolean }>(
      `insert into ndrs (tenant, awb, ndr_id, brand, reason_code, status, attempted_at, data)
       values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
       on conflict (tenant, awb) do update set data=excluded.data, status=excluded.status, attempted_at=excluded.attempted_at
         where ndrs.erased_at is null -- the TMS may still list it; do not collect the data again
       returning (xmax = 0) as created`,
      [tenant, ndr.awb, ndr.ndr_id, ndr.brand, ndr.reason_code, ndr.status || 'open', ndr.attempted_at, JSON.stringify(ndr)],
    );
    if (row?.created) {
      await this.db.addEvent({
        tenant, awb: ndr.awb, type: 'ndr.received', actor: 'tms',
        detail: { reason: ndr.reason_code, remark: ndr.courier_remark, attempt: ndr.attempt_no },
      });
    }
    return Boolean(row?.created);
  }

  async load(conv: { tenant: string; awb: string }): Promise<Ndr> {
    const row = await this.db.one<{ data: Ndr; erased_at: Date | null }>('select data, erased_at from ndrs where tenant=$1 and awb=$2', [conv.tenant, conv.awb]);
    if (row!.erased_at) throw new GoneException("This customer's data has been deleted");
    return row!.data;
  }

  async optOut(conv: Conversation, ndr: Ndr) {
    await this.db.query('insert into opt_outs (id) values ($1) on conflict do nothing', [this.optOutId(conv, ndr)]);
  }

  async isOptedOut(conv: Conversation, ndr: Ndr): Promise<boolean> {
    return Boolean(await this.db.one('select 1 from opt_outs where id=$1', [this.optOutId(conv, ndr)]));
  }

  // STOP covers the person, so it is stored against the phone number (hashed). The
  // eval hook is scoped to one shipment: every sandbox NDR shares one phone number.
  private optOutId(conv: Conversation, ndr: Ndr) {
    return conv.source === 'eval' ? `${conv.tenant}:awb:${conv.awb}` : hash(`${conv.tenant}:${ndr.customer?.phone}`);
  }
}
