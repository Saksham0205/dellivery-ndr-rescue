import { Fragment } from 'react';
import { ago, count } from '@/lib/format';
import type { Metrics } from '@/lib/types';
import { VIEWS, type ViewId } from '@/lib/views';
import { Icon } from '../Icon';

interface Props { view: ViewId; totals: Metrics | null; onView: (view: ViewId) => void; onSignOut: () => void }

export function Sidebar({ view, totals, onView, onSignOut }: Props) {
  const health = !totals ? '' : !totals.configured ? 'TMS key not set' : totals.last_tick ? `TMS synced ${ago(totals.last_tick).toLowerCase()}` : 'Waiting for first TMS sync';
  return (
    <aside className="sidebar" id="sidebar">
      <div className="brand"><span className="mark"><Icon name="parcel" /></span><strong>NDR Rescue</strong></div>
      <nav id="views" aria-label="Shipment views">
        {VIEWS.map((v) => {
          const total = 'count' in v && totals ? totals[v.count] : 0;
          return (
            <Fragment key={v.id}>
              {'group' in v && <h2>{v.group}</h2>}
              <button className="quiet" type="button" aria-current={v.id === view} onClick={() => onView(v.id)}>
                <Icon name={v.icon} />{v.label}
                {total > 0 && <span className={v.id === 'needs_human' ? 'alert' : ''}>{count(total)}</span>}
              </button>
            </Fragment>
          );
        })}
      </nav>
      <div className="foot">
        <p id="health">{health}</p>
        <button className="quiet" onClick={onSignOut}><Icon name="exit" />Sign out</button>
      </div>
    </aside>
  );
}
