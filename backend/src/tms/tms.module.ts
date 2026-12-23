import { Module } from '@nestjs/common';
import { RateLimitService } from './rate-limit.service.js';
import { TmsService } from './tms.service.js';
import { WritesService } from './writes.service.js';

@Module({ providers: [RateLimitService, TmsService, WritesService], exports: [RateLimitService, TmsService, WritesService] })
export class TmsModule {}
