import type { EventDetail, Lang, Reason, Status, TimelineEvent } from './types';

export type Tone = 'info' | 'warn' | 'good' | 'bad' | '';

export const REASONS: Record<Reason, string> = {
  CUSTOMER_NOT_REACHABLE: 'Not reachable', ADDRESS_ISSUE: 'Address issue', FUTURE_DELIVERY_REQUESTED: 'Asked for later',
  CUSTOMER_REFUSED: 'Refused', COD_NOT_READY: 'Cash not ready',
};
export const LANGS: Record<Lang, string> = { en: 'English', hinglish: 'Hinglish', hi: 'Hindi', ta: 'Tamil' };
export const STATUSES: Record<Status, [label: string, tone: Tone]> = {
  active: ['Waiting for customer', 'info'], needs_human: ['Needs a person', 'warn'], resolved: ['Resolved', 'good'],
  closed: ['Closed', ''], opted_out: ['Opted out', 'bad'],
};
export const OUTCOMES: Record<string, string> = {
  reattempt: 'Re-attempt booked', rto: 'Return confirmed', address: 'Address updated, slot open', prepaid: 'Prepaid, slot open',
};

const reason = (code?: string) => REASONS[code as Reason] ?? code ?? '';

function change({ action, body = {} }: EventDetail): string {
  switch (action) {
    case 'reattempt': return `Re-attempt ${body.date}, ${body.slot}`;
    case 'address': return `Address: ${[body.line1, body.landmark, body.city, body.pincode].filter(Boolean).join(', ')}`;
    case 'payment-mode': return 'Switch to prepaid';
    case 'rto': return `Return to brand: ${body.reason}`;
    case 'opt-out': return 'Opt out of messages';
    default: return '';
  }
}

/** One timeline entry in words. */
export function describe({ type, actor, detail: d }: TimelineEvent): { title: string; note?: string; tone?: Tone } {
  const person = actor.replace('desk:', '');
  switch (type) {
    case 'ndr.received': return { title: 'Delivery failed', note: `${reason(d.reason)}. ${d.remark || ''} (attempt ${d.attempt})`, tone: 'bad' };
    case 'message': return { title: actor === 'agent' ? 'Agent wrote' : actor === 'customer' ? 'Customer wrote' : `Desk wrote${d.user ? ` (${d.user})` : ''}`, note: d.text };
    case 'pincode.checked': return { title: `Pincode ${d.pincode}`, note: d.verdict && { ok: 'We deliver here', invalid: 'Not a valid pincode', unserviceable: 'We do not deliver here' }[d.verdict] };
    case 'tms.write_queued': return { title: 'TMS change saved for sending', note: change(d) };
    case 'tms.write_done': return { title: 'TMS updated', note: change(d), tone: 'good' };
    case 'tms.write_delayed': return { title: 'TMS did not answer, will retry safely', note: change(d), tone: 'warn' };
    case 'tms.write_failed': return { title: `TMS rejected the change (${d.error})`, note: change(d), tone: 'bad' };
    case 'reminder.sent': return { title: 'Reminder sent' };
    case 'desk.took_over': return { title: 'Desk took over', note: person, tone: 'info' };
    case 'desk.released': return { title: 'Handed back to the agent', note: person };
    case 'desk.action': return { title: `Desk action by ${person}`, note: change(d), tone: 'info' };
    case 'conversation.status': return { title: `Status: ${d.to ? STATUSES[d.to][0] : ''}`, note: d.reason };
    case 'conversation.blocked': return { title: 'Not contacted', note: d.reason };
    default: return { title: type };
  }
}
