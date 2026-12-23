import { OUTCOMES, STATUSES } from '@/lib/labels';
import type { Progress } from '@/lib/types';

export function StatusTag({ progress }: { progress?: Progress }) {
  if (!progress?.status) return <span className="tag">Not contacted</span>;
  if (progress.mode === 'human') return <span className="tag warn">Desk is handling</span>;
  const [label, tone] = STATUSES[progress.status];
  const outcome = progress.status !== 'needs_human' && progress.outcome ? OUTCOMES[progress.outcome] : undefined;
  return <span className={`tag ${tone}`}>{outcome ?? label}</span>;
}
