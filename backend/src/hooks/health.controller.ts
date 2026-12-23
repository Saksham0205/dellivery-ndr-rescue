import { Controller, Get } from '@nestjs/common';
import { config } from '../config/config.js';
import { DatabaseService } from '../database/database.service.js';

@Controller('healthz')
export class HealthController {
  constructor(private readonly db: DatabaseService) {}

  @Get()
  async check() {
    await this.db.query('select 1');
    return { ok: true, evalHooks: config.evalHooks, tmsConfigured: Boolean(config.tmsApiKey) };
  }
}
