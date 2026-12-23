import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { OpsController } from './ops.controller.js';
import { OpsQueries } from './ops.queries.js';

@Module({ imports: [AuthModule, ConversationsModule], controllers: [OpsController], providers: [OpsQueries] })
export class OpsModule {}
