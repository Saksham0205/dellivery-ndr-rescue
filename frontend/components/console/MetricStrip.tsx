import { count, duration, rupees } from '@/lib/format';
import type { Metrics } from '@/lib/types';

const orDash = (value: number | null, show: (value: number) => string) => (value === null ? '–' : show(value));

export function MetricStrip({ metrics: m }: { metrics: Metrics | null }) {
  const cells: [label: string, value: string, note: string][] = m ? [
    ['Contacted', String(m.contacted), m.on_time_pct === null ? `of ${count(m.ndrs)} failed deliveries` : `${Math.floor(m.on_time_pct)}% of new ones in 30 min`],
    ['Replied', String(m.replied), m.contacted ? `${Math.round((100 * m.replied) / m.contacted)}% of contacted` : 'No chats yet'],
    ['Resolved', String(m.resolved), `${m.returned} confirmed as returns`],
    ['Rescued', orDash(m.rescued_pct, (n) => `${n.toFixed(0)}%`), `${m.rescued} re-attempts booked`],
    ['Time to resolve', orDash(m.median_resolve_seconds, duration), 'Median, from first message'],
    ['Cost per rescue', orDash(m.cost_per_rescue_inr, rupees), 'Target under ₹10'],
  ] : [];
  return (
    <section className="metrics" aria-label="Results">
      {cells.map(([label, value, note]) => <div className="metric" key={label}><span>{label}</span><strong>{value}</strong><small>{note}</small></div>)}
    </section>
  );
}
