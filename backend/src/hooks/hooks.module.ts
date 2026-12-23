import { Module } from '@nestjs/common';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { EvalController } from './eval.controller.js';
import { HealthController } from './health.controller.js';
import { WebhooksController } from './webhooks.controller.js';

@Module({ imports: [ConversationsModule], controllers: [EvalController, WebhooksController, HealthController] })
export class HooksModule {}
