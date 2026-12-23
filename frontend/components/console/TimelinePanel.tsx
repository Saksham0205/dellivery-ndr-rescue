import { dateTime } from '@/lib/format';
import { describe } from '@/lib/labels';
import type { TimelineEvent } from '@/lib/types';

export function TimelinePanel({ events }: { events: TimelineEvent[] }) {
  return (
    <div className="scroll">
      <ul className="timeline">
        {events.map((event) => {
          const { title, note, tone } = describe(event);
          return <li key={event.id} className={tone}><b>{title}</b><time dateTime={event.at}>{dateTime(event.at)}</time>{note && <small>{note}</small>}</li>;
        })}
      </ul>
    </div>
  );
}
