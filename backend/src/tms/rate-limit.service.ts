import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';

const WINDOW_MS = 60_000;

/**
 * Sliding 60-second window per TMS key, kept in Postgres so that every server
 * instance shares one budget. The check and the increment are a single
 * statement, so two instances cannot both take the last slot.
 */
@Injectable()
export class RateLimitService {
  constructor(private readonly db: DatabaseService) {}

  /** Returns 0 when a call may go now, otherwise how many ms to wait. */
  async takeSlot(keyHash: string, limit: number, now = Date.now()): Promise<number> {
    const taken = await this.db.query(
      `insert into rate_limits (key_hash, calls) values ($1, array[$2::bigint])
       on conflict (key_hash) do update
         set calls = array(select c from unnest(rate_limits.calls) c where c > $2::bigint - ${WINDOW_MS}) || $2::bigint
         where rate_limits.blocked_until <= $2::bigint
           and (select count(*) from unnest(rate_limits.calls) c where c > $2::bigint - ${WINDOW_MS}) < $3::int
       returning 1 as ok`,
      [keyHash, now, limit],
    );
    if (taken.length) return 0;

    const row = await this.db.one<{ calls: (string | number)[]; blocked_until: string | number }>('select calls, blocked_until from rate_limits where key_hash = $1', [keyHash]);
    const recent = row!.calls.map(Number).filter((c) => c > now - WINDOW_MS).sort((a, b) => a - b);
    const freeAt = recent.length >= limit ? recent[recent.length - limit] + WINDOW_MS : now;
    return Math.max(freeAt - now, Number(row!.blocked_until) - now, 25);
  }

  /** The TMS said 429: everyone sharing this key backs off until then. */
  async block(keyHash: string, until: number) {
    await this.db.query(
      `insert into rate_limits (key_hash, blocked_until) values ($1, $2)
       on conflict (key_hash) do update set blocked_until = greatest(rate_limits.blocked_until, excluded.blocked_until)`,
      [keyHash, until],
    );
  }
}
