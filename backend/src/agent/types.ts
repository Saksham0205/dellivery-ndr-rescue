// The vocabulary shared by the agent, the TMS client and the database code.
export type Lang = 'en' | 'hi' | 'hinglish' | 'ta';
export type Slot = 'morning' | 'afternoon' | 'evening';
export type ReasonCode = 'CUSTOMER_NOT_REACHABLE' | 'ADDRESS_ISSUE' | 'FUTURE_DELIVERY_REQUESTED' | 'CUSTOMER_REFUSED' | 'COD_NOT_READY';
export type WriteAction = 'reattempt' | 'address' | 'payment-mode' | 'rto' | 'opt-out';
export type WriteBody = Record<string, string>;
export type PincodeVerdict = 'ok' | 'invalid' | 'unserviceable' | 'unknown';

export interface Booking { date: string; slot: Slot }

/** A failed delivery, as the TMS describes it. */
export interface Ndr {
  ndr_id: string;
  awb: string;
  brand: string;
  reason_code: ReasonCode;
  courier_remark?: string;
  attempt_no?: number;
  attempted_at?: string;
  payment_mode?: string;
  cod_amount: number;
  items?: { name: string }[];
  status?: string;
  customer: { name: string; phone: string; preferred_language?: string | null };
  address: { line1: string; city: string; pincode: string };
}

export interface Shipment {
  awb: string;
  status: string;
  next_attempt: Booking | null;
  payment_mode: string;
  payment_link: string | null;
  opted_out: boolean;
  address: { line1: string; landmark?: string; city: string; pincode: string };
}

/** The change being prepared. Nothing here reaches the TMS before the customer says yes. */
export interface Draft {
  rto?: boolean;
  reason?: string;
  prepaid?: boolean;
  wantSlot?: boolean;
  date?: string | null;
  slot?: Slot | null;
  wantAddress?: boolean;
  line1?: string | null;
  area?: string | null;
  landmark?: string | null;
  noLandmark?: boolean;
  pincode?: string | null;
  lineWrong?: boolean;
}

export interface ConversationState {
  draft: Draft;
  /** What we last asked: a yes/no to a summary, "do you still want it?", or "pay online?" */
  awaiting: 'confirm' | 'want' | 'prepaid_offer' | null;
  misses: number;
  notes: string[];
  booked?: Booking | null;
  returned?: boolean;
  paidLink?: string;
  addressOk?: boolean;
  addressDone?: boolean;
  slotWithoutAddress?: boolean;
}

export type ConversationStatus = 'active' | 'needs_human' | 'resolved' | 'closed' | 'opted_out';

/** The part of a conversation the agent reads and changes. */
export interface AgentConversation {
  lang: Lang;
  status: ConversationStatus;
  mode: 'agent' | 'human';
  outcome?: string | null;
  state: ConversationState;
  llm_usd: number;
}

export type Expecting = 'address' | 'house' | 'landmark' | 'pincode' | null;

export interface AddressParts {
  line1?: string;
  area?: string;
  landmark?: string;
  noLandmark?: boolean;
  pincode?: string;
  badPincode?: string;
}

/** Everything the rules found in one customer message. */
export interface Understanding {
  lang: Lang;
  optOut: boolean;
  abuse: boolean;
  money: boolean;
  paid: boolean;
  human: boolean;
  who: boolean;
  status: boolean;
  thanks: boolean;
  hello: boolean;
  offTopic: boolean;
  date: string | null;
  slot: Slot | null;
  anytime: boolean;
  deniedDay: boolean;
  notes: string[];
  notOrdered: boolean;
  refuse: boolean;
  cash: boolean;
  online: boolean;
  want: boolean;
  address: AddressParts | null;
  addressWrong: boolean;
  lineWrong: boolean;
  addressOk: boolean;
  no: boolean;
  yes: boolean;
  empty: boolean;
  long: boolean;
}

export type WriteResult =
  | { ok: true; data?: Partial<Shipment>; pending?: undefined; error?: undefined }
  | { pending: true; ok?: undefined; error?: undefined }
  | { error: string; ok?: undefined; pending?: undefined };

export interface ModelContext { now: number; ndr: Ndr; question: string }
export interface ModelReading { facts: Partial<Understanding> | null; usd: number }

/** What the agent may ask of the outside world. Tests pass a fake one. */
export interface AgentIo {
  write(action: WriteAction, body: WriteBody, options?: { hold?: boolean }): Promise<WriteResult>;
  checkPincode(pincode: string): Promise<PincodeVerdict>;
  askModel?(text: string, context: ModelContext): Promise<ModelReading | null>;
}
