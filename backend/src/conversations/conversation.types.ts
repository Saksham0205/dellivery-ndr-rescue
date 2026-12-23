import type { AgentConversation } from '../agent/types.js';

export type ConversationSource = 'eval' | 'pilot';

/** One row of the conversations table. */
export interface Conversation extends AgentConversation {
  id: string;
  /** Secret part of the customer's chat link. */
  token: string;
  tenant: string;
  awb: string;
  source: ConversationSource;
  messages_sent: number;
  first_contact_at: Date | null;
  last_agent_at: Date | null;
  last_customer_at: Date | null;
  reminded_at: Date | null;
}
export interface OutgoingMessage { text: string }
