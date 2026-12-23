import type { IconName } from '@/components/Icon';

/** The saved views in the sidebar. `count` names the metric shown beside the label. */
export const VIEWS = [
  { id: 'all', label: 'All shipments', icon: 'list', count: 'ndrs', group: 'Shipments' },
  { id: 'needs_human', label: 'Needs a person', icon: 'person', count: 'needs_human' },
  { id: 'active', label: 'Waiting for customer', icon: 'clock' },
  { id: 'resolved', label: 'Resolved', icon: 'check', count: 'resolved' },
  { id: 'opted_out', label: 'Opted out', icon: 'block', count: 'opted_out' },
  { id: 'closed', label: 'Closed', icon: 'archive' },
  { id: 'not_contacted', label: 'Not contacted', icon: 'dashed' },
  { id: 'eval', label: 'Automated tests', icon: 'flask', group: 'Testing' },
] as const satisfies readonly { id: string; label: string; icon: IconName; count?: 'ndrs' | 'needs_human' | 'resolved' | 'opted_out'; group?: string }[];

export type ViewId = (typeof VIEWS)[number]['id'];
