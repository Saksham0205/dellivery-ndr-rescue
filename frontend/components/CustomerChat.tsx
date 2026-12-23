'use client';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { api, messageOf } from '@/lib/api';
import type { ChatPage } from '@/lib/types';

const EXAMPLES = ['Tomorrow evening', 'Kal nahi, parso subah', 'हाँ, सही है', 'நாளை மாலை வாருங்கள்', 'Yes', 'STOP'];
const EVERY_MS = 2500;
const clock = (at: string) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** What the customer sees when they open their chat link. */
export function CustomerChat({ token }: { token: string }) {
  const [chat, setChat] = useState<ChatPage | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [notSent, setNotSent] = useState('');
  const [offline, setOffline] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLElement>(null);

  const refresh = useCallback(async () => setChat(await api<ChatPage>('GET', `/chat/${token}`)), [token]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const loop = async () => {
      await refresh().then(() => setOffline(''), (error) => setOffline(messageOf(error)));
      if (!stopped) timer = setTimeout(loop, EVERY_MS);
    };
    void loop();
    return () => { stopped = true; clearTimeout(timer); };
  }, [refresh]);

  const status = notSent || offline || (sending ? 'typing…' : chat?.optedOut ? 'You have opted out of messages' : '');
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [chat?.messages.length, status]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    setNotSent('');
    setText('');
    try {
      await api('POST', `/chat/${token}`, { text: message });
      await refresh();
    } catch (error) {
      setText(message);
      setNotSent(`Not sent: ${messageOf(error)}. Please try again.`);
    }
    setSending(false);
  };

  return (
    <div className="phone">
      <header>
        <span className="mark" aria-hidden="true">{chat?.brand[0]}</span>
        <div>
          <h1>{chat ? `${chat.brand} via Dellivery` : 'Delivery chat'}</h1>
          <p>{chat ? `${chat.item}, ${chat.awb}. ` : ''}Simulated WhatsApp chat</p>
        </div>
      </header>
      <main ref={log} aria-live="polite">
        {chat?.messages.map((m) => (
          <div key={m.id} className={`msg ${m.actor === 'customer' ? 'customer' : ''}`}><div>{m.text}</div><small>{m.actor === 'desk' && 'Dellivery team, '}{clock(m.at)}</small></div>
        ))}
        {status && <div className="status">{status}</div>}
      </main>
      <div className="chips" aria-label="Example replies">
        {EXAMPLES.map((example) => <button key={example} type="button" onClick={() => { setText(example); input.current?.focus(); }}>{example}</button>)}
      </div>
      <form onSubmit={send}>
        <input ref={input} maxLength={1000} autoComplete="off" aria-label="Your message" placeholder="Type a message" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="primary">Send</button>
      </form>
    </div>
  );
}
