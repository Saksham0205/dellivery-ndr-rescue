import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { SignInLimitService } from '../auth/sign-in-limit.service.js';
import { log, messageOf } from '../common/log.js';
import { istHour } from '../common/time.js';
import { config } from '../config/config.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { FollowUpService } from '../conversations/follow-up.service.js';
import { RetentionService } from '../conversations/retention.service.js';
import { ShipmentsService } from '../conversations/shipments.service.js';
import { DatabaseService } from '../database/database.service.js';
import type { Ndr } from '../agent/types.js';
import { NDRS_PER_PAGE, TmsError } from '../tms/tms.client.js';
import { TmsService } from '../tms/tms.service.js';

const PAGES_PER_TICK = 4;
export type TickReport = Record<string, number | string>;

/**
 * Background work: finish delayed TMS writes, remind once, hand silent customers
 * to the desk, pull new NDRs, open chats, delete old personal data. Runs on a timer, every minute unless
 * JOB_INTERVAL_SECONDS says otherwise, or from a call to /api/tick; a lease in the database stops two runs overlapping.
 */
@Injectable()
export class JobsService implements OnApplicationBootstrap {
  constructor(
    private readonly db: DatabaseService,
    private readonly tms: TmsService,
    private readonly shipments: ShipmentsService,
    private readonly conversations: ConversationsService,
    private readonly followUps: FollowUpService,
    private readonly retention: RetentionService,
    private readonly signIns: SignInLimitService,
  ) {}

  onApplicationBootstrap() {
    setTimeout(() => this.onTimer(), 2000).unref();
  }

  @Interval(config.jobIntervalSeconds * 1000)
  async onTimer() {
    if (!config.runJobs) return;
    await this.tick().catch((error) => log('job.failed', { reason: messageOf(error) }));
  }

  async tick(): Promise<TickReport> {
    const now = Date.now();
    const lease = await this.db.one(
      `insert into kv (key, value) values ('tick', to_jsonb($1::bigint))
       on conflict (key) do update set value = excluded.value where (kv.value)::text::bigint < $2::bigint returning 1 as ok`,
      [now + 110_000, now],
    );
    if (!lease) return { skipped: 'another run is in progress' };

    // Customer-facing promises first, new work last.
    const steps: [string, () => Promise<number | string>][] = [
      ['writes', () => this.drainWrites()],
      ['reminders', () => this.remind()],
      ['handoffs', () => this.handOff()],
      ['synced', () => this.syncNdrs()],
      ['contacted', () => this.outreach()],
      ['erased', () => this.retention.eraseOld()],
    ];
    const report: TickReport = {};
    try {
      for (const [name, step] of steps) {
        try {
          report[name] = await step();
        } catch (error) {
          report[name] = `failed: ${error instanceof TmsError ? error.code : messageOf(error)}`;
          log('job.step_failed', { step: name, reason: messageOf(error) });
        }
      }
      await this.signIns.cleanUp();
      await this.db.setKv('last_tick', { at: new Date().toISOString(), report });
    } finally {
      await this.db.setKv('tick', 0);
    }
    log('job.tick', report);
    return report;
  }

  private async drainWrites() {
    const rows = await this.db.query<{ id: string }>(`select conversation_id as id from writes where status='pending' group by 1 order by min(seq) limit 10`);
    return this.each(rows, (r) => this.followUps.finishWrites(r.id));
  }

  private async remind() {
    if (!messagingHours()) return 0;
    const rows = await this.db.query<{ id: string }>(
      `select id from conversations where status='active' and mode='agent' and reminded_at is null and source <> 'eval'
         and last_agent_at < now() - make_interval(mins => $1) order by last_agent_at limit 25`, [config.reminderMinutes]);
    return this.each(rows, (r) => this.followUps.sendReminder(r.id));
  }

  private async handOff() {
    const rows = await this.db.query<{ id: string }>(
      `select id from conversations where status='active' and mode='agent' and reminded_at is not null and source <> 'eval'
         and last_agent_at < now() - make_interval(mins => $1) order by last_agent_at limit 50`, [config.handoffMinutes]);
    return this.each(rows, (r) => this.followUps.giveToDesk(r.id));
  }

  /**
   * The TMS adds new NDRs at the end of its list, so every run starts at the
   * last page and walks back until nothing is new. One more page of the whole
   * list is then re-read in turn, to catch changes and anything missed.
   */
  private async syncNdrs() {
    if (!config.tmsApiKey) return 'no TMS_API_KEY';
    const tenant = await this.tms.registerTenant(config.tmsApiKey);
    const tms = await this.tms.clientFor(tenant, { background: true, deadlineMs: 20_000 });
    let created = 0;
    const read = async (number: number) => {
      const page = await tms.ndrPage(number);
      let fresh = 0;
      for (const ndr of page.data) if (await this.shipments.save(tenant, ndr)) fresh++;
      created += fresh;
      return { ...page, fresh };
    };

    const sweepPage = (await this.db.getKv<number>('sync_page')) || 1;
    const sweep = await read(sweepPage);
    await this.db.setKv('sync_page', sweep.next_page || 1);

    let last = Math.ceil((sweep.total ?? 0) / NDRS_PER_PAGE);
    for (let i = 1; i < PAGES_PER_TICK && last >= 1; i++, last--) {
      if (last === sweepPage) continue;
      const page = await read(last);
      if (page.fresh < page.data.length) break; // reached NDRs we already had
    }
    return created;
  }

  /** Opens chats: first those that can still make the 30-minute target, the most urgent leading. */
  private async outreach() {
    if (!config.autoOutreach || !config.tmsApiKey || !messagingHours()) return 0;
    const tenant = await this.tms.registerTenant(config.tmsApiKey);
    const rows = await this.db.query<{ data: Ndr }>(
      `select n.data from ndrs n where n.tenant=$1 and n.status='open'
         and n.attempted_at > now() - make_interval(hours => $3)
         and not exists (select 1 from conversations c where c.tenant=n.tenant and c.awb=n.awb)
       order by n.attempted_at < now() - interval '30 minutes', n.attempted_at limit $2`,
      [tenant, config.outreachPerTick, config.outreachMaxAgeHours]);
    return this.each(rows, ({ data }) => this.conversations.start(tenant, data.awb, { source: 'pilot', background: true, known: data }));
  }

  /** One failing item never stops the others. Returns how many worked. */
  private async each<T>(rows: T[], work: (row: T) => Promise<unknown>) {
    let done = 0;
    for (const row of rows) {
      try {
        await work(row);
        done++;
      } catch (error) {
        log('job.item_failed', { reason: messageOf(error) });
      }
    }
    return done;
  }
}

const messagingHours = () => {
  const hour = istHour(Date.now());
  return hour >= config.outreachStartHour && hour < config.outreachEndHour;
};
