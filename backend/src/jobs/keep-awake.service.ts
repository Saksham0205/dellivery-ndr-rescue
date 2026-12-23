import { Injectable } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { log, messageOf } from '../common/log.js';
import { config } from '../config/config.js';

/**
 * A free Render service sleeps after 15 minutes without a visitor and needs
 * about a minute to wake. Calling our own public address every 10 minutes
 * prevents that. /ping does not touch the database, so the database can sleep.
 */
@Injectable()
export class KeepAwakeService {
  @Interval(10 * 60_000)
  async ping() {
    if (!config.keepAwakeUrl) return;
    try {
      const response = await fetch(`${config.keepAwakeUrl}/ping`, { signal: AbortSignal.timeout(10_000) });
      if (!response.ok) log('keep_awake.failed', { status: response.status });
    } catch (error) {
      log('keep_awake.failed', { reason: messageOf(error) });
    }
  }
}
