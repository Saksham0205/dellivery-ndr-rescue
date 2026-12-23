import { Injectable } from '@nestjs/common';
import { config } from '../config/config.js';
import { DatabaseService } from '../database/database.service.js';

const PER_RUN = 200;

/**
 * Deletes personal data once a shipment has been quiet for RETENTION_DAYS: name,
 * phone, address, messages and TMS change details. What stays is what the metrics
 * need (brand, reason, outcome, cost, dates) and the hashed STOP list, because an
 * opt-out must outlive the data.
 */
@Injectable()
export class RetentionService {
  constructor(private readonly db: DatabaseService) {}

  /** One statement, so a shipment is either fully erased or not touched. */
  async eraseOld(): Promise<number> {
    if (config.retentionDays <= 0) return 0;
    const rows = await this.db.query(
      `with old as (
         select n.tenant, n.awb from ndrs n
         where n.erased_at is null and n.created_at < now() - make_interval(days => $1)
           and not exists (select 1 from conversations c where c.tenant=n.tenant and c.awb=n.awb and c.updated_at >= now() - make_interval(days => $1))
           and not exists (select 1 from writes w where w.tenant=n.tenant and w.awb=n.awb and w.status='pending')
         order by n.created_at limit ${PER_RUN}
       ), gone_events as (
         delete from events e using old where e.tenant=old.tenant and e.awb=old.awb
       ), gone_writes as (
         delete from writes w using old where w.tenant=old.tenant and w.awb=old.awb
       ), scrubbed as (
         -- A new token also stops the customer's old chat link from working.
         update conversations c set state='{}', token='erased_' || gen_random_uuid(),
           status = case when c.status in ('active','needs_human') then 'closed' else c.status end
         from old where c.tenant=old.tenant and c.awb=old.awb
       )
       update ndrs n set erased_at=now(), data = n.data
           || '{"customer": {"name": "Deleted", "phone": ""}, "address": {"line1": "", "city": "", "pincode": ""}}'::jsonb
       from old where n.tenant=old.tenant and n.awb=old.awb returning n.awb`, [config.retentionDays]);
    return rows.length;
  }
}
