import { Injectable } from '@nestjs/common';
import { decrypt, encrypt, hash } from '../common/secrets.js';
import { DatabaseService } from '../database/database.service.js';
import { RateLimitService } from './rate-limit.service.js';
import { TmsClient, type TmsOptions } from './tms.client.js';

/** Stores TMS keys (encrypted) and hands out clients. One key = one tenant. */
@Injectable()
export class TmsService {
  constructor(private readonly db: DatabaseService, private readonly limiter: RateLimitService) {}

  async registerTenant(apiKey: string): Promise<string> {
    const id = hash(apiKey);
    // Overwriting lets a server with a new APP_SECRET read the key again.
    await this.db.query('insert into tenants (id, key_enc) values ($1,$2) on conflict (id) do update set key_enc = excluded.key_enc', [id, encrypt(apiKey)]);
    return id;
  }

  async clientFor(tenant: string, options?: TmsOptions): Promise<TmsClient> {
    const row = await this.db.one<{ key_enc: string }>('select key_enc from tenants where id=$1', [tenant]);
    if (!row) throw new Error('Unknown tenant');
    return new TmsClient(decrypt(row.key_enc), this.limiter, options);
  }
}
