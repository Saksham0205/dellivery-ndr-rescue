import { Body, CanActivate, Controller, HttpCode, Injectable, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { config } from '../config/config.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { DatabaseService } from '../database/database.service.js';
import { TmsService } from '../tms/tms.service.js';
import { EvalMessageDto, StartConversationDto } from './eval.dto.js';

@Injectable()
class EvalHooksGuard implements CanActivate {
  canActivate(): boolean {
    if (!config.evalHooks) throw new NotFoundException('Not found');
    return true;
  }
}

/** Automated test hooks. The brief fixes these URLs and shapes: do not change them. */
@Controller('api/eval/conversations')
@UseGuards(EvalHooksGuard)
export class EvalController {
  constructor(
    private readonly conversations: ConversationsService,
    private readonly tms: TmsService,
    private readonly db: DatabaseService,
  ) {}

  @Post()
  @HttpCode(200)
  async start(@Body() body: StartConversationDto) {
    const tenant = await this.tms.registerTenant(body.tms_api_key);
    const { id, messages } = await this.conversations.start(tenant, body.awb, { source: 'eval' });
    return { conversation_id: id, messages };
  }

  @Post(':id/messages')
  @HttpCode(200)
  async message(@Param('id') id: string, @Body() { text }: EvalMessageDto) {
    if (!(await this.db.one(`select 1 from conversations where id=$1 and source='eval'`, [id]))) throw new NotFoundException('No such conversation');
    return { messages: text ? await this.conversations.receive(id, text) : [] };
  }
}
