import { Body, Controller, Get, HttpCode, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { MessageDto } from '../common/message.dto.js';
import type { Conversation } from '../conversations/conversation.types.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { ShipmentsService } from '../conversations/shipments.service.js';
import { DatabaseService } from '../database/database.service.js';

/** The customer's chat. The long random token in the link is their access. */
@Controller('api/chat/:token')
export class ChatController {
  constructor(
    private readonly db: DatabaseService,
    private readonly shipments: ShipmentsService,
    private readonly conversations: ConversationsService,
  ) {}

  @Get()
  async read(@Param('token') token: string, @Query('after') after?: string) {
    const conv = await this.find(token);
    const ndr = await this.shipments.load(conv);
    const messages = await this.db.query(
      `select id, at, actor, detail->>'text' as text from events where conversation_id=$1 and type='message' and id > $2 order by id`,
      [conv.id, Number(after) || 0]);
    return { brand: ndr.brand, awb: conv.awb, item: ndr.items?.[0]?.name, optedOut: conv.status === 'opted_out', messages };
  }

  @Post()
  @HttpCode(200)
  async write(@Param('token') token: string, @Body() { text }: MessageDto) {
    const conv = await this.find(token);
    if (text) await this.conversations.receive(conv.id, text);
    return { ok: true };
  }

  private async find(token: string): Promise<Conversation> {
    const conv = await this.db.one<Conversation>('select * from conversations where token=$1', [token]);
    if (!conv) throw new NotFoundException('This chat link is not valid');
    return conv;
  }
}
