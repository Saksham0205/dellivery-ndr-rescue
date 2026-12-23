import { Controller, Get } from '@nestjs/common';
import { config } from '../config/config.js';
import { DatabaseService } from '../database/database.service.js';

@Controller()
export class HealthController {
  constructor(private readonly db: DatabaseService) {}

  /** Is the process up? Never touches the database. */
  @Get('ping')
  ping() {
    return { ok: true };
  }

  /** Is everything it needs up too? */
  @Get('healthz')
  async check() {
    await this.db.query('select 1');
    return { ok: true, evalHooks: config.evalHooks, tmsConfigured: Boolean(config.tmsApiKey) };
  }
}
