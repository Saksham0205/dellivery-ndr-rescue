import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { TmsModule } from '../tms/tms.module.js';
import { AgentIoService } from './agent-io.service.js';
import { ConversationStore } from './conversation.store.js';
import { ConversationsService } from './conversations.service.js';
import { DeskService } from './desk.service.js';
import { FollowUpService } from './follow-up.service.js';
import { RetentionService } from './retention.service.js';
import { ShipmentsService } from './shipments.service.js';

@Module({
  imports: [TmsModule, LlmModule],
  providers: [ConversationStore, ShipmentsService, AgentIoService, ConversationsService, DeskService, FollowUpService, RetentionService],
  exports: [TmsModule, ShipmentsService, ConversationsService, DeskService, FollowUpService, RetentionService],
})
export class ConversationsModule {}
