import { All, Controller, Headers, HttpCode, UnauthorizedException } from '@nestjs/common';
import { sameSecret } from '../common/secrets.js';
import { config } from '../config/config.js';
import { JobsService } from './jobs.service.js';

/** Lets an outside scheduler run the jobs on a host that sleeps. */
@Controller('api/tick')
export class TickController {
  constructor(private readonly jobs: JobsService) {}

  @All()
  @HttpCode(200)
  run(@Headers('authorization') authorization = '') {
    if (!sameSecret(authorization.replace(/^Bearer /, ''), config.cronSecret)) throw new UnauthorizedException('Bad cron secret');
    return this.jobs.tick();
  }
}
