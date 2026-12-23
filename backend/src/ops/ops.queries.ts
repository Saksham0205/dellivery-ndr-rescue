import { Injectable, NotFoundException } from '@nestjs/common';
import { allBrands } from '../agent/brands.js';
import type { Ndr } from '../agent/types.js';
import { hash } from '../common/secrets.js';
import { config } from '../config/config.js';
import { DatabaseService } from '../database/database.service.js';

export interface ShipmentFilters {
  view?: string; status?: string; reason?: string; brand?: string; lang?: string; outcome?: string; q?: string; page?: string;
}

const pilotTenant = () => (config.tmsApiKey ? hash(config.tmsApiKey) : '');

// One row per shipment with its latest conversation, if it has one.
const ROWS = `
  from ndrs n
  left join lateral (
    select * from conversations c where c.tenant = n.tenant and c.awb = n.awb order by c.created_at desc limit 1
  ) c on true`;

const RESCUED = `c.outcome = 'reattempt'`;

/** Everything the ops console shows. */
@Injectable()
export class OpsQueries {
  constructor(private readonly db: DatabaseService) {}

  /** The tenant a shipment belongs to: the pilot, or a tester's key. */
  async tenantOf(awb: string): Promise<string> {
    const row = await this.db.one<{ tenant: string }>('select tenant from ndrs where awb=$1 order by created_at desc limit 1', [awb]);
    if (!row) throw new NotFoundException('No such shipment');
    return row.tenant;
  }

  async list(filters: ShipmentFilters) {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (sql: string, value: unknown) => where.push(sql.replace('?', `$${params.push(value)}`));
    if (filters.view === 'eval') where.push(`c.source = 'eval'`);
    else add('n.tenant = ?', pilotTenant());
    if (filters.status === 'not_contacted') where.push('c.id is null');
    else if (filters.status) add('c.status = ?', filters.status);
    if (filters.reason) add('n.reason_code = ?', filters.reason);
    if (filters.brand) add('n.brand = ?', filters.brand);
    if (filters.lang) add('c.lang = ?', filters.lang);
    if (filters.outcome) add('c.outcome = ?', filters.outcome);
    if (filters.q) add(`(n.awb || ' ' || coalesce(n.data->'customer'->>'name','')) ilike ?`, `%${filters.q}%`);
    const clause = where.length ? `where ${where.join(' and ')}` : '';
    const page = Math.max(1, Number(filters.page) || 1);
    const [rows, total] = await Promise.all([
      this.db.query(
        `select n.awb, n.tenant, n.brand, n.reason_code, n.attempted_at, n.data->'customer'->>'name' as customer,
           n.data->'address'->>'city' as city, (n.data->>'cod_amount')::int as cod_amount,
           c.id as conversation_id, c.status, c.mode, c.outcome, c.lang, c.updated_at, c.last_customer_at, c.last_agent_at,
           (select detail->>'text' from events e where e.conversation_id = c.id and e.type='message' order by e.id desc limit 1) as last_message
         ${ROWS} ${clause}
         order by (c.status = 'needs_human') desc nulls last, c.updated_at desc nulls last, n.attempted_at desc
         limit 50 offset ${(page - 1) * 50}`, params),
      this.db.one(`select count(*)::int as n ${ROWS} ${clause}`, params),
    ]);
    return { rows, total: total!.n, page };
  }

  async detail(tenant: string, awb: string) {
    const ndr = await this.db.one<{ data: Ndr }>('select data from ndrs where tenant=$1 and awb=$2', [tenant, awb]);
    if (!ndr) throw new NotFoundException('No such shipment');
    const [conversation, events, writes] = await Promise.all([
      this.db.one(`select id, token, status, mode, outcome, lang, source, state, created_at, resolved_at from conversations
           where tenant=$1 and awb=$2 order by created_at desc limit 1`, [tenant, awb]),
      this.db.query('select id, at, type, actor, detail, conversation_id from events where tenant=$1 and awb=$2 order by id', [tenant, awb]),
      this.db.query('select action, body, status, attempts, error, idempotency_key, created_at, done_at from writes where tenant=$1 and awb=$2 order by seq', [tenant, awb]),
    ]);
    const { customer, ...rest } = ndr.data;
    return {
      ndr: { ...rest, customer: { ...customer, phone: `••••••${String(customer?.phone || '').slice(-4)}` } },
      conversation, events, writes,
    };
  }

  async metrics(view?: string) {
    const [scope, params]: [string, string[]] = view === 'eval' ? [`c.source = 'eval'`, []] : ['n.tenant = $1', [pilotTenant()]];
    const [totals, byReason, tick, speed] = await Promise.all([
      this.db.one(
        `select count(*)::int as ndrs,
           count(c.first_contact_at)::int as contacted,
           count(c.last_customer_at)::int as replied,
           count(*) filter (where c.status = 'resolved')::int as resolved,
           count(*) filter (where ${RESCUED})::int as rescued,
           count(*) filter (where c.outcome = 'rto')::int as returned,
           count(*) filter (where c.status = 'needs_human')::int as needs_human,
           count(*) filter (where c.status = 'opted_out')::int as opted_out,
           percentile_cont(0.5) within group (order by extract(epoch from c.resolved_at - c.first_contact_at))
             filter (where c.resolved_at is not null and c.last_customer_at is not null) as median_resolve_seconds,
           coalesce(sum(c.llm_usd), 0)::float as llm_usd, coalesce(sum(c.messages_sent), 0)::int as messages_sent
         ${ROWS} where ${scope}`, params),
      this.db.query(
        `select n.reason_code, count(c.first_contact_at)::int as contacted, count(*) filter (where ${RESCUED})::int as rescued
         ${ROWS} where ${scope} group by 1 order by 2 desc, 1`, params),
      this.db.getKv<{ at: string }>('last_tick'),
      // Deliveries that failed since we went live. One still inside its 30 minutes is not counted yet.
      this.db.one<{ due: number; on_time: number }>(
        `select count(*)::int as due, count(*) filter (where c.first <= n.attempted_at + interval '30 minutes')::int as on_time
         from ndrs n join tenants t on t.id = n.tenant
         left join lateral (select min(first_contact_at) as first from conversations c where c.tenant = n.tenant and c.awb = n.awb) c on true
         where n.tenant = $1 and n.attempted_at >= t.created_at
           and (c.first is not null or n.attempted_at < now() - interval '30 minutes')`, [pilotTenant()]),
    ]);
    const m = totals!;
    const costInr = m.llm_usd * config.usdInr + m.messages_sent * config.messageInr;
    return {
      ...m,
      rescued_pct: m.contacted ? (100 * m.rescued) / m.contacted : null,
      cost_inr: costInr,
      cost_per_rescue_inr: m.rescued ? costInr / m.rescued : null,
      on_time_pct: view !== 'eval' && speed?.due ? (100 * speed.on_time) / speed.due : null,
      by_reason: byReason,
      last_tick: tick?.at || null,
      model: config.llmEnabled ? config.llmModel : 'rules only',
      configured: Boolean(config.tmsApiKey),
    };
  }

  async brands() {
    const rows = await this.db.query<{ brand: string }>('select distinct brand from ndrs where brand is not null order by 1');
    return allBrands(rows.map((r) => r.brand));
  }
}
