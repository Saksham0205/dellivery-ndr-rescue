'use client';
import { type FormEvent, useState } from 'react';
import { api, formValues } from '@/lib/api';
import { useAction } from '@/lib/useAction';

type Action = 'reattempt' | 'address' | 'payment-mode' | 'rto';
interface Props { conversationId: string; city: string; refresh: () => Promise<void> }

/** What a person can do after taking over: write to the customer, or change the delivery. */
export function DeskControls({ conversationId, city, refresh }: Props) {
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState<Action | null>(null);
  const { busy, error, run } = useAction();
  const path = `/ops/conversations/${conversationId}`;
  const toggle = (action: Action) => setOpen(open === action ? null : action);

  const send = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await api('POST', `${path}/message`, { text: draft });
      setDraft('');
      await refresh();
    });
  };
  const act = (action: Action, values: Record<string, string> = {}) => run(async () => {
    await api('POST', `${path}/action`, { ...values, action });
    setOpen(null);
    await refresh();
  });
  const submit = (action: Action) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void act(action, formValues(event.currentTarget));
  };

  return (
    <>
      <p className="error" role="alert">{error}</p>
      <form onSubmit={send}>
        <input name="text" placeholder="Write to the customer" aria-label="Write to the customer" maxLength={1000} autoComplete="off" required value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button className="primary" disabled={busy}>Send</button>
      </form>
      <div className="actions">
        <button onClick={() => toggle('reattempt')}>Book re-attempt</button>
        <button onClick={() => toggle('address')}>Update address</button>
        <button disabled={busy} onClick={() => act('payment-mode')}>Switch to prepaid</button>
        <button className="danger" onClick={() => toggle('rto')}>Return to brand</button>
        <button className="quiet" disabled={busy} onClick={() => run(async () => { await api('POST', `${path}/release`); await refresh(); })}>Hand back to agent</button>
      </div>
      {open === 'reattempt' && (
        <form className="fields" onSubmit={submit('reattempt')}>
          <input name="date" type="date" aria-label="Delivery date" required />
          <select name="slot" aria-label="Slot"><option>morning</option><option>afternoon</option><option>evening</option></select>
          <button className="primary" disabled={busy}>Book re-attempt</button>
        </form>
      )}
      {open === 'address' && (
        <form className="fields" onSubmit={submit('address')}>
          <input name="line1" placeholder="House and street" aria-label="House and street" required />
          <input name="landmark" placeholder="Landmark" aria-label="Landmark" />
          <input name="city" placeholder="City" aria-label="City" defaultValue={city} required />
          <input name="pincode" placeholder="Pincode" aria-label="Pincode" pattern="[1-9][0-9]{5}" required />
          <button className="primary" disabled={busy}>Update address</button>
        </form>
      )}
      {open === 'rto' && (
        <form className="fields" onSubmit={submit('rto')}>
          <input name="reason" placeholder="Reason for return" aria-label="Reason for return" required />
          <button className="danger" disabled={busy}>Confirm return</button>
        </form>
      )}
    </>
  );
}
