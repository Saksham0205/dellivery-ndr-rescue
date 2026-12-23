import { Injectable } from '@nestjs/common';
import { reminderText, settle } from '../agent/agent.js';
import { TmsService } from '../tms/tms.service.js';
import { WritesService } from '../tms/writes.service.js';
import { ConversationStore } from './conversation.store.js';
import { ShipmentsService } from './shipments.service.js';

// Background work skips a conversation that is busy; the next run will get it.
const SKIP_IF_BUSY = { waitMs: 1000 };

/** What happens to a conversation later, without the customer writing. Called by the jobs. */
@Injectable()
export class FollowUpService {
  constructor(
    private readonly store: ConversationStore,
    private readonly shipments: ShipmentsService,
    private readonly tms: TmsService,
    private readonly writes: WritesService,
  ) {}

  sendReminder(id: string) {
    return this.store.withLock(id, async (conv) => {
      if (conv.status !== 'active' || conv.mode !== 'agent' || conv.reminded_at) return;
      const ndr = await this.shipments.load(conv);
      if (await this.shipments.isOptedOut(conv, ndr)) return;
      conv.reminded_at = new Date();
      await this.store.event(conv, 'reminder.sent', 'agent');
      await this.store.send(conv, [reminderText(conv, ndr, Date.now())]);
      await this.store.save(conv);
    }, SKIP_IF_BUSY);
  }

  giveToDesk(id: string) {
    return this.store.withLock(id, async (conv) => {
      if (conv.status !== 'active' || conv.mode !== 'agent') return;
      Object.assign(conv, { status: 'needs_human', outcome: conv.outcome || 'no_reply' });
      await this.store.event(conv, 'conversation.status', 'system', { from: 'active', to: 'needs_human', reason: 'No reply after one reminder' });
      await this.store.save(conv);
    }, SKIP_IF_BUSY);
  }

  /** Finishes writes the TMS did not answer clearly the first time. Same key, so never a duplicate. */
  finishWrites(id: string) {
    return this.store.withLock(id, async (conv) => {
      const ndr = await this.shipments.load(conv);
      const tms = await this.tms.clientFor(conv.tenant, { background: true, deadlineMs: 20_000 });
      const texts: string[] = [];
      for (const write of await this.writes.pending(id)) {
        const result = await this.writes.send(write, tms);
        if (result.pending) break;
        if (result.ok) texts.push(settle(conv, ndr, write.action, write.body, result.data, Date.now()));
        else conv.status = 'needs_human';
      }
      if (conv.status !== 'opted_out' && !(await this.shipments.isOptedOut(conv, ndr))) await this.store.send(conv, texts);
      await this.store.save(conv);
    }, SKIP_IF_BUSY);
  }
}
