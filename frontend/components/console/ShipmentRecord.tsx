'use client';
import { useState } from 'react';
import type { ShipmentDetail } from '@/lib/types';
import { Avatar } from '../Avatar';
import { Icon } from '../Icon';
import { StatusTag } from '../StatusTag';
import { ConversationPanel } from './ConversationPanel';
import { DetailsPanel } from './DetailsPanel';
import { TimelinePanel } from './TimelinePanel';

const TABS = { chat: 'Conversation', timeline: 'Timeline', details: 'Details' };
type Tab = keyof typeof TABS;

interface Props { detail: ShipmentDetail; onClose: () => void; refresh: () => Promise<void> }

/** The panel for one shipment. */
export function ShipmentRecord({ detail, onClose, refresh }: Props) {
  const [tab, setTab] = useState<Tab>('chat');
  const { ndr, conversation, events } = detail;
  return (
    <section className="record" id="detail" aria-label="Shipment">
      <div className="record-top">
        <p>{ndr.awb}</p>
        {conversation && <a className="button" href={`/c/${conversation.token}`} target="_blank" rel="noopener"><Icon name="open" />Open customer chat</a>}
        <button className="quiet icon" type="button" aria-label="Close shipment" onClick={onClose}><Icon name="close" /></button>
      </div>
      <div className="summary">
        <Avatar name={ndr.customer.name} />
        <h2>{ndr.customer.name}</h2>
        <StatusTag progress={conversation} />
        <p>{ndr.items?.[0]?.name || 'Order'} from {ndr.brand}</p>
      </div>
      <div className="tabs" role="tablist">
        {(Object.keys(TABS) as Tab[]).map((id) => (
          <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={id === tab} onClick={() => setTab(id)}>{TABS[id]}</button>
        ))}
      </div>
      {/* Hidden, not removed, so a half-typed message survives a look at the timeline. */}
      <div className="panel" role="tabpanel" aria-labelledby="tab-chat" hidden={tab !== 'chat'}><ConversationPanel detail={detail} refresh={refresh} visible={tab === 'chat'} /></div>
      <div className="panel" role="tabpanel" aria-labelledby="tab-timeline" hidden={tab !== 'timeline'}><TimelinePanel events={events} /></div>
      <div className="panel" role="tabpanel" aria-labelledby="tab-details" hidden={tab !== 'details'}><DetailsPanel ndr={ndr} lang={conversation?.lang} /></div>
    </section>
  );
}
