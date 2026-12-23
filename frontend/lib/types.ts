// What the backend sends. See backend/src/ops/ops.queries.ts and chat.controller.ts.
export type Lang = 'en' | 'hinglish' | 'hi' | 'ta';
export type Reason = 'CUSTOMER_NOT_REACHABLE' | 'ADDRESS_ISSUE' | 'FUTURE_DELIVERY_REQUESTED' | 'CUSTOMER_REFUSED' | 'COD_NOT_READY';
export type Status = 'active' | 'needs_human' | 'resolved' | 'closed' | 'opted_out';
export type Actor = 'agent' | 'customer' | 'desk';

export interface Progress { status: Status | null; mode: 'agent' | 'human' | null; outcome: string | null }

export interface ShipmentRow extends Progress {
  awb: string;
  customer: string | null;
  brand: string;
  reason_code: Reason;
  cod_amount: number | null;
  last_message: string | null;
  updated_at: string | null;
  attempted_at: string;
}
export interface ShipmentList { rows: ShipmentRow[]; total: number; page: number }

export interface Metrics {
  ndrs: number; contacted: number; replied: number; resolved: number; rescued: number; returned: number; needs_human: number; opted_out: number;
  on_time_pct: number | null; rescued_pct: number | null; median_resolve_seconds: number | null; cost_per_rescue_inr: number | null;
  last_tick: string | null; configured: boolean;
}

export interface EventDetail {
  text?: string; user?: string; reason?: Reason | string; remark?: string; attempt?: number;
  pincode?: string; verdict?: 'ok' | 'invalid' | 'unserviceable';
  action?: string; body?: Record<string, string>; error?: string; to?: Status;
}
export interface TimelineEvent { id: number; at: string; type: string; actor: string; detail: EventDetail; conversation_id: string | null }

export interface Conversation extends Progress { id: string; token: string; status: Status; lang: Lang }

export interface Ndr {
  awb: string; brand: string; reason_code: Reason; courier_remark?: string; attempt_no?: number; attempted_at: string;
  payment_mode: string; cod_amount: number; items?: { name: string }[];
  customer: { name: string; phone: string };
  address: { line1: string; city: string; pincode: string };
}
export interface ShipmentDetail { ndr: Ndr; conversation?: Conversation; events: TimelineEvent[] }

export interface TmsShipment {
  status: string; payment_mode: string; opted_out: boolean;
  next_attempt: { date: string; slot: string } | null;
  address: { line1: string; landmark?: string; city: string; pincode: string };
}

export interface ChatMessage { id: number; at: string; actor: Actor; text: string }
export interface ChatPage { brand: string; awb: string; item?: string; optedOut: boolean; messages: ChatMessage[] }
