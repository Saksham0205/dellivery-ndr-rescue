'use client';
import { useEffect, useRef } from 'react';
import { api } from '@/lib/api';
import { dateTime } from '@/lib/format';
import type { ShipmentDetail } from '@/lib/types';
import { useAction } from '@/lib/useAction';
import { DeskControls } from './DeskControls';

const SPEAKERS: Record<string, string> = { agent: 'Agent', customer: 'Customer', desk: 'Desk' };

interface Props { detail: ShipmentDetail; refresh: () => Promise<void>; visible: boolean }

export function ConversationPanel({ detail: { ndr, conversation, events }, refresh, visible }: Props) {
  const messages = events.filter((e) => e.type === 'message' && e.conversation_id === conversation?.id);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages.length, visible]);

  return (
    <>
      <div className="scroll messages" ref={scroller}>
        {messages.map((m) => (
          <div key={m.id} className={`bubble ${m.actor}`}><div>{m.detail.text}</div><small>{SPEAKERS[m.actor]}, {dateTime(m.at)}</small></div>
        ))}
        {!messages.length && <p className="empty">{conversation ? 'No messages were sent.' : 'This customer has not been contacted yet.'}</p>}
      </div>
      <div className="composer">
        {!conversation ? <OneStep label="Start conversation" path={`/ops/shipments/${ndr.awb}/start`} refresh={refresh} />
          : conversation.status === 'opted_out' ? <p>This customer opted out. No one can message them.</p>
            : conversation.mode === 'agent' ? <OneStep label="Take over" path={`/ops/conversations/${conversation.id}/takeover`} refresh={refresh} note="The agent stays silent while you are in charge." />
              : <DeskControls conversationId={conversation.id} city={ndr.address.city} refresh={refresh} />}
      </div>
    </>
  );
}

function OneStep({ label, path, note, refresh }: { label: string; path: string; note?: string; refresh: () => Promise<void> }) {
  const { busy, error, run } = useAction();
  return (
    <>
      <p className="error" role="alert">{error}</p>
      <div className="actions">
        <button className="primary" disabled={busy} onClick={() => run(async () => { await api('POST', path); await refresh(); })}>{label}</button>
        {note && <p>{note}</p>}
      </div>
    </>
  );
}
