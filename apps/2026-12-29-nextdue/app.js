/* Nextdue: renewals, services and warranties. All data in localStorage. */
(() => {
'use strict';
const KEY = 'nextdue.v1';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CATS = [
  { id: 'vehicle', label: 'Vehicle', icon: '🚗' },
  { id: 'home', label: 'Home & appliances', icon: '🏠' },
  { id: 'warranty', label: 'Warranties', icon: '🧾' },
  { id: 'docs', label: 'Documents & IDs', icon: '🪪' },
  { id: 'insurance', label: 'Insurance', icon: '🛡️' },
  { id: 'health', label: 'Health & pets', icon: '🩺' },
  { id: 'money', label: 'Subscriptions & bills', icon: '💳' },
  { id: 'other', label: 'Other', icon: '📌' },
];
const catOf = id => CATS.find(c => c.id === id) || CATS[CATS.length - 1];

// Templates: typical intervals. Users can edit everything.
const T = (name, cat, kind, len, unit, lead, extra = {}) => ({ name, cat, kind, len, unit, lead, emode: 'date', ...extra });
const TEMPLATES = [
  ['Vehicle', [
    T('Vehicle insurance', 'vehicle', 'expiry', 1, 'years', 30),
    T('PUC certificate', 'vehicle', 'expiry', 6, 'months', 7, { notes: 'The validity is printed on the certificate. It is often 6 months, but newer vehicles can get 1 year.' }),
    T('Car service', 'vehicle', 'repeat', 1, 'years', 15, { notes: 'Or every 10,000 km, whichever comes first.' }),
    T('Bike service', 'vehicle', 'repeat', 4, 'months', 7),
    T('Driving licence', 'vehicle', 'expiry', 20, 'years', 60),
  ]],
  ['Home', [
    T('AC service', 'home', 'repeat', 6, 'months', 10),
    T('RO / water purifier filter', 'home', 'repeat', 6, 'months', 10),
    T('Water tank cleaning', 'home', 'repeat', 6, 'months', 7),
    T('Pest control', 'home', 'repeat', 3, 'months', 7),
    T('Kitchen chimney cleaning', 'home', 'repeat', 3, 'months', 7),
    T('Inverter battery water top-up', 'home', 'repeat', 2, 'months', 5),
    T('Fire extinguisher refill', 'home', 'repeat', 1, 'years', 15),
  ]],
  ['Warranties', [
    T('Phone warranty', 'warranty', 'expiry', 1, 'years', 30, { emode: 'calc' }),
    T('Laptop warranty', 'warranty', 'expiry', 1, 'years', 30, { emode: 'calc' }),
    T('Appliance warranty', 'warranty', 'expiry', 1, 'years', 30, { emode: 'calc', notes: 'Compressors and motors often have longer cover. Check the warranty card.' }),
    T('AMC / extended warranty', 'warranty', 'expiry', 1, 'years', 30),
  ]],
  ['Documents', [
    T('Passport', 'docs', 'expiry', 10, 'years', 180, { notes: 'Many countries want 6 months of validity left when you travel.' }),
    T('Rent agreement', 'docs', 'expiry', 11, 'months', 30, { emode: 'calc' }),
    T('Visa / residence permit', 'docs', 'expiry', 1, 'years', 60),
  ]],
  ['Insurance', [
    T('Health insurance', 'insurance', 'expiry', 1, 'years', 30),
    T('Life / term insurance premium', 'insurance', 'repeat', 1, 'years', 15),
    T('Home insurance', 'insurance', 'expiry', 1, 'years', 30),
  ]],
  ['Health & pets', [
    T('Dental check-up', 'health', 'repeat', 6, 'months', 7),
    T('Eye check-up', 'health', 'repeat', 1, 'years', 14),
    T('Annual health check', 'health', 'repeat', 1, 'years', 14),
    T('Pet vaccination', 'health', 'repeat', 1, 'years', 14),
  ]],
  ['Subscriptions', [
    T('Annual subscription', 'money', 'repeat', 1, 'years', 7),
    T('Domain / website renewal', 'money', 'expiry', 1, 'years', 30),
    T('Gym membership', 'money', 'expiry', 3, 'months', 7, { emode: 'calc' }),
  ]],
];

/* ---------- dates (all YYYY-MM-DD, local calendar days, maths in UTC) ---------- */
const pad = n => String(n).padStart(2, '0');
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(Date.parse(s + 'T00:00:00Z'));
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const ms = s => Date.parse(s + 'T00:00:00Z');
const fromMs = t => { const d = new Date(t); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / 86400000);
const addDays = (s, n) => fromMs(ms(s) + n * 86400000);
function addPeriod(s, n, unit) {
  n = Number(n) || 0;
  if (unit === 'days') return addDays(s, n);
  const months = unit === 'years' ? n * 12 : n;
  const [y, m, d] = s.split('-').map(Number);
  const total = (m - 1) + months;
  const ny = y + Math.floor(total / 12), nm = ((total % 12) + 12) % 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${ny}-${pad(nm + 1)}-${pad(Math.min(d, last))}`;
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function fmt(s, withDay = true) {
  if (!isDate(s)) return '—';
  const d = new Date(ms(s));
  return `${withDay ? DOW[d.getUTCDay()] + ', ' : ''}${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
const periodText = (n, unit) => { n = Number(n); const u = unit.replace(/s$/, ''); return `${n} ${n === 1 ? u : u + 's'}`; };
function relText(d) {
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d === -1) return 'yesterday';
  if (d < 0) return `${-d} days ago`;
  if (d < 60) return `in ${d} days`;
  const mo = Math.round(d / 30.44);
  return mo < 24 ? `in about ${mo} months` : `in about ${(d / 365.25).toFixed(1).replace(/\.0$/, '')} years`;
}

/* ---------- money ---------- */
const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
const inrShort = n => n >= 100000 ? '₹' + (n / 100000).toFixed(n >= 1000000 ? 0 : 1).replace(/\.0$/, '') + 'L' : n >= 1000 ? '₹' + (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k' : '₹' + Math.round(n);

/* ---------- state ---------- */
let state = load();
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && Array.isArray(s.items)) return s; } catch (e) { /* ignore */ }
  return { v: 1, items: [] };
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('Could not save: storage is full or blocked.'); } }
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function computeDue(it) {
  if (it.kind === 'repeat') return isDate(it.start) && it.len > 0 ? addPeriod(it.start, it.len, it.unit) : '';
  if (it.emode === 'calc') return isDate(it.start) && it.len > 0 ? addPeriod(it.start, it.len, it.unit) : '';
  return isDate(it.due) ? it.due : '';
}
function statusOf(it, today = todayStr()) {
  const due = computeDue(it);
  if (!due) return { due: '', d: null, cls: 'ok' };
  const d = daysBetween(today, due);
  return { due, d, cls: d < 0 ? 'over' : d <= (Number(it.lead) || 0) ? 'soon' : 'ok' };
}

/* ---------- UI: list ---------- */
let filterCat = 'all', query = '';
function renderChips() {
  const used = new Set(state.items.map(i => i.cat));
  const chips = [{ id: 'all', label: 'All', icon: '' }, ...CATS.filter(c => used.has(c.id))];
  if (filterCat !== 'all' && !used.has(filterCat)) filterCat = 'all';
  $('#catChips').innerHTML = state.items.length < 2 ? '' : chips.map(c =>
    `<button class="chip" data-cat="${c.id}" aria-pressed="${filterCat === c.id}">${c.icon ? c.icon + ' ' : ''}${esc(c.label)}</button>`).join('');
}

function stubHtml(s) {
  if (s.d === null) return '<b>?</b><span>no date</span>';
  if (s.d === 0) return '<b>Today</b><span>due</span>';
  if (s.d < 0) return `<b>${-s.d}</b><span>${s.d === -1 ? 'day' : 'days'} late</span>`;
  if (s.d >= 120) { const mo = Math.round(s.d / 30.44); return `<b>${mo}</b><span>months left</span>`; }
  return `<b>${s.d}</b><span>${s.d === 1 ? 'day' : 'days'} left</span>`;
}

function cardHtml(it, s) {
  const c = catOf(it.cat);
  const when = s.due ? (s.d < 0 ? (it.kind === 'repeat' ? 'Was due ' : 'Expired ') : (it.kind === 'repeat' ? 'Due ' : 'Expires ')) + `<strong>${fmt(s.due)}</strong>` : 'No date set';
  const how = it.kind === 'repeat'
    ? `every ${periodText(it.len, it.unit)}${isDate(it.start) ? ` · last done ${fmt(it.start, false)}` : ''}`
    : it.emode === 'calc' && isDate(it.start) ? `${periodText(it.len, it.unit)} from ${fmt(it.start, false)}` : '';
  const extra = [it.cost > 0 ? inr(it.cost) : '', it.ref, it.who].filter(Boolean).map(esc).join(' · ');
  return `<article class="tag ${s.cls}" data-id="${it.id}">
    <div class="stub" aria-hidden="true">${stubHtml(s)}</div>
    <div class="tag-body">
      <div class="tag-title"><h3>${esc(it.name)}</h3><span class="pill">${c.icon} ${esc(c.label)}</span></div>
      <p class="tag-meta">${when}${s.due ? ` (${relText(s.d)})` : ''}${how ? ' · ' + how : ''}</p>
      ${extra ? `<p class="tag-meta">${extra}</p>` : ''}
      <div class="tag-actions">
        <button class="btn sm ${s.cls === 'ok' ? 'ghost' : 'accent'}" data-act="done">${it.kind === 'repeat' ? '✓ Mark done' : '↻ Renewed'}</button>
        <button class="btn sm ghost" data-act="edit">Edit</button>
        <button class="btn sm ghost" data-act="cal" aria-label="Add ${esc(it.name)} to calendar">📅 Calendar</button>
      </div>
    </div>
  </article>`;
}

function renderList() {
  const today = todayStr();
  const q = query.trim().toLowerCase();
  const rows = state.items
    .filter(i => filterCat === 'all' || i.cat === filterCat)
    .filter(i => !q || [i.name, i.ref, i.who, i.notes, catOf(i.cat).label].join(' ').toLowerCase().includes(q))
    .map(i => ({ it: i, s: statusOf(i, today) }))
    .sort((a, b) => (a.s.due || '9999') < (b.s.due || '9999') ? -1 : (a.s.due || '9999') > (b.s.due || '9999') ? 1 : a.it.name.localeCompare(b.it.name));
  const el = $('#list');
  if (!state.items.length) {
    el.innerHTML = `<div class="empty">
      <div class="art">🗓️</div>
      <h2>Never pay a lapse fine again</h2>
      <p>Add the dates that sneak up on you, like vehicle insurance, PUC, AC service, RO filter, warranties, passport or rent agreement. Nextdue shows what's due first and can put reminders in your phone's calendar.</p>
      <div class="row"><button class="btn primary" data-empty="add">+ Add your first date</button><button class="btn ghost" data-empty="demo">See an example list</button></div>
      <div class="ideas">${['Vehicle insurance', 'PUC certificate', 'AC service', 'RO / water purifier filter', 'Phone warranty', 'Passport'].map(n => `<button class="tpl" data-quick="${esc(n)}">${esc(n)}</button>`).join('')}</div>
    </div>`;
    return;
  }
  if (!rows.length) { el.innerHTML = `<div class="empty"><h2>Nothing matches</h2><p>No items match “${esc(query)}”${filterCat !== 'all' ? ' in ' + esc(catOf(filterCat).label) : ''}.</p><div class="row"><button class="btn ghost" data-empty="clear">Clear search</button></div></div>`; return; }
  const groups = [
    ['Overdue', 'renew or do these now', rows.filter(r => r.s.cls === 'over')],
    ['Due soon', 'inside your reminder window', rows.filter(r => r.s.cls === 'soon')],
    ['Coming up', 'nothing to do yet', rows.filter(r => r.s.cls === 'ok')],
  ];
  el.innerHTML = groups.filter(g => g[2].length).map(([h, sub, list]) =>
    `<h2 class="group-h">${h} <small>${list.length} · ${sub}</small></h2>${list.map(r => cardHtml(r.it, r.s)).join('')}`).join('');
}

/* ---------- year ahead ---------- */
function occurrences(it, from, to) {
  // Due dates of this item in [from, to). Overdue items count once, in the current month.
  const out = [];
  const s = statusOf(it, from);
  if (!s.due) return out;
  const len = Number(it.len) || 0, unit = it.unit || 'years';
  let d = s.due;
  if (d < from) { out.push({ date: from, overdue: true }); if (!len) return out; d = addPeriod(from, len, unit); }
  let guard = 0;
  while (d < to && guard++ < 400) {
    out.push({ date: d, overdue: false });
    if (!len) break;
    d = addPeriod(d, len, unit);
  }
  return out;
}
function yearData() {
  const today = todayStr();
  const [y, m] = today.split('-').map(Number);
  const months = Array.from({ length: 12 }, (_, i) => { const t = (m - 1) + i; return { y: y + Math.floor(t / 12), m: t % 12, rows: [], total: 0 }; });
  const end = addPeriod(`${y}-${pad(m)}-01`, 12, 'months');
  let noCost = 0;
  for (const it of state.items) {
    if (!(it.cost > 0)) { if (computeDue(it)) noCost++; continue; }
    for (const o of occurrences(it, today, end)) {
      const [oy, om] = o.date.split('-').map(Number);
      const b = months.find(x => x.y === oy && x.m === om - 1);
      if (b) { b.rows.push({ it, date: o.date, overdue: o.overdue }); b.total += Number(it.cost); }
    }
  }
  months.forEach(b => b.rows.sort((a, c) => a.date < c.date ? -1 : 1));
  return { months, total: months.reduce((a, b) => a + b.total, 0), noCost };
}
function renderYear() {
  const { months, total, noCost } = yearData();
  const max = Math.max(1, ...months.map(b => b.total));
  $('#yearChart').innerHTML = months.map((b, i) => `<button class="ybar ${b.total ? '' : 'zero'}" data-m="${i}" aria-label="${MON[b.m]} ${b.y}: ${inr(b.total)}">
    <em>${b.total ? inrShort(b.total) : ''}</em><i style="height:${Math.max(2, b.total / max * 120)}px"></i><small>${MON[b.m]}</small></button>`).join('');
  const body = months.filter(b => b.rows.length).map((b) => {
    const i = months.indexOf(b);
    return `<tr class="mh" id="ym-${i}"><td colspan="2">${MON[b.m]} ${b.y}</td><td class="num">${inr(b.total)}</td></tr>` +
      b.rows.map(r => `<tr><td>${esc(r.it.name)}${r.overdue ? ' <span class="pill">overdue</span>' : ''}</td><td>${fmt(r.date, false)}</td><td class="num">${inr(r.it.cost)}</td></tr>`).join('');
  }).join('');
  $('#yearList').innerHTML = !state.items.length
    ? '<p class="muted">Add items with a usual cost to see your renewal budget month by month.</p>'
    : (body ? `<table class="ytable"><thead><tr><th>Item</th><th>Due</th><th class="num">₹</th></tr></thead><tbody>${body}</tbody>
      <tfoot><tr><td colspan="2">Total, next 12 months</td><td class="num">${inr(total)}</td></tr></tfoot></table>` : '<p class="muted">None of your items has a cost yet. Edit an item and fill in “Usual cost” to build the budget.</p>') +
      (noCost ? `<p class="muted small">${noCost} item${noCost === 1 ? ' has' : 's have'} no cost and ${noCost === 1 ? 'is' : 'are'} not counted.</p>` : '') +
      (total ? `<p class="muted small">Tip: set aside about <b>${inr(Math.ceil(total / 12 / 10) * 10)}</b> a month and none of these will hurt.</p>` : '');
}

/* ---------- summary ---------- */
function renderSummary() {
  const today = todayStr();
  const st = state.items.map(i => statusOf(i, today));
  const over = st.filter(s => s.cls === 'over').length;
  const in30 = st.filter(s => s.d !== null && s.d >= 0 && s.d <= 30).length;
  const { total } = yearData();
  $('#summary').innerHTML = `
    <div class="stat red"><b>${over}</b><span>overdue</span></div>
    <div class="stat amber"><b>${in30}</b><span>due in next 30 days</span></div>
    <div class="stat ink"><b>${total ? inrShort(total) : '₹0'}</b><span>to pay in 12 months</span></div>`;
  document.title = (over ? `(${over} overdue) ` : '') + 'Nextdue: renewals, services & warranties';
  if ('setAppBadge' in navigator) { (over ? navigator.setAppBadge(over) : navigator.clearAppBadge()).catch(() => {}); }
}
function render() { renderChips(); renderList(); renderSummary(); if (!$('#view-year').hidden) renderYear(); }

/* ---------- form ---------- */
const dlg = $('#dlg'), form = $('#form');
let editingId = null;
$('#fCat').innerHTML = CATS.map(c => `<option value="${c.id}">${c.icon} ${c.label}</option>`).join('');
$('#tplGroups').innerHTML = TEMPLATES.map(([g, list], gi) => `<div class="tpl-row"><em>${g}</em>${list.map((t, ti) => `<button type="button" class="tpl" data-tpl="${gi}.${ti}">${esc(t.name)}</button>`).join('')}</div>`).join('');
const radio = n => form.querySelector(`input[name=${n}]:checked`).value;
const setRadio = (n, v) => { const r = form.querySelector(`input[name=${n}][value="${v}"]`); if (r) r.checked = true; };

function readForm() {
  const kind = radio('kind');
  const it = {
    name: $('#fName').value.trim(), cat: $('#fCat').value, kind, emode: radio('emode'),
    lead: Math.max(0, Math.min(365, parseInt($('#fLead').value, 10) || 0)),
    cost: Math.max(0, Number($('#fCost').value) || 0),
    ref: $('#fRef').value.trim(), who: $('#fWho').value.trim(), notes: $('#fNotes').value.trim(),
  };
  if (kind === 'repeat') {
    it.len = parseInt($('#fLenR').value, 10) || 0; it.unit = $('#fUnitR').value;
    const d = $('#fStartR').value;
    it.rmode = radio('rmode');
    // Store "last done"; if the user only knows the next due date, step back one period.
    it.start = isDate(d) ? (it.rmode === 'next' && it.len > 0 ? addPeriod(d, -it.len, it.unit) : d) : '';
    it.typed = d;
  } else {
    it.len = parseInt($('#fLenE').value, 10) || 0; it.unit = $('#fUnitE').value;
    if (it.emode === 'calc') it.start = $('#fStartE').value;
    else it.due = $('#fDue').value;
  }
  return it;
}

function validate(it, forSave) {
  const today = todayStr();
  if (it.kind === 'repeat') {
    if (!(it.len > 0)) return { ok: false, msg: 'Enter how often it repeats, for example every 6 months.' };
    if (!isDate(it.typed)) return { ok: false, msg: radio('rmode') === 'next' ? 'Pick the date it is next due.' : 'Pick the date it was last done. A rough guess is fine.', soft: !forSave };
    if (it.rmode === 'last' && it.typed > today) return { ok: false, msg: `“Last done” is in the future (${fmt(it.typed)}). If that's when it's next due, choose “When it's next due” above.` };
  } else if (it.emode === 'calc') {
    if (!isDate(it.start)) return { ok: false, msg: 'Pick the purchase or start date (it is on the bill or the agreement).', soft: !forSave };
    if (!(it.len > 0)) return { ok: false, msg: 'Enter how long it is valid for, for example 1 year.' };
  } else if (!isDate(it.due)) return { ok: false, msg: 'Pick the expiry date. It is printed on the policy, certificate or card.', soft: !forSave };
  return { ok: true };
}

function updateStatus() {
  const it = readForm();
  const box = $('#dateStatus');
  const v = validate(it, false);
  if (!v.ok) { box.className = 'status' + (v.soft ? '' : ' bad'); box.textContent = v.msg; return; }
  const s = statusOf(it);
  let why = '';
  if (it.kind === 'repeat') why = ` (every ${periodText(it.len, it.unit)}${it.rmode === 'last' ? ' after ' + fmt(it.start, false) : ''})`;
  else if (it.emode === 'calc') why = ` (${periodText(it.len, it.unit)} after ${fmt(it.start, false)})`;
  const verb = it.kind === 'repeat' ? (s.d < 0 ? 'Was due' : 'Next due') : (s.d < 0 ? 'Expired' : 'Expires');
  let msg = `${verb} ${fmt(s.due)}${why}: ${relText(s.d)}.`;
  if (s.d < 0) msg += ' It will show as overdue.';
  else if (it.lead > 0) { const r = addDays(s.due, -it.lead); msg += r <= todayStr() ? ' It is already inside your reminder window.' : ` Reminder from ${fmt(r, false)}.`; }
  box.className = 'status ' + s.cls; box.textContent = msg;
}

function syncKind() {
  const k = radio('kind'), em = radio('emode'), rm = radio('rmode');
  $('#expiryBox').hidden = k !== 'expiry'; $('#repeatBox').hidden = k !== 'repeat';
  $('#eDateWrap').hidden = em !== 'date'; $('#eCalcWrap').hidden = em !== 'calc';
  $('#rDateLbl').textContent = rm === 'next' ? 'Next due on' : 'Last done on';
  updateStatus();
}

function fillForm(it) {
  $('#fName').value = it.name || ''; $('#fCat').value = it.cat || 'other';
  setRadio('kind', it.kind || 'expiry'); setRadio('emode', it.emode || 'date'); setRadio('rmode', 'last');
  $('#fDue').value = it.due || '';
  $('#fStartE').value = it.kind === 'expiry' ? (it.start || '') : '';
  $('#fStartR').value = it.kind === 'repeat' ? (it.start || '') : '';
  const len = it.len || (it.kind === 'repeat' ? 6 : 1), unit = it.unit || (it.kind === 'repeat' ? 'months' : 'years');
  $('#fLenE').value = len; $('#fUnitE').value = unit; $('#fLenR').value = len; $('#fUnitR').value = unit;
  $('#fLead').value = it.lead ?? 15; $('#fCost').value = it.cost > 0 ? it.cost : '';
  $('#fRef').value = it.ref || ''; $('#fWho').value = it.who || ''; $('#fNotes').value = it.notes || '';
  $('#eName').hidden = true; $('#fName').removeAttribute('aria-invalid');
  form.querySelector('details.more').open = !!(it.ref || it.who || it.notes);
  syncKind();
}

function openForm(id, preset) {
  editingId = id || null;
  const it = id ? state.items.find(i => i.id === id) : (preset || {});
  $('#dlgTitle').textContent = id ? 'Edit' : 'Add a date to watch';
  $('#saveBtn').textContent = id ? 'Save changes' : 'Add';
  $('#templates').hidden = !!id;
  $('#delBtn').hidden = !id;
  const hist = (id && it.history) || [];
  $('#historyBox').hidden = !hist.length;
  $('#historyList').innerHTML = hist.slice().reverse().map(h => `<li><span>${h.kind === 'renew' ? 'Renewed' : 'Done'} ${fmt(h.date, false)}</span><span>${h.cost > 0 ? inr(h.cost) : ''}</span></li>`).join('');
  fillForm(it);
  dlg.showModal();
  if (!id && !preset) setTimeout(() => $('#fName').focus(), 30);
}

function applyTemplate(t) {
  const cur = readForm();
  fillForm({ ...t, cost: cur.cost || '', ref: cur.ref, who: cur.who, notes: t.notes || cur.notes });
  const target = t.kind === 'repeat' ? '#fStartR' : t.emode === 'calc' ? '#fStartE' : '#fDue';
  $(target).focus();
}

form.addEventListener('input', e => { if (e.target.id === 'fName') { $('#eName').hidden = true; $('#fName').removeAttribute('aria-invalid'); } updateStatus(); });
form.addEventListener('change', e => { if (e.target.name) syncKind(); else updateStatus(); });
$('#tplGroups').addEventListener('click', e => { const b = e.target.closest('[data-tpl]'); if (!b) return; const [g, t] = b.dataset.tpl.split('.').map(Number); applyTemplate(TEMPLATES[g][1][t]); });

form.addEventListener('submit', e => {
  e.preventDefault();
  const it = readForm();
  if (!it.name) { $('#eName').hidden = false; $('#fName').setAttribute('aria-invalid', 'true'); $('#fName').focus(); return; }
  const v = validate(it, true);
  if (!v.ok) { const box = $('#dateStatus'); box.className = 'status bad'; box.textContent = v.msg; return; }
  delete it.typed; delete it.rmode;
  if (it.kind === 'repeat') { delete it.due; delete it.emode; }
  else if (it.emode === 'calc') delete it.due; else delete it.start;
  if (editingId) {
    const i = state.items.findIndex(x => x.id === editingId);
    state.items[i] = { ...state.items[i], ...it, due: it.due, start: it.start };
    toast('Saved');
  } else {
    state.items.push({ id: uid(), created: todayStr(), history: [], ...it });
    toast(`Added “${it.name}”`);
  }
  save(); dlg.close(); render();
});
$('#delBtn').addEventListener('click', () => {
  const i = state.items.findIndex(x => x.id === editingId);
  if (i < 0) return;
  const [gone] = state.items.splice(i, 1);
  save(); dlg.close(); render();
  toast(`Deleted “${gone.name}”`, 'Undo', () => { state.items.splice(i, 0, gone); save(); render(); });
});
$$('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));

/* ---------- done / renewed ---------- */
const doneDlg = $('#doneDlg');
let doneId = null;
function openDone(id) {
  doneId = id;
  const it = state.items.find(i => i.id === id);
  const today = todayStr();
  const isRep = it.kind === 'repeat';
  $('#doneTitle').textContent = isRep ? `Done: ${it.name}` : `Renewed: ${it.name}`;
  $('#doneIntro').textContent = isRep ? 'When was it done? The next due date moves forward from that day.' : 'Enter the new expiry date from your new policy, certificate or card.';
  $('#dDoneLbl').textContent = isRep ? 'Done on' : 'Renewed (paid) on';
  $('#dDate').value = today; $('#dDate').max = today;
  $('#dNewWrap').hidden = isRep;
  if (!isRep) {
    const old = computeDue(it) || today;
    const base = old >= today ? old : today; // renewals usually continue from the old expiry, unless it already lapsed
    $('#dNew').value = addPeriod(base, it.len || 1, it.unit || 'years');
  }
  $('#dCost').value = it.cost > 0 ? it.cost : '';
  updDone();
  doneDlg.showModal();
}
function updDone() {
  const it = state.items.find(i => i.id === doneId); if (!it) return;
  const box = $('#doneStatus'), d = $('#dDate').value;
  if (!isDate(d)) { box.className = 'status bad'; box.textContent = 'Pick the date.'; return false; }
  if (d > todayStr()) { box.className = 'status bad'; box.textContent = 'That date is in the future. Pick today or an earlier day.'; return false; }
  const next = it.kind === 'repeat' ? addPeriod(d, it.len, it.unit) : $('#dNew').value;
  if (!isDate(next)) { box.className = 'status bad'; box.textContent = 'Pick the new expiry date.'; return false; }
  if (it.kind !== 'repeat' && next <= todayStr()) { box.className = 'status bad'; box.textContent = 'The new expiry date should be after today.'; return false; }
  box.className = 'status ok';
  box.textContent = `${it.kind === 'repeat' ? 'Next due' : 'Valid until'} ${fmt(next)}: ${relText(daysBetween(todayStr(), next))}.`;
  return true;
}
$('#doneForm').addEventListener('input', updDone);
$('#doneForm').addEventListener('submit', e => {
  e.preventDefault();
  if (!updDone()) return;
  const it = state.items.find(i => i.id === doneId);
  const d = $('#dDate').value, cost = Math.max(0, Number($('#dCost').value) || 0);
  it.history = it.history || [];
  it.history.push({ date: d, cost, kind: it.kind === 'repeat' ? 'done' : 'renew' });
  if (cost > 0) it.cost = cost;
  if (it.kind === 'repeat') it.start = d;
  else { it.emode = 'date'; it.due = $('#dNew').value; delete it.start; } // keep len/unit as the usual renewal period
  save(); doneDlg.close(); render();
  toast(it.kind === 'repeat' ? `Next ${it.name}: ${fmt(computeDue(it), false)}` : `${it.name} valid until ${fmt(it.due, false)}`);
});

/* ---------- list clicks ---------- */
$('#list').addEventListener('click', e => {
  const q = e.target.closest('[data-quick]');
  if (q) { const t = TEMPLATES.flatMap(g => g[1]).find(t => t.name === q.dataset.quick); openForm(null); applyTemplate(t); return; }
  const em = e.target.closest('[data-empty]');
  if (em) { if (em.dataset.empty === 'add') openForm(null); else if (em.dataset.empty === 'demo') loadDemo(); else { query = ''; $('#q').value = ''; filterCat = 'all'; render(); } return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const id = b.closest('[data-id]').dataset.id;
  if (b.dataset.act === 'edit') openForm(id);
  else if (b.dataset.act === 'done') openDone(id);
  else if (b.dataset.act === 'cal') downloadIcs(state.items.filter(i => i.id === id));
});
$('#catChips').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (!b) return; filterCat = b.dataset.cat; render(); });
$('#q').addEventListener('input', e => { query = e.target.value; renderList(); });
$('#addBtn').addEventListener('click', () => openForm(null));

/* ---------- tabs ---------- */
$$('.tabs [role=tab]').forEach(t => t.addEventListener('click', () => selectTab(t.id)));
$('.tabs').addEventListener('keydown', e => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const next = $('#tab-list').getAttribute('aria-selected') === 'true' ? 'tab-year' : 'tab-list';
  selectTab(next); $('#' + next).focus();
});
function selectTab(id) {
  $$('.tabs [role=tab]').forEach(t => { const on = t.id === id; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; });
  $('#view-list').hidden = id !== 'tab-list'; $('#view-year').hidden = id !== 'tab-year';
  if (id === 'tab-year') renderYear();
}
$('#yearChart').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; const row = $('#ym-' + b.dataset.m); if (row) row.scrollIntoView({ behavior: 'smooth', block: 'center' }); else toast('Nothing with a cost is due that month.'); });

/* ---------- menu ---------- */
const menu = $('#menu'), menuBtn = $('#menuBtn');
const closeMenu = () => { menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); };
menuBtn.addEventListener('click', e => { e.stopPropagation(); const open = menu.hidden; menu.hidden = !open; menuBtn.setAttribute('aria-expanded', open); if (open) menu.querySelector('button').focus(); });
document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target)) closeMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { closeMenu(); menuBtn.focus(); } });
menu.addEventListener('keydown', e => {
  const items = [...menu.querySelectorAll('button')]; const i = items.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
});
menu.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return; closeMenu();
  const a = b.dataset.act;
  if (a === 'ics') { if (!state.items.length) return toast('Add something first.'); downloadIcs(state.items); }
  if (a === 'share') shareDue();
  if (a === 'csv') { if (!state.items.length) return toast('Nothing to download yet.'); downloadCsv(); }
  if (a === 'export') { if (!state.items.length) return toast('Nothing to back up yet.'); download(`nextdue-backup-${todayStr()}.json`, JSON.stringify({ app: 'nextdue', ...state, exported: new Date().toISOString() }, null, 2), 'application/json'); }
  if (a === 'import') $('#importFile').click();
  if (a === 'demo') loadDemo();
  if (a === 'wipe') {
    if (!state.items.length) return toast('Already empty.');
    if (confirm(`Delete all ${state.items.length} items from this device? Download a backup first if you might want them back.`)) { const old = state.items; state.items = []; save(); render(); toast('Everything deleted', 'Undo', () => { state.items = old; save(); render(); }); }
  }
});
$('#importFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    const items = (Array.isArray(data) ? data : data.items || []).filter(i => i && typeof i.name === 'string' && (i.kind === 'repeat' || i.kind === 'expiry'));
    if (!items.length) throw new Error('none');
    items.forEach(i => { i.id = i.id || uid(); i.cat = CATS.some(c => c.id === i.cat) ? i.cat : 'other'; i.history = Array.isArray(i.history) ? i.history : []; });
    if (state.items.length && !confirm(`Replace your ${state.items.length} current items with ${items.length} from the backup?`)) return;
    state.items = items; save(); render(); toast(`Restored ${items.length} items`);
  } catch (err) { toast('That file is not a Nextdue backup.'); }
});

/* ---------- exports ---------- */
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const icsEsc = s => String(s || '').replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
const fold = line => { const out = []; while (line.length > 74) { out.push(line.slice(0, 74)); line = ' ' + line.slice(74); } out.push(line); return out.join('\r\n'); };
function downloadIcs(items) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ev = items.map(it => ({ it, due: computeDue(it) })).filter(x => x.due).map(({ it, due }) => {
    const lead = Number(it.lead) || 0;
    const trig = lead > 0 ? `-PT${lead * 24 - 9}H` : 'PT9H'; // 9 AM, `lead` days before
    const desc = [it.kind === 'repeat' ? `Repeats every ${periodText(it.len, it.unit)}. Mark it done in Nextdue to get the next date.` : 'Renew before this date.', it.ref && 'Ref: ' + it.ref, it.who && 'Contact: ' + it.who, it.cost > 0 && 'Usual cost: ' + inr(it.cost), it.notes].filter(Boolean).join('\n');
    return ['BEGIN:VEVENT', `UID:${it.id}-${due}@nextdue`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${due.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(due, 1).replace(/-/g, '')}`,
      `SUMMARY:${icsEsc((it.kind === 'repeat' ? 'Due: ' : 'Expires: ') + it.name)}`, `DESCRIPTION:${icsEsc(desc)}`, 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(it.name + (lead ? ` is due in ${lead} days` : ' is due today'))}`, `TRIGGER:${trig}`, 'END:VALARM', 'END:VEVENT'].map(fold).join('\r\n');
  });
  if (!ev.length) return toast('Nothing with a date to add.');
  download(items.length === 1 ? `nextdue-${items[0].name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item'}.ics` : 'nextdue-reminders.ics',
    ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nextdue//EN', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].join('\r\n') + '\r\n', 'text/calendar');
  toast(`Calendar file downloaded (${ev.length} event${ev.length === 1 ? '' : 's'}). Open it to add the reminders.`);
}
function downloadCsv() {
  const today = todayStr();
  const q = v => { v = String(v ?? ''); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const head = ['Name', 'Category', 'Type', 'Due / expiry date', 'Days left (negative = overdue)', 'Last done / start date', 'Every / valid for', 'Remind days before', 'Usual cost (INR)', 'Reference', 'Contact', 'Notes'];
  const rows = state.items.map(it => { const s = statusOf(it, today); return [it.name, catOf(it.cat).label, it.kind === 'repeat' ? 'Repeats' : 'Expires', s.due, s.d ?? '', it.start || '', it.len ? periodText(it.len, it.unit) : '', it.lead, it.cost || '', it.ref, it.who, it.notes]; });
  download(`nextdue-${today}.csv`, '\ufeff' + [head, ...rows].map(r => r.map(q).join(',')).join('\r\n'), 'text/csv');
}
async function shareDue() {
  const today = todayStr();
  const rows = state.items.map(it => ({ it, s: statusOf(it, today) })).filter(r => r.s.due && r.s.d <= 60).sort((a, b) => a.s.d - b.s.d);
  if (!rows.length) return toast(state.items.length ? 'Nothing due in the next 60 days 🎉' : 'Add something first.');
  const line = r => `• ${r.it.name}: ${fmt(r.s.due, false)} (${relText(r.s.d)})${r.it.cost > 0 ? ' · ' + inr(r.it.cost) : ''}`;
  const over = rows.filter(r => r.s.d < 0), soon = rows.filter(r => r.s.d >= 0);
  const text = ['🗓️ Due in the next 60 days', over.length ? '\n⚠️ Overdue\n' + over.map(line).join('\n') : '', soon.length ? '\n🔜 Coming up\n' + soon.map(line).join('\n') : ''].filter(Boolean).join('\n');
  if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); toast('Copied. Opening WhatsApp…'); } catch (e) { /* ignore */ }
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
}

/* ---------- demo ---------- */
function loadDemo() {
  if (state.items.length && !confirm('Add the example items to your list? You can delete them later.')) return;
  const t = todayStr(), ago = (n, u = 'days') => addPeriod(t, -n, u), ahead = (n, u = 'days') => addPeriod(t, n, u);
  const demo = [
    { name: 'Car insurance (Swift)', cat: 'vehicle', kind: 'expiry', emode: 'date', due: ahead(19), len: 1, unit: 'years', lead: 30, cost: 14200, ref: 'MH12 AB 1234', who: 'Policy agent, 98xxxxxx21' },
    { name: 'PUC certificate (Swift)', cat: 'vehicle', kind: 'expiry', emode: 'date', due: ago(4), len: 6, unit: 'months', lead: 7, cost: 150, ref: 'MH12 AB 1234' },
    { name: 'Bedroom AC service', cat: 'home', kind: 'repeat', start: ago(5, 'months'), len: 6, unit: 'months', lead: 10, cost: 699 },
    { name: 'RO filter change', cat: 'home', kind: 'repeat', start: ago(80), len: 6, unit: 'months', lead: 10, cost: 1800, who: 'Aqua service, 1800-xxx' },
    { name: 'Pest control', cat: 'home', kind: 'repeat', start: ago(40), len: 3, unit: 'months', lead: 7, cost: 1200 },
    { name: 'Phone warranty', cat: 'warranty', kind: 'expiry', emode: 'calc', start: ago(10, 'months'), len: 1, unit: 'years', lead: 30, notes: 'Invoice in email. Check the battery before it ends.' },
    { name: 'Health insurance (family floater)', cat: 'insurance', kind: 'expiry', emode: 'date', due: ahead(4, 'months'), len: 1, unit: 'years', lead: 30, cost: 23500 },
    { name: 'Passport (Priya)', cat: 'docs', kind: 'expiry', emode: 'date', due: ahead(3, 'years'), len: 10, unit: 'years', lead: 180 },
    { name: 'Rent agreement', cat: 'docs', kind: 'expiry', emode: 'calc', start: ago(7, 'months'), len: 11, unit: 'months', lead: 30, cost: 2500 },
    { name: 'Dental check-up', cat: 'health', kind: 'repeat', start: ago(5, 'months'), len: 6, unit: 'months', lead: 7, cost: 800 },
  ].map(d => ({ id: uid(), created: t, history: [], ...d }));
  state.items.push(...demo); save(); render(); toast('Example list loaded. Edit or delete anything.');
}

/* ---------- toast ---------- */
let toastT;
function toast(msg, actLabel, act) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${actLabel ? `<button type="button">${esc(actLabel)}</button>` : ''}`;
  el.hidden = false;
  if (actLabel) el.querySelector('button').onclick = () => { act(); el.hidden = true; };
  clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, actLabel ? 6000 : 3200);
}

// Re-render at midnight / when coming back to the tab so day counts stay right.
let lastDay = todayStr();
document.addEventListener('visibilitychange', () => { if (!document.hidden && todayStr() !== lastDay) { lastDay = todayStr(); render(); } });
window.addEventListener('storage', e => { if (e.key === KEY) { state = load(); render(); } });

render();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

window.__nextdue = { addPeriod, computeDue, statusOf, yearData, state: () => state };
})();
