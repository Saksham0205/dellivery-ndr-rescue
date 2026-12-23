import { startScene, stopScene } from './login.js';

const $ = (id) => document.getElementById(id);
const REASONS = { CUSTOMER_NOT_REACHABLE: 'Not reachable', ADDRESS_ISSUE: 'Address issue', FUTURE_DELIVERY_REQUESTED: 'Asked for later', CUSTOMER_REFUSED: 'Refused', COD_NOT_READY: 'Cash not ready' };
const LANGS = { en: 'English', hinglish: 'Hinglish', hi: 'Hindi', ta: 'Tamil' };
const STATUS = {
  active: ['Waiting for customer', 'info'], needs_human: ['Needs a person', 'warn'], resolved: ['Resolved', 'good'],
  closed: ['Closed', ''], opted_out: ['Opted out', 'bad'],
};
const OUTCOMES = { reattempt: 'Re-attempt booked', rto: 'Return confirmed', address: 'Address updated, slot open', prepaid: 'Prepaid, slot open' };
const VIEWS = [
  { id: 'all', label: 'All shipments', icon: 'list', count: 'ndrs', group: 'Shipments' },
  { id: 'needs_human', label: 'Needs a person', icon: 'person', count: 'needs_human' },
  { id: 'active', label: 'Waiting for customer', icon: 'clock' },
  { id: 'resolved', label: 'Resolved', icon: 'check', count: 'resolved' },
  { id: 'opted_out', label: 'Opted out', icon: 'block', count: 'opted_out' },
  { id: 'closed', label: 'Closed', icon: 'archive' },
  { id: 'not_contacted', label: 'Not contacted', icon: 'dashed' },
  { id: 'eval', label: 'Automated tests', icon: 'flask', group: 'Testing' },
];
const state = { nav: 'all', page: 1, awb: null, tab: 'chat', draft: '', detail: null, tms: null, drawn: '' };
const source = () => (state.nav === 'eval' ? 'eval' : 'pilot');

/** Builds an element; text is always set as text, never as HTML. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in node ? (node[k] = v) : node.setAttribute(k, v);
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== ''));
  return node;
}
const ICONS = {
  parcel: 'm8 1.800 5.500 2.900v6.600L8 14.200l-5.500-2.900V4.700zM2.500 4.700 8 7.700l5.500-3M8 7.700v6.500', plus: 'M8 3.500v9M3.500 8h9', search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zm3.600-1.400L14 14',
  exit: 'M6 2.500H3.500v11H6M7 8h6.500M11 5.500 13.500 8 11 10.500', list: 'M2.500 4h11M2.500 8h11M2.500 12h11', person: 'M8 7.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM3 13.500c.5-2.500 2.500-3.700 5-3.700s4.500 1.200 5 3.700',
  clock: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 5v3.200l2 1.300', check: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM5.500 8.200l1.800 1.700 3.300-3.700', block: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM3.800 3.800l8.400 8.400',
  archive: 'M2 3h12v3H2zM3 6v7h10V6M6.500 9h3', dashed: 'M6 2.300a6 6 0 0 1 4 0M13 4.700a6 6 0 0 1 1 3.800M12.200 12.300A6 6 0 0 1 9 14M5.500 13.500a6 6 0 0 1-3-3M2 7a6 6 0 0 1 1.200-2.700',
  sidebar: 'M3.500 2.500h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zM6.500 2.500v11',
  flask: 'M6 2v4.500L2.700 12.300A1.200 1.200 0 0 0 3.700 14h8.600a1.200 1.200 0 0 0 1-1.700L10 6.500V2M5 2h6M4.500 10h7', close: 'm4 4 8 8M12 4l-8 8', open: 'M9.500 2.500h4v4M13.500 2.500 7.500 8.500M11.500 9.500v4h-9v-9h4',
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  for (const [k, v] of Object.entries({ width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true })) svg.setAttribute(k, v);
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}
for (const slot of document.querySelectorAll('[data-icon]')) slot.classList.contains('mark') ? slot.append(icon(slot.dataset.icon)) : slot.replaceWith(icon(slot.dataset.icon));

function avatar(name = '?') {
  const tint = [...name].reduce((sum, ch) => sum + ch.codePointAt(0), 0) % 6;
  return el('span', { className: `avatar t${tint}`, 'aria-hidden': 'true' }, name.split(/\s+/).slice(0, 2).map((w) => [...w][0] || '').join(''));
}
async function api(method, path, body) {
  const res = await fetch(`/api${path}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') showLogin();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}
const time = (at) => new Date(at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const ago = (at) => {
  const minutes = Math.max(0, (Date.now() - new Date(at)) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${Math.floor(minutes)} min ago`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)} h ago` : new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
};
const rupees = (n) => (n === null ? 'No data' : `₹${n.toFixed(2)}`);
const duration = (s) => (s === null ? 'No data' : s < 1 ? '<1 s' : s < 90 ? `${Math.round(s)} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);
const tag = (row) => {
  if (!row.status) return el('span', { className: 'tag' }, 'Not contacted');
  if (row.mode === 'human') return el('span', { className: 'tag warn' }, 'Desk is handling');
  const [label, tone] = STATUS[row.status];
  return el('span', { className: `tag ${tone}` }, OUTCOMES[row.outcome] && row.status !== 'needs_human' ? OUTCOMES[row.outcome] : label);
};

// --- sign in ---
function showLogin() { $('login').hidden = false; $('app').hidden = true; startScene(); }
$('login-form').onsubmit = async (e) => {
  e.preventDefault();
  const error = e.target.querySelector('.error');
  error.textContent = '';
  try {
    await api('POST', '/login', Object.fromEntries(new FormData(e.target)));
    boot();
  } catch (err) { error.textContent = err.message; }
};
$('logout').onclick = async () => { await api('POST', '/logout'); showLogin(); };

// --- sidebar and numbers ---
function showSidebar(show) {
  $('app').classList.toggle('no-sidebar', !show);
  const label = show ? 'Hide sidebar' : 'Show sidebar';
  const button = $('toggle-sidebar');
  button.setAttribute('aria-expanded', String(show));
  button.setAttribute('aria-label', label);
  button.title = `${label} (Ctrl+B)`;
  localStorage.setItem('sidebar', show ? 'shown' : 'hidden');
}
const toggleSidebar = () => showSidebar($('app').classList.contains('no-sidebar'));
$('toggle-sidebar').onclick = toggleSidebar;
addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'b' || $('app').hidden) return;
  e.preventDefault();
  toggleSidebar();
});
showSidebar(localStorage.getItem('sidebar') !== 'hidden');

function drawViews(m = state.metrics) {
  if (m) state.metrics = m;
  $('views').replaceChildren(...VIEWS.flatMap((v) => {
    const count = v.count && state.metrics?.[v.count];
    return [v.group ? el('h2', {}, v.group) : null, el('button', { className: 'quiet', type: 'button', 'aria-current': String(v.id === state.nav), onclick: () => { closeRecord(); setView(v.id); } },
      icon(v.icon), v.label, count ? el('span', { className: v.id === 'needs_human' ? 'alert' : '' }, count.toLocaleString('en-IN')) : null)].filter(Boolean);
  }));
}
async function loadMetrics() {
  const m = await api('GET', `/ops/metrics?view=${source()}`);
  if (source() === 'pilot') { if (JSON.stringify(m) !== JSON.stringify(state.metrics)) drawViews(m); }
  const cards = [
    ['Contacted', m.contacted, `of ${m.ndrs.toLocaleString('en-IN')} failed deliveries`],
    ['Replied', m.replied, m.contacted ? `${Math.round((100 * m.replied) / m.contacted)}% of contacted` : 'No chats yet'],
    ['Resolved', m.resolved, `${m.returned} confirmed as returns`],
    ['Rescued', m.rescued_pct === null ? '–' : `${m.rescued_pct.toFixed(0)}%`, `${m.rescued} re-attempts booked`],
    ['Time to resolve', m.median_resolve_seconds === null ? '–' : duration(m.median_resolve_seconds), 'Median, from first message'],
    ['Cost per rescue', m.cost_per_rescue_inr === null ? '–' : rupees(m.cost_per_rescue_inr), 'Target under ₹10'],
  ];
  $('metrics').replaceChildren(...cards.map(([label, value, note]) => el('div', { className: 'metric' }, el('span', {}, label), el('strong', {}, String(value)), el('small', {}, note))));
  $('health').textContent = !m.configured ? 'TMS key not set' : m.last_tick ? `TMS synced ${ago(m.last_tick).toLowerCase()}` : 'Waiting for first TMS sync';
}

// --- table ---
async function loadList() {
  const filters = Object.fromEntries(new FormData($('filters')));
  const nav = state.nav;
  const status = nav === 'all' || nav === 'eval' ? '' : nav;
  const data = await api('GET', `/ops/shipments?${new URLSearchParams({ ...filters, status, view: source(), page: state.page })}`);
  if (nav !== state.nav) return; // a slower answer for a view we have left
  const pages = Math.max(1, Math.ceil(data.total / 50));
  const filtered = Object.values(filters).some(Boolean);
  $('total').textContent = data.total.toLocaleString('en-IN');
  $('page').textContent = `Page ${data.page} of ${pages}`;
  $('prev').disabled = data.page <= 1;
  $('next').disabled = data.page >= pages;
  $('clear').hidden = !filtered;
  $('none').hidden = data.rows.length > 0;
  $('none').textContent = filtered ? 'No shipments match. Clear the filters to see more.' : nav === 'eval' ? 'Conversations started by the automated tests will appear here.' : 'Nothing here right now.';
  const focused = document.activeElement?.dataset?.awb;
  $('rows').replaceChildren(...data.rows.map((r) => el('tr', { 'aria-selected': String(r.awb === state.awb), onclick: () => open(r.awb) },
    el('td', {}, el('div', { className: 'who' }, avatar(r.customer), el('button', { type: 'button', 'data-awb': r.awb }, r.customer || 'Customer', el('small', {}, r.awb)))),
    el('td', {}, tag(r)),
    el('td', { className: 'c-reason' }, REASONS[r.reason_code] || r.reason_code),
    el('td', { className: 'c-brand' }, r.brand),
    el('td', { className: 'c-last' }, (r.last_message || '').replace(/\s+/g, ' ')),
    el('td', { className: 'c-value num' }, `₹${(r.cod_amount ?? 0).toLocaleString('en-IN')}`),
    el('td', { className: 'c-time num' }, ago(r.updated_at || r.attempted_at)))));
  if (focused) document.querySelector(`[data-awb="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}
$('filters').oninput = () => { state.page = 1; clearTimeout(state.typing); state.typing = setTimeout(() => loadList().catch(console.error), 200); };
$('filters').onsubmit = (e) => e.preventDefault();
$('clear').onclick = () => { $('filters').reset(); state.page = 1; loadList(); };
$('prev').onclick = () => { state.page--; loadList(); };
$('next').onclick = () => { state.page++; loadList(); };

// --- one shipment ---
async function open(awb) {
  Object.assign(state, { awb, tms: null, drawn: '', draft: '' });
  await loadDetail();
  loadList();
}
function closeRecord() {
  Object.assign(state, { awb: null, drawn: '', draft: '' });
  $('detail').hidden = true;
  for (const row of document.querySelectorAll('[aria-selected=true]')) if (row.tagName === 'TR') row.setAttribute('aria-selected', 'false');
}
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('ndr-dialog').open && state.awb) closeRecord(); });
async function loadDetail() {
  if (!state.awb) return;
  const awb = state.awb;
  const detail = await api('GET', `/ops/shipments/${awb}`);
  if (awb !== state.awb) return;
  const key = JSON.stringify([awb, detail.events.length, detail.conversation?.status, detail.conversation?.mode, state.tms, detail.writes.map((w) => w.status)]);
  if (key === state.drawn) return; // do not redraw under someone who is typing
  state.drawn = key;
  state.detail = detail;
  drawDetail();
}
const run = (work) => async (e) => {
  e?.preventDefault?.();
  const button = e?.submitter || e?.currentTarget;
  if (button) button.disabled = true;
  try { await work(e); } catch (err) { alertLine(err.message); } finally { if (button) button.disabled = false; }
};
const alertLine = (text) => { for (const box of $('detail').querySelectorAll('.error')) box.textContent = text; };

const EVENTS = {
  'ndr.received': (d) => ['Delivery failed', `${REASONS[d.reason] || d.reason}. ${d.remark || ''} (attempt ${d.attempt})`],
  message: (d, e) => [{ agent: 'Agent wrote', customer: 'Customer wrote', desk: `Desk wrote${d.user ? ` (${d.user})` : ''}` }[e.actor], d.text],
  'pincode.checked': (d) => [`Pincode ${d.pincode}`, { ok: 'We deliver here', invalid: 'Not a valid pincode', unserviceable: 'We do not deliver here' }[d.verdict]],
  'tms.write_queued': (d) => ['TMS change saved for sending', writeText(d)],
  'tms.write_done': (d) => ['TMS updated', writeText(d)],
  'tms.write_delayed': (d) => ['TMS did not answer, will retry safely', writeText(d)],
  'tms.write_failed': (d) => [`TMS rejected the change (${d.error})`, writeText(d)],
  'reminder.sent': () => ['Reminder sent', ''],
  'desk.took_over': (d, e) => ['Desk took over', e.actor.replace('desk:', '')],
  'desk.released': (d, e) => ['Handed back to the agent', e.actor.replace('desk:', '')],
  'desk.action': (d, e) => [`Desk action by ${e.actor.replace('desk:', '')}`, writeText(d)],
  'conversation.status': (d) => [`Status: ${STATUS[d.to]?.[0] || d.to}`, d.reason || ''],
  'conversation.blocked': (d) => ['Not contacted', d.reason],
};
function writeText({ action, body = {} }) {
  return {
    reattempt: `Re-attempt ${body.date}, ${body.slot}`, address: `Address: ${[body.line1, body.landmark, body.city, body.pincode].filter(Boolean).join(', ')}`,
    'payment-mode': 'Switch to prepaid', rto: `Return to brand: ${body.reason}`, 'opt-out': 'Opt out of messages',
  }[action];
}

const TONES = { 'ndr.received': 'bad', 'tms.write_done': 'good', 'tms.write_delayed': 'warn', 'tms.write_failed': 'bad', 'desk.took_over': 'info', 'desk.action': 'info' };

function drawDetail() {
  const { ndr, conversation: c, events } = state.detail;
  const post = (path, body) => async () => { await api('POST', path, body); await refresh(); };
  const facts = (pairs) => el('dl', { className: 'facts' }, pairs.filter(([, v]) => v).flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));

  const talk = events.filter((e) => e.type === 'message' && e.conversation_id === c?.id);
  const messages = el('div', { className: 'scroll messages' }, talk.length
    ? talk.map((e) => el('div', { className: `bubble ${e.actor}` }, el('div', {}, e.detail.text), el('small', {}, `${{ agent: 'Agent', customer: 'Customer', desk: 'Desk' }[e.actor]}, ${time(e.at)}`)))
    : el('p', { className: 'empty' }, c ? 'No messages were sent.' : 'This customer has not been contacted yet.'));

  const composer = el('div', { className: 'composer' }, el('p', { className: 'error', role: 'alert' }));
  if (!c) composer.append(el('div', { className: 'actions' }, el('button', { className: 'primary', onclick: run(post(`/ops/shipments/${ndr.awb}/start`)) }, 'Start conversation')));
  else if (c.status === 'opted_out') composer.append(el('p', {}, 'This customer opted out. No one can message them.'));
  else if (c.mode === 'agent') composer.append(el('div', { className: 'actions' }, el('button', { className: 'primary', onclick: run(post(`/ops/conversations/${c.id}/takeover`)) }, 'Take over'), el('p', {}, 'The agent stays silent while you are in charge.')));
  else drawDesk(composer, c, ndr, post);

  const timeline = el('div', { className: 'scroll' }, el('ul', { className: 'timeline' }, events.map((e) => {
    const [title, note] = (EVENTS[e.type] || (() => [e.type, '']))(e.detail, e);
    return el('li', { className: TONES[e.type] || '' }, el('b', {}, title), el('time', { dateTime: e.at }, time(e.at)), note ? el('small', {}, note) : null);
  })));

  const t = state.tms;
  const details = el('div', { className: 'scroll' },
    el('h3', {}, 'Failed delivery'),
    facts([['Reason', REASONS[ndr.reason_code]], ['Courier said', ndr.courier_remark], ['Attempt', String(ndr.attempt_no)], ['Failed at', time(ndr.attempted_at)],
      ['Item', ndr.items?.[0]?.name], ['Payment', `₹${ndr.cod_amount} ${ndr.payment_mode}`], ['Address', `${ndr.address.line1}, ${ndr.address.city}, ${ndr.address.pincode}`],
      ['Phone', ndr.customer.phone], ['Language', c && LANGS[c.lang]]]),
    el('h3', {}, 'Live TMS record'),
    t ? facts([['Status', t.status], ['Next attempt', t.next_attempt ? `${t.next_attempt.date}, ${t.next_attempt.slot}` : 'None'], ['Payment', t.payment_mode],
      ['Address', [t.address.line1, t.address.landmark, t.address.city, t.address.pincode].filter(Boolean).join(', ')], ['Opted out', t.opted_out ? 'Yes' : 'No']])
      : el('button', { onclick: run(async () => { state.tms = await api('GET', `/ops/shipments/${ndr.awb}/tms`); state.drawn = ''; await loadDetail(); }) }, 'Check TMS now'),
    el('p', { className: 'error', role: 'alert' }));

  const panels = { chat: el('div', { className: 'panel' }, messages, composer), timeline: el('div', { className: 'panel' }, timeline), details: el('div', { className: 'panel' }, details) };
  const tabs = Object.entries({ chat: 'Conversation', timeline: 'Timeline', details: 'Details' }).map(([id, label]) =>
    el('button', { type: 'button', role: 'tab', id: `tab-${id}`, 'data-tab': id, onclick: () => showTab(id) }, label));
  const showTab = (id) => {
    state.tab = id;
    for (const [key, panel] of Object.entries(panels)) panel.hidden = key !== id;
    for (const b of tabs) b.setAttribute('aria-selected', String(b.dataset.tab === id));
    if (id === 'chat') messages.scrollTop = messages.scrollHeight;
  };
  const typing = document.activeElement?.name === 'text' && $('detail').contains(document.activeElement);
  $('detail').replaceChildren(
    el('div', { className: 'record-top' }, el('p', {}, ndr.awb),
      c ? el('a', { className: 'button', href: `/c/${c.token}`, target: '_blank', rel: 'noopener' }, icon('open'), 'Open customer chat') : null,
      el('button', { className: 'quiet icon', type: 'button', 'aria-label': 'Close shipment', onclick: closeRecord }, icon('close'))),
    el('div', { className: 'summary' }, avatar(ndr.customer.name), el('h2', {}, ndr.customer.name), tag(c || {}), el('p', {}, `${ndr.items?.[0]?.name || 'Order'} from ${ndr.brand}`)),
    el('div', { className: 'tabs', role: 'tablist' }, tabs), ...Object.values(panels));
  $('detail').hidden = false;
  showTab(state.tab);
  if (typing) $('detail').querySelector('input[name=text]')?.focus();
}

function drawDesk(composer, c, ndr, post) {
  const field = (name, props = {}) => el('input', { name, required: true, 'aria-label': props.placeholder || name, ...props });
  const input = field('text', { placeholder: 'Write to the customer', maxLength: 1000, autocomplete: 'off', value: state.draft, oninput: () => { state.draft = input.value; } });
  composer.append(el('form', { onsubmit: run(async () => { await api('POST', `/ops/conversations/${c.id}/message`, { text: input.value }); input.value = state.draft = ''; await refresh(); }) }, input, el('button', { className: 'primary' }, 'Send')));

  const slot = el('form', { className: 'fields', hidden: true, onsubmit: run((e) => act('reattempt', e.target)) },
    field('date', { type: 'date', 'aria-label': 'Delivery date' }),
    el('select', { name: 'slot', 'aria-label': 'Slot' }, ['morning', 'afternoon', 'evening'].map((s) => el('option', {}, s))), el('button', { className: 'primary' }, 'Book re-attempt'));
  const address = el('form', { className: 'fields', hidden: true, onsubmit: run((e) => act('address', e.target)) },
    field('line1', { placeholder: 'House and street' }), field('landmark', { placeholder: 'Landmark', required: false }),
    field('city', { placeholder: 'City', value: ndr.address.city }), field('pincode', { placeholder: 'Pincode', pattern: '[1-9][0-9]{5}' }), el('button', { className: 'primary' }, 'Update address'));
  const rto = el('form', { className: 'fields', hidden: true, onsubmit: run((e) => act('rto', e.target)) }, field('reason', { placeholder: 'Reason for return' }), el('button', { className: 'danger' }, 'Confirm return'));
  const act = async (action, form) => {
    await api('POST', `/ops/conversations/${c.id}/action`, { action, ...(form && Object.fromEntries(new FormData(form))) });
    state.tms = null;
    await refresh();
  };
  const show = (form) => () => { for (const f of [slot, address, rto]) f.hidden = f !== form || !f.hidden; };
  composer.append(
    el('div', { className: 'actions' },
      el('button', { onclick: show(slot) }, 'Book re-attempt'), el('button', { onclick: show(address) }, 'Update address'),
      el('button', { onclick: run(() => act('payment-mode')) }, 'Switch to prepaid'), el('button', { className: 'danger', onclick: show(rto) }, 'Return to brand'),
      el('button', { className: 'quiet', onclick: run(post(`/ops/conversations/${c.id}/release`)) }, 'Hand back to agent')),
    slot, address, rto);
}

// --- test NDR ---
const dialog = $('ndr-dialog');
$('new-ndr').onclick = () => dialog.showModal();
$('ndr-cancel').onclick = () => dialog.close();
$('ndr-form').onsubmit = async (e) => {
  e.preventDefault();
  const error = e.target.querySelector('.error');
  error.textContent = '';
  e.submitter.disabled = true;
  try {
    const { awb } = await api('POST', '/ops/sandbox-ndr', Object.fromEntries(new FormData(e.target)));
    dialog.close();
    await setView('all');
    await open(awb);
  } catch (err) { error.textContent = err.message; }
  e.submitter.disabled = false;
};

// --- keeping it live ---
async function setView(id) {
  Object.assign(state, { nav: id, page: 1 });
  $('title').textContent = VIEWS.find((v) => v.id === id).label;
  drawViews();
  await refresh();
}
const refresh = () => Promise.all([loadMetrics(), loadList(), loadDetail()]);

for (const [value, label] of Object.entries(REASONS)) {
  $('filters').reason.append(new Option(label, value));
  $('ndr-form').reason_code.append(new Option(label, value));
}
async function boot() {
  try { await setView(state.nav); } catch { return showLogin(); }
  $('login').hidden = true;
  stopScene();
  $('app').hidden = false;
  $('login-form').reset();
  const brands = await api('GET', '/ops/brands');
  $('filters').brand.replaceChildren(new Option('All brands', ''), ...brands.map((b) => new Option(b.name, b.name)));
  clearInterval(state.timer);
  state.timer = setInterval(() => { if (!document.hidden && !$('app').hidden) refresh().catch(() => {}); }, 4000);
}
boot();
