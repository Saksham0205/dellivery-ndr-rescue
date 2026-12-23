import { HttpException, Injectable } from '@nestjs/common';
import { hash } from '../common/secrets.js';
import { DatabaseService } from '../database/database.service.js';

const WINDOW_MS = 15 * 60_000;
const PER_ADDRESS = 5;
const IN_TOTAL = 50; // the address can be faked by someone calling the API directly, so there is also a limit for everyone
const EVERYONE = 'everyone';

/** Stops password guessing. Kept in the database, so a restart does not reset it. */
@Injectable()
export class SignInLimitService {
  constructor(private readonly db: DatabaseService) {}

  /**
   * Runs one sign-in attempt. It counts as a failure before the password is
   * checked, so guesses sent at the same moment cannot slip past the limit.
   */
  async attempt<T>(address: string, signIn: () => T): Promise<T> {
    const from = hash(address);
    const now = Date.now();
    await this.count(from, PER_ADDRESS, now);
    await this.count(EVERYONE, IN_TOTAL, now);
    const result = signIn(); // throws when the password is wrong, and the failure stays counted
    await this.db.query('delete from sign_in_failures where address = $1', [from]);
    await this.db.query('update sign_in_failures set times = array_remove(times, $2::bigint) where address = $1', [EVERYONE, now]);
    return result;
  }

  /** Checks and counts in one statement, so two attempts cannot both take the last place. */
  private async count(address: string, limit: number, now: number) {
    const counted = await this.db.one(
      `insert into sign_in_failures (address, times) values ($1, array[$2::bigint])
       on conflict (address) do update
         set times = array(select t from unnest(sign_in_failures.times) t where t > $3::bigint) || $2::bigint
         where (select count(*) from unnest(sign_in_failures.times) t where t > $3::bigint) < $4::int
       returning 1 as ok`, [address, now, now - WINDOW_MS, limit]);
    if (counted) return;
    const row = await this.db.one<{ oldest: string | null }>(
      'select (select min(t) from unnest(times) t where t > $2::bigint) as oldest from sign_in_failures where address = $1', [address, now - WINDOW_MS]);
    const minutes = Math.max(1, Math.ceil((Number(row?.oldest ?? now) + WINDOW_MS - now) / 60_000));
    throw new HttpException(`Too many wrong passwords. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`, 429);
  }

  /** Forgets addresses with no recent failures. Called by the jobs. */
  async cleanUp() {
    await this.db.query('delete from sign_in_failures where not exists (select 1 from unnest(times) t where t > $1::bigint)', [Date.now() - WINDOW_MS]);
  }
}
