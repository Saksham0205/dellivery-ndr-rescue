// Background work: pull NDRs, open chats, remind once, hand silent customers to
// the desk, and finish delayed TMS writes. Runs from a timer (server.js) or from
// a cron call to /api/tick; a lease in the database stops two runs overlapping.
import { config } from './config.js';
import { finishWrites, giveToDesk, registerTenant, saveNdr, sendReminder, startConversation, tmsFor } from './conversations.js';
import { getKv, one, query, setKv } from './db.js';
import { istHour, log } from './util.js';

const PAGES_PER_TICK = 4;

export async function tick() {
  const now = Date.now();
  const lease = await one(
    `insert into kv (key, value) values ('tick', to_jsonb($1::bigint))
     on conflict (key) do update set value = excluded.value where (kv.value)::text::bigint < $2::bigint returning 1 as ok`,
    [now + 110_000, now],
  );
  if (!lease) return { skipped: 'another run is in progress' };
  const report = {};
  try {
    // Customer-facing promises first, new work last.
    for (const [name, step] of Object.entries({ writes: drainWrites, reminders: remind, handoffs: handOff, synced: syncNdrs, contacted: outreach })) {
      try {
        report[name] = await step();
      } catch (error) {
        report[name] = `failed: ${error.code || error.message}`;
        log('job.failed', { step: name, reason: error.message });
      }
    }
    await setKv('last_tick', { at: new Date().toISOString(), report });
  } finally {
    await setKv('tick', 0);
  }
  log('job.tick', report);
  return report;
}

async function each(rows, work) {
  let done = 0;
  for (const row of rows) {
    try {
      await work(row);
      done++;
    } catch (error) {
      log('job.item_failed', { reason: error.message });
    }
  }
  return done;
}

const messagingHours = () => {
  const hour = istHour(Date.now());
  return hour >= config.outreachStartHour && hour < config.outreachEndHour;
};

async function drainWrites() {
  const rows = await query(`select conversation_id as id from writes where status='pending' group by 1 order by min(seq) limit 10`);
  return each(rows, (r) => finishWrites(r.id));
}

async function remind() {
  if (!messagingHours()) return 0;
  const rows = await query(
    `select id from conversations where status='active' and mode='agent' and reminded_at is null and source <> 'eval'
       and last_agent_at < now() - make_interval(mins => $1) order by last_agent_at limit 25`, [config.reminderMinutes]);
  return each(rows, (r) => sendReminder(r.id));
}

async function handOff() {
  const rows = await query(
    `select id from conversations where status='active' and mode='agent' and reminded_at is not null and source <> 'eval'
       and last_agent_at < now() - make_interval(mins => $1) order by last_agent_at limit 50`, [config.handoffMinutes]);
  return each(rows, (r) => giveToDesk(r.id));
}

/** Polls a few pages per run so that reading 2,000 NDRs never uses up the customers' share of the limit. */
async function syncNdrs() {
  if (!config.tmsApiKey) return 'no TMS_API_KEY';
  const tenant = await registerTenant(config.tmsApiKey);
  const tms = await tmsFor(tenant, { background: true, deadlineMs: 20_000 });
  let page = (await getKv('sync_page')) || 1;
  let created = 0;
  for (let i = 0; i < PAGES_PER_TICK; i++) {
    const result = await tms.ndrPage(page);
    for (const ndr of result.data) if (await saveNdr(tenant, ndr)) created++;
    page = result.next_page || 1;
    await setKv('sync_page', page);
    if (page === 1) break;
  }
  return created;
}

async function outreach() {
  if (!config.autoOutreach || !config.tmsApiKey || !messagingHours()) return 0;
  const tenant = await registerTenant(config.tmsApiKey);
  const rows = await query(
    `select n.awb from ndrs n where n.tenant=$1 and n.status='open'
       and not exists (select 1 from conversations c where c.tenant=n.tenant and c.awb=n.awb)
     order by n.attempted_at desc limit $2`, [tenant, config.outreachPerTick]);
  return each(rows, (r) => startConversation(tenant, r.awb, { source: 'pilot', background: true }));
}
