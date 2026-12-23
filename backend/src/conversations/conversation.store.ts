import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { sleep } from '../common/time.js';
import { DatabaseService } from '../database/database.service.js';
import type { Conversation, OutgoingMessage } from './conversation.types.js';

const LEASE_MS = 150_000;

/** Loading, locking, saving and messaging for one conversation. */
@Injectable()
export class ConversationStore {
  constructor(private readonly db: DatabaseService) {}

  /**
   * Runs `work` while holding the conversation. The lock is a lease in the
   * database, so one message is handled at a time across all server instances.
   */
  async withLock<T>(id: string, work: (conv: Conversation) => Promise<T>, { waitMs = 90_000 } = {}): Promise<T> {
    const giveUp = Date.now() + waitMs;
    let conv: Conversation | undefined;
    for (;;) {
      const now = Date.now();
      conv = await this.db.one<Conversation>('update conversations set locked_until=$2 where id=$1 and locked_until < $3 returning *', [id, now + LEASE_MS, now]);
      if (conv) break;
      if (!(await this.db.one('select 1 from conversations where id=$1', [id]))) throw new NotFoundException('No such conversation');
      if (Date.now() > giveUp) throw new ConflictException('Conversation is busy');
      await sleep(120);
    }
    try {
      return await work(conv);
    } finally {
      await this.db.query('update conversations set locked_until=0 where id=$1', [id]);
    }
  }

  async save(conv: Conversation) {
    await this.db.query(
      `update conversations set lang=$2, status=$3, mode=$4, outcome=$5, state=$6::jsonb, llm_usd=$7, messages_sent=$8,
         first_contact_at=$9, last_agent_at=$10, last_customer_at=$11, reminded_at=$12,
         resolved_at = case when $3 = 'resolved' then coalesce(resolved_at, now()) else resolved_at end, updated_at=now()
       where id=$1`,
      [conv.id, conv.lang, conv.status, conv.mode, conv.outcome, JSON.stringify(conv.state), conv.llm_usd, conv.messages_sent,
        conv.first_contact_at, conv.last_agent_at, conv.last_customer_at, conv.reminded_at],
    );
  }

  event(conv: Conversation, type: string, actor: string, detail: object = {}) {
    return this.db.addEvent({ tenant: conv.tenant, awb: conv.awb, conversationId: conv.id, type, actor, detail });
  }

  /** Sends texts to the customer: each becomes a message in the history. */
  async send(conv: Conversation, texts: string[], actor: 'agent' | 'desk' = 'agent', extra: object = {}): Promise<OutgoingMessage[]> {
    const sent = texts.filter(Boolean).map((text) => ({ text }));
    for (const { text } of sent) {
      await this.event(conv, 'message', actor, { text, ...extra });
      conv.messages_sent += 1;
    }
    if (sent.length) {
      conv.last_agent_at = new Date();
      conv.first_contact_at ??= conv.last_agent_at;
    }
    return sent;
  }

  async agentMessages(conv: Conversation): Promise<OutgoingMessage[]> {
    const rows = await this.db.query<{ text: string }>(
      `select detail->>'text' as text from events where conversation_id=$1 and type='message' and actor='agent' order by id`, [conv.id]);
    return rows.map(({ text }) => ({ text }));
  }
}
