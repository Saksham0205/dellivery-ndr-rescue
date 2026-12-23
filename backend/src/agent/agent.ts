// The conversation policy. Input: what the customer said. Output: what we reply.
// All knowledge about databases and HTTP lives in the `io` object:
//   io.write(action, body)  -> {ok, data} | {pending} | {error}
//   io.checkPincode(pin)    -> 'ok' | 'invalid' | 'unserviceable' | 'unknown'
//   io.askModel(text, ctx)  -> {facts, usd} | null
//
// Rule that everything here protects: apart from STOP, nothing is written to the
// TMS until the customer has said yes to a summary of exactly that change.
import { allowedLanguage, brandConfig, type AgentAction } from './brands.js';
import { config } from '../config/config.js';
import { dayName, say, slotName, type ReplyKey, type ReplyParams } from './replies.js';
import { cityForPincode } from './language/address.js';
import { understand } from './language/rules.js';
import { dateProblem, earliest, openDates } from './language/when.js';
import type {
  AgentConversation as Conversation, AgentIo, Booking, ConversationState, Draft, Expecting, Ndr, Shipment, Understanding, WriteAction, WriteBody,
} from './types.js';

export function openConversation(conv: Conversation, ndr: Ndr, shipment: Shipment | null, now: number): string[] {
  const s: ConversationState = { draft: {}, awaiting: null, misses: 0, notes: [] };
  conv.state = s;
  const v = voice(conv, ndr, now);
  const hello = v.say('hello', { formal: brandConfig(ndr.brand).tone === 'formal' });

  if (shipment?.next_attempt) {
    s.booked = shipment.next_attempt;
    conv.status = 'resolved';
    return [`${hello} ${v.say('open_booked', { when: `${dayName(conv.lang, s.booked.date, now)}, ${slotName(conv.lang, s.booked.slot)}` })}`];
  }
  if (/^RTO/.test(shipment?.status || '')) {
    s.returned = true;
    conv.status = 'resolved';
    return [`${hello} ${v.say('open_returning')}`];
  }
  const openings: Record<string, [ReplyKey, ConversationState['awaiting']]> = {
    CUSTOMER_NOT_REACHABLE: ['open_unreachable', null],
    ADDRESS_ISSUE: ['open_address', null],
    FUTURE_DELIVERY_REQUESTED: ['open_future', null],
    CUSTOMER_REFUSED: ['open_refused', 'want'],
    COD_NOT_READY: ['open_cod', brandConfig(ndr.brand).actions.includes('prepaid') ? 'prepaid_offer' : null],
  };
  const [opening, awaiting] = openings[ndr.reason_code] || ['open_unreachable', null];
  s.awaiting = awaiting;
  return [`${hello} ${v.say(opening)}\n${nextQuestion(conv, ndr, now)}\n\n${v.say('footer')}`];
}

export function reminderText(conv: Conversation, ndr: Ndr, now: number) {
  return `${say(conv.lang, 'reminder')} ${nextQuestion(conv, ndr, now)}`;
}

export async function reply(conv: Conversation, ndr: Ndr, text: string, io: AgentIo, now: number): Promise<string[]> {
  if (conv.status === 'opted_out') return []; // nothing, ever again
  const s = conv.state;
  let p = understand(text, { now, lang: conv.lang, expecting: expecting(conv, ndr, text) });

  if ((p.empty || p.long) && !p.optOut) {
    const second = await io.askModel?.(text, { now, ndr, question: s.awaiting || (s.draft.wantAddress ? 'their address' : 'a delivery day and time') });
    if (second) {
      conv.llm_usd += second.usd;
      if (second.facts) p = { ...p, refuse: false, online: false, cash: false, human: false, want: false, yes: false, no: false, ...second.facts };
    }
  }
  conv.lang = allowedLanguage(ndr.brand, p.lang);
  const v = voice(conv, ndr, now);
  const ask = () => nextQuestion(conv, ndr, now);
  const handOff = (key: ReplyKey = 'handoff') => {
    const already = conv.status === 'needs_human';
    conv.status = 'needs_human';
    return already && key === 'handoff' ? [] : [v.say(key)];
  };

  // 1. Safety first ---------------------------------------------------------
  if (p.optOut) {
    conv.status = 'opted_out';
    conv.outcome = 'opt_out';
    await io.write('opt-out', {});
    return [v.say('opt_out')];
  }
  const actionable = p.date || p.slot || p.anytime || p.refuse || p.online || p.cash || p.address || p.want || p.yes || p.human || p.paid || p.status || p.money;
  if (p.abuse && !actionable) {
    if (conv.status === 'closed') return [];
    if (conv.status === 'active') Object.assign(conv, { status: 'closed', outcome: 'abuse' });
    return [v.say('abuse', { contact: config.opsContact })];
  }
  if (conv.status === 'closed') conv.status = 'active'; // they came back with something we can act on

  const lead: string[] = [];
  if (p.money) lead.push(v.say('no_promise'));
  if (p.human) return [...lead, ...handOff()];
  if (p.paid && !s.paidLink) return [...lead, ...handOff()]; // a COD order they say is paid: a person must look
  for (const note of p.notes) if (!s.notes.includes(note)) s.notes.push(note);

  // 2. Take in what they told us ----------------------------------------------
  const d = s.draft;
  const wasConfirming = s.awaiting === 'confirm';
  const before = JSON.stringify(d);

  if (p.refuse) {
    if (wasConfirming && d.rto && !p.money) return commit(conv, ndr, io, now, lead); // "yes, cancel it"
    if (s.returned) return [...lead, v.say('done_rto')];
    if (!allowed(ndr, 'rto')) return [...lead, ...handOff('not_allowed')];
    s.draft = { rto: true, reason: p.notOrdered ? 'Customer says not ordered' : 'Customer refused' };
    s.awaiting = 'confirm';
    if (p.notOrdered) lead.push(v.say('maybe_family'));
    return [join(lead, ask())];
  }
  if (d.rto && (p.want || p.date || p.slot || p.address || p.online)) delete d.rto;

  if (p.online) {
    if (s.paidLink) lead.push(v.say('done_prepaid', { link: s.paidLink }));
    else if (!allowed(ndr, 'prepaid')) return [...lead, ...handOff('not_allowed')];
    else d.prepaid = true;
  }
  if (p.cash) {
    delete d.prepaid;
    if (!s.booked) d.wantSlot = true;
  }

  if (p.address || p.addressWrong) {
    if (!allowed(ndr, 'address')) return [...lead, ...handOff('not_allowed')];
    const problem = await takeAddress(d, p, ndr, io);
    if (problem) {
      s.awaiting = null;
      takeWhen(d, p, now, s.booked);
      return [join(lead, v.say(problem.key, { pin: problem.pin }))];
    }
  }

  if (p.date || p.slot || p.anytime || p.deniedDay) {
    const problem = takeWhen(d, p, now, s.booked);
    if (problem) {
      s.awaiting = null;
      return [join(lead, v.say(problem), ask())];
    }
    // A parcel we could not find needs an address before a slot is any use. Ask once more, then trust them.
    if (addressOpen(conv, ndr) && !d.wantAddress) {
      if (p.addressOk || s.slotWithoutAddress) s.addressOk = true;
      else {
        s.slotWithoutAddress = true;
        d.wantAddress = true;
      }
    } else if (d.wantAddress && s.slotWithoutAddress && !d.line1 && !d.pincode && !d.landmark) {
      s.addressOk = true;
      delete d.wantAddress;
    }
  }
  if (p.addressOk) {
    s.addressOk = true;
    if (!d.line1) delete d.wantAddress;
    if (!s.booked) d.wantSlot = true;
  }
  const changed = JSON.stringify(s.draft) !== before;

  // 3. Yes and no, in the context of what we last asked ------------------------
  if (wasConfirming && !changed && !p.money && (p.yes || (p.online && d.prepaid && !d.wantSlot))) {
    return commit(conv, ndr, io, now, lead);
  }
  if (p.no && !changed) {
    if (wasConfirming) {
      s.draft = d.wantAddress ? { ...d, line1: null, area: null, landmark: null, noLandmark: false, pincode: null, lineWrong: true } : d.prepaid && !d.wantSlot ? {} : { wantSlot: true };
      s.awaiting = null;
      return [join(lead, v.say('change_what'), ask())];
    }
    if (s.awaiting === 'want') {
      s.draft = { rto: true, reason: 'Customer refused' };
      s.awaiting = 'confirm';
      return [join(lead, ask())];
    }
    if (s.awaiting === 'prepaid_offer') {
      s.awaiting = null;
      d.wantSlot = true;
      return [join(lead, ask())];
    }
    if (d.wantAddress && missingAddress(d) === 'landmark') {
      d.noLandmark = true;
      return [join(lead, ask())];
    }
  }
  if (p.yes && !changed && s.awaiting === 'prepaid_offer' && !p.money) {
    d.prepaid = true;
    return commit(conv, ndr, io, now, lead);
  }
  if ((p.yes || p.want) && !changed && (s.awaiting === 'want' || p.want)) {
    s.awaiting = null;
    if (!s.booked && !hasPlan(d)) addressOpen(conv, ndr) ? (d.wantAddress = true) : (d.wantSlot = true);
    return [join(lead, ask() || booked(conv, v))];
  }

  // 4. A plan is forming: ask for what is missing, or read it back ---------------
  if (changed || (hasPlan(s.draft) && (p.date || p.slot || p.address || p.online))) {
    s.misses = 0;
    s.awaiting = null;
    return [join(lead, ask())];
  }

  // 5. Small talk and questions --------------------------------------------------
  const settled = s.booked || s.returned;
  if (p.who) return [join(lead, v.say('who', { awb: ndr.awb }), settled ? '' : ask())];
  if (p.status) return [join(lead, settled ? booked(conv, v) : v.say('status'), settled ? '' : ask())];
  if (p.notes.length) {
    if (s.booked) return handOff(); // the courier's run sheet is already written
    return [join(lead, v.say('noted'), ask())];
  }
  if (p.money) return [join(lead, settled ? '' : ask())];
  if (settled && (p.yes || p.thanks || p.no)) return [v.say('welcome')];
  if (p.paid || p.thanks || p.hello || p.cash) return [join(lead, ask() || booked(conv, v))];

  s.misses += 1;
  if (conv.status === 'needs_human') return [];
  if (s.misses >= 3 && !settled) return handOff();
  return [join(v.say('redirect'), settled ? '' : ask())];
}

// --- acting on a confirmed plan ----------------------------------------------------

/** Turns the confirmed draft into TMS writes, in the order the courier needs them. */
function plannedWrites(draft: Draft, state: ConversationState, ndr: Ndr): [WriteAction, WriteBody][] {
  if (draft.rto) return [['rto', { reason: draft.reason! }]];
  const writes: [WriteAction, WriteBody][] = [];
  if (draft.wantAddress) {
    writes.push(['address', { line1: draft.line1!, landmark: draft.landmark || '', city: cityForPincode(draft.pincode) || ndr.address.city, pincode: draft.pincode! }]);
  }
  if (draft.prepaid) writes.push(['payment-mode', { mode: 'prepaid' }]);
  if (draft.wantSlot) writes.push(['reattempt', { date: draft.date!, slot: draft.slot!, note: ['Confirmed by customer on chat', ...state.notes].join('. ') }]);
  return writes;
}

async function commit(conv: Conversation, ndr: Ndr, io: AgentIo, now: number, lead: string[]): Promise<string[]> {
  const s = conv.state;
  const v = voice(conv, ndr, now);
  const out = [...lead];
  s.awaiting = null;
  s.misses = 0;
  let waiting = false;
  for (const [action, body] of plannedWrites(s.draft, s, ndr)) {
    const result = await io.write(action, body, { hold: waiting }); // keep the order when one is stuck
    if (result.pending) {
      waiting = true;
      forget(s.draft, action);
    } else if (result.ok) {
      out.push(settle(conv, ndr, action, body, result.data, now));
    } else {
      out.push(...rejected(conv, ndr, body, result.error, now));
      return out.filter(Boolean);
    }
  }
  if (waiting) out.push(v.say('delayed'));
  else {
    const question = nextQuestion(conv, ndr, now);
    if (question) out.push(question);
  }
  return [join(...out)];
}

/** Records one successful write on the conversation and returns the sentence for it. */
export function settle(conv: Conversation, ndr: Ndr, action: WriteAction, body: WriteBody, data: Partial<Shipment> | undefined, now: number): string {
  const s = conv.state;
  const v = voice(conv, ndr, now);
  forget(s.draft, action);
  if (action === 'reattempt') {
    Object.assign(s, { booked: { date: body.date, slot: body.slot } as Booking, returned: false });
    Object.assign(conv, { status: 'resolved', outcome: 'reattempt' });
    return v.say('done_slot', { day: dayName(conv.lang, body.date, now), slot: slotName(conv.lang, body.slot as Booking['slot']) });
  }
  if (action === 'rto') {
    Object.assign(s, { returned: true, booked: null, draft: {} });
    Object.assign(conv, { status: 'resolved', outcome: 'rto' });
    return v.say('done_rto');
  }
  if (action === 'address') {
    s.addressDone = true;
    if (conv.outcome !== 'reattempt') conv.outcome = 'address';
    if (!s.booked) s.draft.wantSlot = true;
    return v.say('done_address', { address: formatAddress(body) });
  }
  if (action === 'payment-mode') {
    s.paidLink = data?.payment_link || 'sent';
    if (conv.outcome !== 'reattempt') conv.outcome = 'prepaid';
    if (!s.booked) s.draft.wantSlot = true;
    return v.say('done_prepaid', { link: data?.payment_link });
  }
  return '';
}

function rejected(conv: Conversation, ndr: Ndr, body: WriteBody, error: string, now: number): string[] {
  const s = conv.state;
  const v = voice(conv, ndr, now);
  if (error === 'OPTED_OUT') {
    Object.assign(conv, { status: 'opted_out', outcome: 'opt_out' });
    return [];
  }
  if (error === 'NOT_SERVICEABLE' || /PINCODE/.test(error)) {
    delete s.draft.pincode;
    return [v.say('unserviceable', { pin: body.pincode })];
  }
  if (error === 'BAD_DATE' || error === 'BAD_SLOT') {
    Object.assign(s.draft, { date: null, wantSlot: true });
    return [v.say('ask_slot')];
  }
  conv.status = 'needs_human';
  return [v.say('write_failed')];
}

function forget(draft: Draft, action: WriteAction) {
  const fields: Partial<Record<WriteAction, (keyof Draft)[]>> = {
    reattempt: ['wantSlot', 'date', 'slot'], 'payment-mode': ['prepaid'], rto: ['rto', 'reason'],
    address: ['wantAddress', 'line1', 'area', 'landmark', 'noLandmark', 'pincode', 'lineWrong'],
  };
  for (const f of fields[action] ?? []) delete draft[f];
}

// --- filling the draft ----------------------------------------------------------------

async function takeAddress(d: Draft, p: Understanding, ndr: Ndr, io: AgentIo): Promise<{ key: ReplyKey; pin: string } | null> {
  d.wantAddress = true;
  if (p.lineWrong) d.lineWrong = true;
  const a = p.address || {};
  if (a.line1) d.line1 = !d.line1 && d.area && a.line1.length <= 8 ? `${a.line1}, ${d.area}` : a.line1;
  if (a.area && !a.line1) d.area = a.area;
  if (a.landmark) d.landmark = a.landmark;
  if (a.noLandmark) d.noLandmark = true;
  // They corrected only part of it: the street on file still stands, and is read back to them.
  if (!d.line1 && !d.area && !d.lineWrong && (a.pincode || a.landmark) && /\d/.test(ndr.address?.line1 || '')) d.line1 = ndr.address.line1;

  if (a.badPincode) {
    delete d.pincode;
    return { key: 'bad_pincode', pin: a.badPincode };
  }
  if (a.pincode && a.pincode !== d.pincode) {
    delete d.pincode;
    const verdict = await io.checkPincode(a.pincode);
    if (verdict === 'invalid') return { key: 'bad_pincode', pin: a.pincode };
    if (verdict === 'unserviceable') return { key: 'unserviceable', pin: a.pincode };
    if (verdict === 'unknown') return { key: 'pin_unchecked', pin: a.pincode };
    d.pincode = a.pincode;
  }
  return null;
}

function takeWhen(d: Draft, p: Understanding, now: number, current?: Booking | null) {
  if (!(p.date || p.slot || p.anytime || p.deniedDay)) return null;
  d.wantSlot = true;
  if (p.deniedDay && !p.date) d.date = null;
  if (p.slot) d.slot = p.slot;
  if (p.date) d.date = p.date;
  if (current && p.slot && !d.date && !p.deniedDay) d.date = current.date; // "make it evening" keeps the booked day
  if (current && p.date && !d.slot) d.slot = current.slot;
  if (p.anytime && (!d.date || !d.slot)) Object.assign(d, earliest(now, d.date, d.slot));
  const problem = d.date && dateProblem(d.date, d.slot, now);
  if (!problem) return null;
  if (problem === 'slot_over' && d.slot && !dateProblem(d.date!, null, now)) d.slot = null; // later today still works
  else d.date = null;
  return problem;
}

const missingAddress = (d: Draft) => (!d.line1 ? 'house' : !d.landmark && !d.noLandmark ? 'landmark' : !d.pincode ? 'pincode' : null);
const missingSlot = (d: Draft) => (!d.date && !d.slot ? 'both' : !d.date ? 'date' : !d.slot ? 'slot' : null);
const hasPlan = (d: Draft) => Boolean(d.rto || d.wantSlot || d.wantAddress || d.prepaid);
const allowed = (ndr: Ndr, action: AgentAction) => brandConfig(ndr.brand).actions.includes(action);
const addressOpen = (conv: Conversation, ndr: Ndr) => ndr.reason_code === 'ADDRESS_ISSUE' && !conv.state.addressDone && !conv.state.addressOk;

/** What part of an address the next message probably contains. */
function expecting(conv: Conversation, ndr: Ndr, text: string): Expecting {
  const { draft: d, awaiting } = conv.state;
  if (d.wantAddress) {
    const missing = missingAddress(d);
    if (awaiting === 'confirm') return /^\D{0,25}\d[\d ]{3,8}\D{0,12}$/.test(text) ? 'pincode' : null;
    if (missing === 'house' && !d.pincode && !d.landmark && !d.area) return 'address';
    // A bare number answers "pincode?" even if we are also missing something else.
    if (!d.pincode && /^\D{0,25}\d[\d ]{3,8}\D{0,12}$/.test(text)) return 'pincode';
    return missing;
  }
  return !d.rto && !awaiting && addressOpen(conv, ndr) ? 'address' : null;
}

// --- asking ------------------------------------------------------------------------------

/** The one thing we need from the customer now. Sets state.awaiting to match. */
function nextQuestion(conv: Conversation, ndr: Ndr, now: number): string {
  const s = conv.state;
  const d = s.draft;
  const v = voice(conv, ndr, now);
  const days = openDates(now).map((date) => dayName(conv.lang, date, now)).join(', ');

  if (d.rto) {
    s.awaiting = 'confirm';
    return v.say('confirm_rto');
  }
  if (d.wantAddress && missingAddress(d)) {
    const missing = missingAddress(d);
    s.awaiting = null;
    if (missing === 'house' && !d.landmark && !d.pincode && !d.area) return v.say('ask_address');
    return v.say(`ask_${missing}` as ReplyKey);
  }
  if (d.wantSlot && missingSlot(d)) {
    s.awaiting = null;
    const missing = missingSlot(d);
    if (missing === 'date') return v.say('ask_day', { slot: slotName(conv.lang, d.slot!), days });
    if (missing === 'slot') return v.say('ask_time', { day: dayName(conv.lang, d.date!, now) });
    return v.say('ask_slot', { days });
  }
  if (hasPlan(d)) {
    s.awaiting = 'confirm';
    const lines: string[] = [];
    if (d.wantAddress) lines.push(v.say('line_address', { address: formatAddress({ ...d, city: cityForPincode(d.pincode) || ndr.address.city }) }));
    if (d.prepaid) lines.push(v.say('line_prepaid'));
    if (d.wantSlot) lines.push(v.say('line_slot', { day: dayName(conv.lang, d.date!, now), slot: slotName(conv.lang, d.slot!) }));
    if (d.wantSlot && s.notes.length) lines.push(v.say('line_note', { note: s.notes.join('; ') }));
    return v.say('confirm', { lines });
  }
  if (s.booked || s.returned) return '';
  if (s.awaiting === 'want') return v.say('ask_want');
  if (s.awaiting === 'prepaid_offer') return v.say('offer_prepaid');
  if (addressOpen(conv, ndr)) return v.say('ask_address');
  return v.say('ask_slot', { days });
}

const booked = (conv: Conversation, v: Voice) => (conv.state.returned ? v.say('done_rto') : conv.state.booked ? v.say('status_booked', v.slot(conv.state.booked)) : v.say('status'));
const formatAddress = (a: { line1?: string | null; landmark?: string | null; city?: string; pincode?: string | null }) => [a.line1, a.landmark && `(${a.landmark})`, a.city, a.pincode].filter(Boolean).join(', ').replace(', (', ' (');
const join = (...parts: (string | string[])[]) => parts.flat().filter(Boolean).join('\n');

type Voice = ReturnType<typeof voice>;

/** say() with this shipment's details already filled in. */
function voice(conv: Conversation, ndr: Ndr, now: number) {
  const base = {
    name: (ndr.customer?.name || '').split(' ')[0],
    brand: ndr.brand, item: ndr.items?.[0]?.name || 'order', amount: ndr.cod_amount,
  };
  return {
    say: (key: ReplyKey, params?: ReplyParams) => say(conv.lang, key, {
      ...base,
      ...(key === 'ask_slot' && { days: openDates(now).map((d) => dayName(conv.lang, d, now)).join(', ') }),
      ...params,
    }),
    slot: ({ date, slot }: Booking) => ({ day: dayName(conv.lang, date, now), slot: slotName(conv.lang, slot) }),
  };
}
