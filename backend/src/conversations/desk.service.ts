import { ConflictException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { settle } from '../agent/agent.js';
import type { WriteAction, WriteBody } from '../agent/types.js';
import { TmsService } from '../tms/tms.service.js';
import { AgentIoService } from './agent-io.service.js';
import { ConversationStore } from './conversation.store.js';
import { ShipmentsService } from './shipments.service.js';

/** What a person on the NDR desk can do inside a conversation. */
@Injectable()
export class DeskService {
  constructor(
    private readonly store: ConversationStore,
    private readonly shipments: ShipmentsService,
    private readonly tms: TmsService,
    private readonly agentIo: AgentIoService,
  ) {}

  setMode(id: string, mode: 'agent' | 'human', user: string) {
    return this.store.withLock(id, async (conv) => {
      if (conv.mode === mode) return;
      conv.mode = mode;
      if (mode === 'agent' && conv.status === 'needs_human') conv.status = 'active';
      await this.store.event(conv, mode === 'human' ? 'desk.took_over' : 'desk.released', `desk:${user}`);
      await this.store.save(conv);
    });
  }

  message(id: string, text: string, user: string) {
    return this.store.withLock(id, async (conv) => {
      const ndr = await this.shipments.load(conv);
      if (conv.status === 'opted_out' || (await this.shipments.isOptedOut(conv, ndr))) {
        throw new ConflictException('This customer opted out. No messages can be sent.');
      }
      if (conv.mode !== 'human') throw new ConflictException('Take over the conversation first.');
      await this.store.send(conv, [text], 'desk', { user });
      await this.store.save(conv);
    });
  }

  /** Books, returns or corrects on the customer's behalf: same queue, same safety. */
  write(id: string, action: WriteAction, body: WriteBody, user: string): Promise<{ pending: boolean }> {
    return this.store.withLock(id, async (conv) => {
      const ndr = await this.shipments.load(conv);
      if (conv.mode !== 'human') throw new ConflictException('Take over the conversation first.');
      await this.store.event(conv, 'desk.action', `desk:${user}`, { action, body });
      const io = this.agentIo.create(conv, await this.tms.clientFor(conv.tenant, { deadlineMs: 25_000 }));
      const result = await io.write(action, body);
      if (result.error) throw new UnprocessableEntityException(`The TMS rejected this: ${result.error}`);
      if (result.ok) {
        const text = settle(conv, ndr, action, body, result.data, Date.now());
        if (!(await this.shipments.isOptedOut(conv, ndr))) await this.store.send(conv, [text]);
      }
      await this.store.save(conv);
      return { pending: Boolean(result.pending) };
    });
  }
}
