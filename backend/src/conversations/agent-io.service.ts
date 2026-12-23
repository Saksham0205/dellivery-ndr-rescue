import { Injectable } from '@nestjs/common';
import type { AgentIo } from '../agent/types.js';
import { LlmService } from '../llm/llm.service.js';
import { TmsClient, TmsError } from '../tms/tms.client.js';
import { WritesService } from '../tms/writes.service.js';
import { ConversationStore } from './conversation.store.js';
import type { Conversation } from './conversation.types.js';

/** Connects the agent, which knows nothing about HTTP or SQL, to the real TMS and model. */
@Injectable()
export class AgentIoService {
  constructor(
    private readonly store: ConversationStore,
    private readonly writes: WritesService,
    private readonly llm: LlmService,
  ) {}

  create(conv: Conversation, tms: TmsClient): AgentIo {
    return {
      askModel: (text, context) => this.llm.read(text, context),
      write: async (action, body, { hold = false } = {}) => {
        const queued = await this.writes.queue(conv, action, body);
        return hold ? { pending: true } : this.writes.send(queued, tms);
      },
      checkPincode: async (pincode) => {
        try {
          const result = await tms.getPincode(pincode);
          const verdict = !result.valid ? 'invalid' : result.serviceable ? 'ok' : 'unserviceable';
          await this.store.event(conv, 'pincode.checked', 'system', { pincode, verdict });
          return verdict;
        } catch (error) {
          if (!(error instanceof TmsError)) throw error;
          return error.status >= 400 && error.status < 500 ? 'invalid' : 'unknown';
        }
      },
    };
  }
}
