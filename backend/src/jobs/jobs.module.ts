import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { KeepAwakeService } from './keep-awake.service.js';
import { JobsService } from './jobs.service.js';
import { TickController } from './tick.controller.js';

@Module({ imports: [ScheduleModule.forRoot(), ConversationsModule], providers: [JobsService, KeepAwakeService], controllers: [TickController] })
export class JobsModule {}
