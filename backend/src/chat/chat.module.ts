import { Module } from '@nestjs/common';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { ChatController } from './chat.controller.js';

@Module({ imports: [ConversationsModule], controllers: [ChatController] })
export class ChatModule {}
