import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { ChatModule } from './chat/chat.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HooksModule } from './hooks/hooks.module.js';
import { JobsModule } from './jobs/jobs.module.js';
import { OpsModule } from './ops/ops.module.js';

@Module({ imports: [DatabaseModule, AuthModule, HooksModule, ChatModule, OpsModule, JobsModule] })
export class AppModule {}
