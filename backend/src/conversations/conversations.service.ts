import { Injectable, NotFoundException } from '@nestjs/common';
import { openConversation, reply } from '../agent/agent.js';
import { allowedLanguage } from '../agent/brands.js';
import { understand } from '../agent/language/rules.js';
import { languages } from '../agent/replies.js';
import type { AgentIo, Lang, Ndr } from '../agent/types.js';
import { newId } from '../common/secrets.js';
import { DatabaseService } from '../database/database.service.js';
import { TmsError } from '../tms/tms.client.js';
import { TmsService } from '../tms/tms.service.js';
import { AgentIoService } from './agent-io.service.js';
import { ConversationStore } from './conversation.store.js';
import type { Conversation, ConversationSource, OutgoingMessage } from './conversation.types.js';
import { ShipmentsService } from './shipments.service.js';

/** The two things that start agent work: opening a chat, and a customer message. */
@Injectable()
export class ConversationsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly tms: TmsService,
    private readonly shipments: ShipmentsService,
    private readonly store: ConversationStore,
    private readonly agentIo: AgentIoService,
  ) {}

  /** `known` is an NDR the sync has just read; passing it saves a TMS call. */
  async start(tenant: string, awb: string, { source, background = false, known }: { source: ConversationSource; background?: boolean; known?: Ndr }): Promise<{ id: string; messages: OutgoingMessage[] }> {
    const tms = await this.tms.clientFor(tenant, { background });
    const [ndr, shipment] = await Promise.all([
      known ?? tms.getNdr(awb),
      tms.getShipment(awb).catch((error) => {
        if (error instanceof TmsError && error.status === 404) return null;
        throw error;
      }),
    ]);
    if (!ndr) throw new NotFoundException('No NDR for this shipment');
    if (!known) await this.shipments.save(tenant, ndr);
    await this.shipments.load({ tenant, awb }); // refuses if the data was deleted

    const id = newId('conv');
    const preferred = languages.find((lang) => lang === ndr.customer?.preferred_language) as Lang | undefined;
    // The unique index allows one live conversation per shipment, so a repeated
    // or simultaneous start returns the existing one and never greets twice.
    await this.db.query(
      `insert into conversations (id, token, tenant, awb, source, lang, status) values ($1,$2,$3,$4,$5,$6,'active')
       on conflict (tenant, awb) where status in ('active','needs_human') do nothing`,
      [id, newId('chat'), tenant, awb, source, allowedLanguage(ndr.brand, preferred)],
    );
    const live = await this.db.one<{ id: string }>(`select id from conversations where tenant=$1 and awb=$2 and status in ('active','needs_human')`, [tenant, awb]);

    return this.store.withLock(live?.id ?? id, async (conv) => {
      if (conv.first_contact_at || conv.status === 'opted_out') return { id: conv.id, messages: await this.store.agentMessages(conv) };
      if (shipment?.opted_out || (await this.shipments.isOptedOut(conv, ndr))) {
        Object.assign(conv, { status: 'opted_out', outcome: 'opt_out' });
        await this.store.event(conv, 'conversation.blocked', 'system', { reason: 'Customer has opted out' });
        await this.store.save(conv);
        return { id: conv.id, messages: [] };
      }
      const messages = await this.store.send(conv, openConversation(conv, ndr, shipment, Date.now()));
      await this.store.save(conv);
      return { id: conv.id, messages };
    });
  }

  /** Handles one customer message and returns the replies, after any TMS write has finished. */
  receive(id: string, text: string): Promise<OutgoingMessage[]> {
    return this.store.withLock(id, async (conv) => {
      const now = Date.now();
      await this.store.event(conv, 'message', 'customer', { text });
      conv.last_customer_at = new Date(now);

      // While a person is in charge the agent stays quiet, except for STOP.
      const silent = conv.status === 'opted_out' || (conv.mode === 'human' && !understand(text, { now, lang: conv.lang }).optOut);
      const messages = silent ? [] : await this.answer(conv, text, now);
      await this.store.save(conv);
      return messages;
    });
  }

  private async answer(conv: Conversation, text: string, now: number): Promise<OutgoingMessage[]> {
    const ndr = await this.shipments.load(conv);
    const outside = this.agentIo.create(conv, await this.tms.clientFor(conv.tenant));
    const io: AgentIo = {
      ...outside,
      write: async (action, body, options) => {
        // Block locally before calling the TMS: STOP must hold even if the TMS is down.
        if (action === 'opt-out') await this.shipments.optOut(conv, ndr);
        return outside.write(action, body, options);
      },
    };
    const before = conv.status;
    const messages = await this.store.send(conv, await reply(conv, ndr, text, io, now));
    if (conv.status !== before) await this.store.event(conv, 'conversation.status', 'agent', { from: before, to: conv.status, outcome: conv.outcome });
    return messages;
  }
}
