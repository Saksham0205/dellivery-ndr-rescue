import { ago, count } from '@/lib/format';
import { REASONS } from '@/lib/labels';
import type { ShipmentRow } from '@/lib/types';
import { Avatar } from '../Avatar';
import { StatusTag } from '../StatusTag';

interface Props { rows: ShipmentRow[] | null; selected: string | null; onOpen: (awb: string) => void; empty: string }

export function ShipmentTable({ rows, selected, onOpen, empty }: Props) {
  return (
    <div className="sheet">
      <table>
        <thead>
          <tr>
            <th>Customer</th><th>Status</th><th className="c-reason">Reason</th><th className="c-brand">Brand</th>
            <th className="c-last">Last message</th><th className="c-value num">Order value</th><th className="c-time num">Updated</th>
          </tr>
        </thead>
        <tbody>
          {rows?.map((row) => (
            <tr key={row.awb} aria-selected={row.awb === selected} onClick={() => onOpen(row.awb)}>
              <td><div className="who"><Avatar name={row.customer || 'Customer'} /><button type="button">{row.customer || 'Customer'}<small>{row.awb}</small></button></div></td>
              <td><StatusTag progress={row} /></td>
              <td className="c-reason">{REASONS[row.reason_code] ?? row.reason_code}</td>
              <td className="c-brand">{row.brand}</td>
              <td className="c-last">{(row.last_message ?? '').replace(/\s+/g, ' ')}</td>
              <td className="c-value num">₹{count(row.cod_amount ?? 0)}</td>
              <td className="c-time num">{ago(row.updated_at ?? row.attempted_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows?.length === 0 && <p className="empty">{empty}</p>}
    </div>
  );
}
