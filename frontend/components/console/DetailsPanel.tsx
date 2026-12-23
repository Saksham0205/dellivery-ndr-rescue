'use client';
import { Fragment, useState } from 'react';
import { api } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { LANGS, REASONS } from '@/lib/labels';
import type { Lang, Ndr, TmsShipment } from '@/lib/types';
import { useAction } from '@/lib/useAction';

function Facts({ rows }: { rows: [label: string, value?: string | number][] }) {
  return <dl className="facts">{rows.map(([label, value]) => value ? <Fragment key={label}><dt>{label}</dt><dd>{value}</dd></Fragment> : null)}</dl>;
}

export function DetailsPanel({ ndr, lang }: { ndr: Ndr; lang?: Lang }) {
  const [live, setLive] = useState<TmsShipment | null>(null);
  const { busy, error, run } = useAction();
  const check = () => run(async () => setLive(await api<TmsShipment>('GET', `/ops/shipments/${ndr.awb}/tms`)));
  return (
    <div className="scroll">
      <h3>Failed delivery</h3>
      <Facts rows={[
        ['Reason', REASONS[ndr.reason_code]], ['Courier said', ndr.courier_remark], ['Attempt', ndr.attempt_no], ['Failed at', dateTime(ndr.attempted_at)],
        ['Item', ndr.items?.[0]?.name], ['Payment', `₹${ndr.cod_amount} ${ndr.payment_mode}`], ['Address', [ndr.address.line1, ndr.address.city, ndr.address.pincode].filter(Boolean).join(', ') || 'Deleted after the retention period'],
        ['Phone', ndr.customer.phone], ['Language', lang && LANGS[lang]],
      ]} />
      <h3>Live TMS record</h3>
      {live && <Facts rows={[
        ['Status', live.status], ['Next attempt', live.next_attempt ? `${live.next_attempt.date}, ${live.next_attempt.slot}` : 'None'], ['Payment', live.payment_mode],
        ['Address', [live.address.line1, live.address.landmark, live.address.city, live.address.pincode].filter(Boolean).join(', ')], ['Opted out', live.opted_out ? 'Yes' : 'No'],
      ]} />}
      <button className="check" disabled={busy} onClick={check}>{live ? 'Check again' : 'Check TMS now'}</button>
      <p className="error" role="alert">{error}</p>
    </div>
  );
}
