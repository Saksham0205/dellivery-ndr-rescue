'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { count } from '@/lib/format';
import type { Metrics, ShipmentDetail, ShipmentList } from '@/lib/types';
import { usePolled } from '@/lib/usePolled';
import { VIEWS, type ViewId } from '@/lib/views';
import { Icon } from '../Icon';
import { Filters, NO_FILTERS } from './Filters';
import { MetricStrip } from './MetricStrip';
import { ShipmentRecord } from './ShipmentRecord';
import { ShipmentTable } from './ShipmentTable';
import { Sidebar } from './Sidebar';
import { TestNdrDialog } from './TestNdrDialog';

const PAGE_SIZE = 50;

export function Console({ onSignedOut }: { onSignedOut: () => void }) {
  const [view, setView] = useState<ViewId>('all');
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [awb, setAwb] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [sidebar, setSidebar] = useState(() => localStorage.getItem('sidebar') !== 'hidden');

  const source = view === 'eval' ? 'eval' : 'pilot';
  const status = view === 'all' || view === 'eval' ? '' : view;
  const search = useDebounced(new URLSearchParams({ ...filters, status, view: source, page: String(page) }).toString(), filters.q);
  const metrics = usePolled<Metrics>(`/ops/metrics?view=${source}`, onSignedOut);
  const totals = usePolled<Metrics>('/ops/metrics?view=pilot', onSignedOut);
  const list = usePolled<ShipmentList>(`/ops/shipments?${search}`, onSignedOut);
  const detail = usePolled<ShipmentDetail>(awb && `/ops/shipments/${awb}`, onSignedOut);

  const refresh = async () => {
    await Promise.all([metrics.reload(), totals.reload(), list.reload(), detail.reload()]);
  };
  const close = useCallback(() => setAwb(null), []);
  const changeView = (next: ViewId) => {
    setView(next);
    setPage(1);
    close();
  };

  useEffect(() => localStorage.setItem('sidebar', sidebar ? 'shown' : 'hidden'), [sidebar]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        setSidebar((shown) => !shown);
      }
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) close();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [close]);

  const filtered = Object.values(filters).some(Boolean);
  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE_SIZE));
  const empty = filtered ? 'No shipments match. Clear the filters to see more.'
    : view === 'eval' ? 'Conversations started by the automated tests will appear here.' : 'Nothing here right now.';
  const sidebarLabel = sidebar ? 'Hide sidebar' : 'Show sidebar';

  return (
    <div id="app" className={`app ${sidebar ? '' : 'no-sidebar'}`}>
      <Sidebar view={view} totals={totals.data} onView={changeView} onSignOut={async () => { await api('POST', '/logout'); onSignedOut(); }} />
      <main className="main">
        <header className="top">
          <button id="toggle-sidebar" className="quiet icon" type="button" aria-controls="sidebar" aria-expanded={sidebar} aria-label={sidebarLabel} title={`${sidebarLabel} (Ctrl+B)`} onClick={() => setSidebar(!sidebar)}>
            <Icon name="sidebar" />
          </button>
          <h1 id="title">{VIEWS.find((v) => v.id === view)!.label}</h1>
          <span id="total" className="total">{list.data && count(list.data.total)}</span>
          <button id="new-ndr" className="primary" onClick={() => setCreating(true)}><Icon name="plus" />New test NDR</button>
        </header>
        <MetricStrip metrics={metrics.data} />
        <Filters value={filters} onChange={(next) => { setFilters(next); setPage(1); }} />
        <ShipmentTable rows={list.data?.rows ?? null} selected={awb} onOpen={setAwb} empty={empty} />
        <footer className="pager">
          <span id="page">Page {page} of {pages}</span>
          <button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <button disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </footer>
      </main>
      {awb && detail.data && detail.current && <ShipmentRecord key={awb} detail={detail.data} onClose={close} refresh={refresh} />}
      {creating && <TestNdrDialog onClose={() => setCreating(false)} onCreated={(created) => { changeView('all'); setAwb(created); setCreating(false); }} />}
    </div>
  );
}

/** Holds `value` back for a moment while the person is typing `typed`; other changes pass at once. */
function useDebounced(value: string, typed: string) {
  const [settled, setSettled] = useState({ value, typed });
  useEffect(() => {
    const timer = setTimeout(() => setSettled({ value, typed }), 200);
    return () => clearTimeout(timer);
  }, [value, typed]);
  return typed === settled.typed ? value : settled.value;
}
