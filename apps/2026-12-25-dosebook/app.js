/* Dosebook — family medicine schedule & refill tracker. Everything stays in localStorage. */
(() => {
'use strict';

const KEY = 'dosebook.v1';
const COLORS = ['#2f7d6d', '#c2571a', '#6a4fb3', '#b0306a', '#2d6fb5', '#8a7a12', '#3f8f3a', '#9b3d3d'];
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);

/* ---------- dates ---------- */
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const diffDays = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 86400000);
const todayStr = () => ymd(new Date());
const nowMins = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const tMins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fmtTime = t => { let [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12; return `${h}:${pad(m)} ${ap}`; };
const fmtDate = (s, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => parseYmd(s).toLocaleDateString('en-IN', opts);
const slotLabel = t => { const m = tMins(t); if (m < 300) return 'Night'; if (m < 690) return 'Morning'; if (m < 960) return 'Afternoon'; if (m < 1200) return 'Evening'; return 'Night'; };

/* ---------- amounts ---------- */
const FRACS = { '¼': .25, '½': .5, '¾': .75, '⅓': 1 / 3, '⅔': 2 / 3 };
function parseAmt(raw) {
  let s = String(raw ?? '').trim().toLowerCase().replace(/,/g, '.');
  if (!s) return null;
  if (/%/.test(s)) return NaN;
  s = s.replace(/\s*(tabs?|tablets?|caps?|capsules?|ml|drops?|puffs?|units?|sachets?)\.?$/, '').trim();
  let total = 0, m;
  for (const [ch, v] of Object.entries(FRACS)) if (s.includes(ch)) { total += v; s = s.replace(ch, ' ').trim(); }
  if (!s) return total || NaN;
  if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return total + +m[1] + m[2] / m[3];
  if ((m = s.match(/^(\d+)\/(\d+)$/))) return m[2] > 0 ? total + m[1] / m[2] : NaN;
  if (/^\d*\.?\d+$/.test(s)) return total + parseFloat(s);
  return NaN;
}
function fmtAmt(n) {
  const whole = Math.floor(n + 1e-9), f = +(n - whole).toFixed(3);
  const map = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
  if (f === 0) return String(whole);
  if (map[f]) return (whole || '') + map[f];
  return String(+n.toFixed(2));
}
const UNITS = { tablet: ['tablet', 'tablets'], capsule: ['capsule', 'capsules'], ml: ['ml', 'ml'], drop: ['drop', 'drops'], puff: ['puff', 'puffs'], unit: ['unit', 'units'], sachet: ['sachet', 'sachets'], apply: ['application', 'applications'] };
const unit = (form, n) => (UNITS[form] || UNITS.tablet)[n <= 1 + 1e-9 ? 0 : 1];
const PACK = { tablet: 'strip', capsule: 'strip', ml: 'bottle', drop: 'bottle', puff: 'inhaler', unit: 'pen/vial', sachet: 'box', apply: 'tube' };
const packWord = (form, n) => { const w = PACK[form] || 'pack'; return n === 1 ? w : (w.endsWith('x') ? w + 'es' : w + 's'); };
const FOOD = { after: 'after food', before: 'before food', with: 'with food', any: '' };
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/* ---------- state ---------- */
const blank = () => ({ v: 1, people: [], meds: [], log: {} });
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && Array.isArray(s.meds)) return { ...blank(), ...s }; } catch (e) {}
  return blank();
}
let S = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save — storage is full or blocked.'); } };
window.addEventListener('storage', e => { if (e.key === KEY) { S = load(); render(); } });

const ui = { view: 'today', day: todayStr(), person: 'all', weekStart: mondayOf(todayStr()) };
function mondayOf(s) { const d = parseYmd(s); const wd = (d.getDay() + 6) % 7; return addDays(s, -wd); }

const person = id => S.people.find(p => p.id === id);
const medsFor = () => S.meds.filter(m => ui.person === 'all' || m.personId === ui.person);
const logKey = (m, t) => `${m.id}|${t}`;
const getLog = (date, m, t) => (S.log[date] || {})[logKey(m, t)];

/* ---------- schedule maths ---------- */
function isDue(m, date) {
  if (date < m.start) return false;
  if (m.end && date > m.end) return false;
  const sc = m.sched || { type: 'daily' };
  if (sc.type === 'weekdays') return (sc.days || []).includes(parseYmd(date).getDay());
  if (sc.type === 'interval') return diffDays(m.start, date) % Math.max(2, sc.every || 2) === 0;
  return true;
}
function perDay(m) {
  const sc = m.sched || { type: 'daily' };
  const f = sc.type === 'weekdays' ? (sc.days || []).length / 7 : sc.type === 'interval' ? 1 / Math.max(2, sc.every || 2) : 1;
  return m.dose * m.times.length * f;
}
/* Walk forward dose by dose from today to find when stock runs out (honours weekdays, intervals, course end and today's ticks). */
function forecast(m) {
  if (m.stock == null || !m.active) return null;
  const today = todayStr(); let left = m.stock;
  const times = [...m.times].sort();
  for (let i = 0; i < 800; i++) {
    const d = addDays(today, i);
    if (m.end && d > m.end) return { lasts: true, left, until: m.end };
    if (!isDue(m, d)) continue;
    for (const t of times) {
      if (i === 0 && getLog(d, m, t)) continue;
      if (left + 1e-9 < m.dose) return { runOut: d, time: t, days: i, left };
      left -= m.dose;
    }
  }
  return { lasts: true, left, until: null, days: 800 };
}
function needFor(m, nDays) {
  const today = todayStr(); let need = 0;
  for (let i = 0; i < nDays; i++) {
    const d = addDays(today, i);
    if (!isDue(m, d)) continue;
    for (const t of m.times) if (!(i === 0 && getLog(d, m, t))) need += m.dose;
  }
  return need;
}
function isLow(m) { const f = forecast(m); return !!(f && f.runOut && f.days <= (m.lowDays ?? 5)); }

/* ---------- toast ---------- */
let toastTimer, undoFn;
function toast(msg, undo) {
  $('#toastText').textContent = msg; undoFn = undo;
  $('#toastUndo').hidden = !undo; $('#toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').hidden = true; undoFn = null; }, undo ? 6000 : 3000);
}
$('#toastUndo').addEventListener('click', () => { if (undoFn) undoFn(); $('#toast').hidden = true; });

/* ---------- marking doses ---------- */
function setMark(date, m, t, status) {
  const prev = getLog(date, m, t);
  const day = S.log[date] || (S.log[date] = {});
  if (prev && prev.s === 'taken' && m.stock != null) m.stock = +(m.stock + m.dose).toFixed(3);
  if (status) {
    day[logKey(m, t)] = { s: status, at: Date.now() };
    if (status === 'taken' && m.stock != null) m.stock = Math.max(0, +(m.stock - m.dose).toFixed(3));
  } else {
    delete day[logKey(m, t)];
    if (!Object.keys(day).length) delete S.log[date];
  }
  save();
  return prev;
}

/* ---------- render: shell ---------- */
function render() {
  $$('.tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.view === ui.view)));
  ['today', 'meds', 'stock', 'chart'].forEach(v => { $('#view-' + v).hidden = v !== ui.view; });
  if (ui.person !== 'all' && !person(ui.person)) ui.person = 'all';
  renderPeopleBar();
  const low = S.meds.filter(m => isLow(m)).length;
  $('#lowBadge').hidden = !low; $('#lowBadge').textContent = low;
  $('#lowBadge').setAttribute('aria-label', `${low} running low`);
  ({ today: renderToday, meds: renderMeds, stock: renderStock, chart: renderChart })[ui.view]();
  $('#btnAdd').hidden = ui.view === 'chart';
}
function renderPeopleBar() {
  const bar = $('#peopleBar');
  bar.hidden = S.people.length < 2;
  if (bar.hidden) return;
  bar.innerHTML = `<button class="chip" data-p="all" aria-pressed="${ui.person === 'all'}">Everyone</button>` +
    S.people.map(p => `<button class="chip" data-p="${p.id}" aria-pressed="${ui.person === p.id}"><span class="dot" style="background:${esc(p.color)}"></span>${esc(p.name)}</button>`).join('');
}
$('#peopleBar').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) { ui.person = b.dataset.p; render(); } });
$('.tabs').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) { ui.view = b.dataset.view; render(); } });
$('.tabs').addEventListener('keydown', e => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const tabs = $$('.tabs button'); const i = tabs.findIndex(b => b.dataset.view === ui.view);
  const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
  ui.view = n.dataset.view; render(); n.focus();
});

const emptyArt = `<svg viewBox="0 0 80 80" aria-hidden="true"><rect x="8" y="26" width="64" height="28" rx="14" fill="none" stroke="currentColor" stroke-width="4"/><path d="M40 26v28" stroke="currentColor" stroke-width="4"/><circle cx="24" cy="40" r="3" fill="currentColor"/><circle cx="56" cy="40" r="3" fill="currentColor" opacity=".5"/></svg>`;
function emptyState(title, text, withSample = true) {
  return `<div class="empty">${emptyArt}<h3>${title}</h3><p>${text}</p><div class="row"><button class="btn primary" data-act="add">+ Add a medicine</button>${withSample ? '<button class="btn" data-act="sample">Try with a sample family</button>' : ''}</div></div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  if (b.dataset.act === 'add') openMed();
  if (b.dataset.act === 'sample') loadSample();
});

/* ---------- render: today ---------- */
function renderToday() {
  const d = ui.day, today = todayStr(), rel = diffDays(today, d);
  $('#dayTitle').textContent = rel === 0 ? 'Today' : rel === -1 ? 'Yesterday' : rel === 1 ? 'Tomorrow' : fmtDate(d, { weekday: 'long' });
  $('#dayDate').textContent = fmtDate(d, { weekday: rel === 0 || Math.abs(rel) === 1 ? 'long' : undefined, day: 'numeric', month: 'long', year: 'numeric' });
  $('#dayToday').hidden = rel === 0;
  const list = $('#todayList');
  const meds = medsFor().filter(m => m.active);
  if (!S.meds.length) { $('#progress').hidden = true; list.innerHTML = emptyState('No medicines yet', 'Add the medicines you or your family take. You will get a simple checklist for each day, and a warning before a strip runs out.'); return; }
  const slots = {};
  meds.forEach(m => { if (isDue(m, d)) m.times.forEach(t => (slots[t] = slots[t] || []).push(m)); });
  const times = Object.keys(slots).sort();
  if (!times.length) {
    $('#progress').hidden = true;
    list.innerHTML = `<div class="empty">${emptyArt}<h3>Nothing scheduled ${rel === 0 ? 'today' : 'on this day'}</h3><p>${meds.length ? 'None of the medicines in this view is due on this day.' : 'All medicines in this view are stopped.'}</p></div>`;
    return;
  }
  let total = 0, done = 0, taken = 0;
  const nm = nowMins();
  list.innerHTML = times.map(t => {
    const items = slots[t];
    let allMarked = true;
    const rows = items.map(m => {
      total++;
      const lg = getLog(d, m, t); if (lg) done++; else allMarked = false;
      if (lg && lg.s === 'taken') taken++;
      const p = person(m.personId);
      const food = FOOD[m.food];
      const low = isLow(m);
      const meta = [`<span class="who">${esc(p ? p.name : '')}</span>`, `${fmtAmt(m.dose)} ${unit(m.form, m.dose)}`, food, low ? `<span class="warn">Stock low</span>` : ''].filter(Boolean).join('<span aria-hidden="true">·</span>');
      let acts;
      if (lg) {
        const when = new Date(lg.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
        acts = `<button class="status-pill ${lg.s === 'skipped' ? 'skip' : ''}" data-un="${m.id}|${t}" aria-label="${lg.s === 'taken' ? 'Taken' : 'Skipped'} — tap to undo">${lg.s === 'taken' ? '✓ Taken' : 'Skipped'}<br><small>${lg.s === 'taken' ? esc(when) : 'undo'}</small></button>`;
      } else if (rel > 0) {
        acts = `<span class="slot-label">Upcoming</span>`;
      } else {
        acts = `<button class="skipb" data-mark="skipped" data-k="${m.id}|${t}" aria-label="Skip ${esc(m.name)} at ${fmtTime(t)}">Skip</button><button class="take" data-mark="taken" data-k="${m.id}|${t}" aria-label="Mark ${esc(m.name)} at ${fmtTime(t)} as taken">Taken</button>`;
      }
      return `<div class="dose ${lg ? lg.s : ''}" style="--pc:${esc(p ? p.color : '')}"><div class="info"><div class="name">${esc(m.name)} ${m.strength ? `<small>${esc(m.strength)}</small>` : ''}</div><div class="meta">${meta}</div>${m.notes ? `<div class="meta">${esc(m.notes)}</div>` : ''}</div><div class="acts">${acts}</div></div>`;
    }).join('');
    let state = '';
    if (allMarked) state = '<span class="slot-state done">Done</span>';
    else if (rel < 0) state = '<span class="slot-state late">Not ticked</span>';
    else if (rel === 0 && nm >= tMins(t) + 60) state = '<span class="slot-state late">Missed?</span>';
    else if (rel === 0 && nm >= tMins(t) - 30) state = '<span class="slot-state due">Due now</span>';
    return `<section class="slot" aria-label="${fmtTime(t)}"><div class="slot-head"><span class="slot-time">${fmtTime(t)}</span><span class="slot-label">${slotLabel(t)}</span>${state}</div>${rows}</section>`;
  }).join('');
  $('#progress').hidden = false;
  $('#progressFill').style.width = (total ? done / total * 100 : 0) + '%';
  const skipped = done - taken;
  $('#progressText').textContent = `${taken} of ${total} dose${total === 1 ? '' : 's'} taken` + (skipped ? `, ${skipped} skipped` : '') + (total - done ? `, ${total - done} left` : ' — all done ✓');
}
$('#todayList').addEventListener('click', e => {
  const b = e.target.closest('[data-mark],[data-un]'); if (!b) return;
  const [id, t] = (b.dataset.k || b.dataset.un).split('|');
  const m = S.meds.find(x => x.id === id); if (!m) return;
  const d = ui.day;
  if (b.dataset.un) {
    const prev = setMark(d, m, t, null); render();
    toast('Tick removed.', () => { setMark(d, m, t, prev.s); const l = getLog(d, m, t); if (l) l.at = prev.at; save(); render(); });
  } else {
    const st = b.dataset.mark; setMark(d, m, t, st); render();
    let msg = st === 'taken' ? `${m.name} marked taken.` : `${m.name} skipped.`;
    if (st === 'taken' && m.stock != null) msg += ` ${fmtAmt(m.stock)} left.`;
    toast(msg, () => { setMark(d, m, t, null); render(); });
  }
});
$('#dayPrev').addEventListener('click', () => { ui.day = addDays(ui.day, -1); render(); });
$('#dayNext').addEventListener('click', () => { ui.day = addDays(ui.day, 1); render(); });
$('#dayToday').addEventListener('click', () => { ui.day = todayStr(); render(); });

/* ---------- render: medicines ---------- */
function schedText(m) {
  const sc = m.sched || { type: 'daily' };
  if (sc.type === 'weekdays') return (sc.days.length === 7 ? 'every day' : 'on ' + [1, 2, 3, 4, 5, 6, 0].filter(x => sc.days.includes(x)).map(x => WD[x]).join(', '));
  if (sc.type === 'interval') return `once every ${sc.every} days`;
  return 'every day';
}
function medLine(m) {
  const food = FOOD[m.food];
  return `${fmtAmt(m.dose)} ${unit(m.form, m.dose)} at ${[...m.times].sort().map(fmtTime).join(', ')}${food ? ', ' + food : ''}, ${schedText(m)}`;
}
function renderMeds() {
  const list = $('#medList');
  const meds = medsFor();
  if (!S.meds.length) { list.innerHTML = emptyState('Your medicine list is empty', 'Add each medicine once, with who takes it, when and how many. Dosebook works out the rest.'); return; }
  if (!meds.length) { list.innerHTML = `<div class="empty"><h3>No medicines for this person</h3><p>Tap “Add medicine” to add one.</p></div>`; return; }
  const groups = S.people.filter(p => meds.some(m => m.personId === p.id));
  const today = todayStr();
  list.innerHTML = groups.map(p => `<div class="person-group"><h3><span class="dot" style="background:${esc(p.color)}"></span>${esc(p.name)}</h3>` +
    meds.filter(m => m.personId === p.id).sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name)).map(m => {
      let tag = '';
      if (!m.active) tag = '<span class="tag">Stopped</span>';
      else if (m.end && m.end < today) tag = '<span class="tag">Course over</span>';
      else if (m.start > today) tag = `<span class="tag">Starts ${fmtDate(m.start)}</span>`;
      else if (isLow(m)) tag = '<span class="tag low">Stock low</span>';
      const course = m.end ? ` · until ${fmtDate(m.end, { day: 'numeric', month: 'short' })}` : '';
      return `<button class="card med ${m.active ? '' : 'paused'}" data-edit="${m.id}" aria-label="Edit ${esc(m.name)}"><div class="info"><div class="name">${esc(m.name)} ${m.strength ? `<span class="opt">${esc(m.strength)}</span>` : ''}${tag}</div><div class="meta">${esc(medLine(m))}${esc(course)}</div>${m.notes ? `<div class="meta">${esc(m.notes)}</div>` : ''}</div><span aria-hidden="true">›</span></button>`;
    }).join('') + '</div>').join('');
}
$('#medList').addEventListener('click', e => { const b = e.target.closest('[data-edit]'); if (b) openMed(b.dataset.edit); });

/* ---------- render: stock ---------- */
function renderStock() {
  const list = $('#stockList');
  const meds = medsFor().filter(m => m.active && !(m.end && m.end < todayStr()));
  if (!S.meds.length) { list.innerHTML = emptyState('Nothing to count yet', 'Add a medicine and enter how many tablets you have. You will see how many days they last, and the date you need to buy more.'); $('#refillCard').hidden = true; return; }
  const tracked = meds.filter(m => m.stock != null), untracked = meds.filter(m => m.stock == null);
  const rows = tracked.map(m => ({ m, f: forecast(m) })).sort((a, b) => (a.f.runOut ? a.f.days : 9999) - (b.f.runOut ? b.f.days : 9999));
  let html = rows.map(({ m, f }) => {
    const p = person(m.personId); const low = !!(f.runOut && f.days <= (m.lowDays ?? 5));
    let big, small, line;
    if (f.runOut) {
      big = f.days; small = f.days === 1 ? 'day left' : 'days left';
      line = f.days === 0 ? `Not enough for today's ${fmtTime(f.time)} dose — buy today.` : `Runs out on ${fmtDate(f.runOut, { weekday: 'long', day: 'numeric', month: 'short' })} (${fmtTime(f.time)} dose).`;
    } else if (f.until) {
      big = '✓'; small = 'enough'; line = `Enough until the course ends on ${fmtDate(f.until)}; ${fmtAmt(f.left)} ${unit(m.form, f.left)} will be spare.`;
    } else { big = '∞'; small = 'not due'; line = 'No upcoming doses use this stock.'; }
    const pd = perDay(m);
    const use = `${fmtAmt(m.stock)} ${unit(m.form, m.stock)} in hand · uses ${+pd.toFixed(2)} ${unit(m.form, pd)} a day`;
    const pct = f.runOut ? Math.min(100, f.days / 30 * 100) : 100;
    return `<div class="card stock ${low ? 'low' : ''}" style="border-left:5px solid ${esc(p ? p.color : 'var(--accent)')}"><div><div class="name">${esc(m.name)} ${m.strength ? `<span class="opt">${esc(m.strength)}</span>` : ''}</div><div class="opt">${esc(p ? p.name : '')}</div></div><div class="days"><b>${big}</b><small>${small}</small></div><div class="meter" aria-hidden="true"><span style="width:${pct}%"></span></div><div class="meta">${esc(use)}<br>${esc(line)}</div><div class="row"><button class="btn small primary" data-addstock="${m.id}">+ Bought more</button><button class="btn small" data-edit="${m.id}">Edit</button></div></div>`;
  }).join('');
  if (untracked.length) html += `<div class="card"><h3 style="margin-top:0">Not counting stock</h3><p class="hint">Add a count to see when these run out: ${untracked.map(m => `<button class="link-btn" data-addstock="${m.id}">${esc(m.name)}</button>`).join(', ')}</p></div>`;
  if (!meds.length) html = `<div class="empty"><h3>No current medicines</h3><p>Stopped medicines and courses that have ended are not counted.</p></div>`;
  list.innerHTML = html;
  $('#refillCard').hidden = !tracked.length;
  if (tracked.length) $('#refillText').textContent = refillText();
}
function refillItems(n) {
  return medsFor().filter(m => m.active && m.stock != null && !(m.end && m.end < todayStr())).map(m => {
    const need = Math.max(0, needFor(m, n) - m.stock); const f = forecast(m);
    return { m, need, f, packs: m.pack ? Math.ceil(need / m.pack - 1e-9) : null };
  }).filter(x => x.need > 1e-9);
}
function refillText() {
  const n = +$('#refillDays').value; const items = refillItems(n);
  if (!items.length) return `Everything in stock lasts at least ${n} days. Nothing to buy. 🎉`;
  const by = {};
  items.forEach(x => (by[x.m.personId] = by[x.m.personId] || []).push(x));
  let out = `Medicines to buy (enough for ${n} days):\n`;
  for (const pid of Object.keys(by)) {
    const p = person(pid); out += `\n${p ? p.name : ''}\n`;
    by[pid].forEach(({ m, need, packs, f }) => {
      const qty = packs != null ? `${packs} ${packWord(m.form, packs)} of ${fmtAmt(m.pack)}` : `${fmtAmt(Math.ceil(need))} ${unit(m.form, Math.ceil(need))}`;
      const when = f && f.runOut ? (f.days === 0 ? ' (needed today)' : ` (runs out ${fmtDate(f.runOut)})`) : '';
      out += `• ${m.name}${m.strength ? ' (' + m.strength + ')' : ''} — ${qty}${when}\n`;
    });
  }
  return out.trim();
}
$('#refillDays').addEventListener('change', () => { $('#refillText').textContent = refillText(); });
$('#refillShare').addEventListener('click', () => { window.open('https://wa.me/?text=' + encodeURIComponent(refillText()), '_blank', 'noopener'); });
$('#refillCopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(refillText()); toast('Refill list copied.'); }
  catch (e) { const r = document.createRange(); r.selectNodeContents($('#refillText')); getSelection().removeAllRanges(); getSelection().addRange(r); toast('Selected — press Ctrl/⌘+C to copy.'); }
});
$('#stockList').addEventListener('click', e => {
  const a = e.target.closest('[data-addstock]'); if (a) return openStock(a.dataset.addstock);
  const b = e.target.closest('[data-edit]'); if (b) openMed(b.dataset.edit);
});

/* ---------- render: chart ---------- */
function renderChart() {
  const ws = ui.weekStart, days = [...Array(7)].map((_, i) => addDays(ws, i)), today = todayStr();
  const title = `${fmtDate(ws, { day: 'numeric', month: 'short' })} – ${fmtDate(days[6], { day: 'numeric', month: 'short', year: 'numeric' })}`;
  $('#weekTitle').textContent = title;
  const meds = medsFor().filter(m => m.active && days.some(d => isDue(m, d)));
  if (!S.meds.length) { $('#chartWrap').innerHTML = emptyState('No chart yet', 'Once you add medicines, a printable week chart with tick boxes appears here.'); return; }
  if (!meds.length) { $('#chartWrap').innerHTML = '<p class="hint">No doses this week.</p>'; return; }
  const head = `<tr><th scope="col">Medicine</th>${days.map(d => `<th scope="col" class="${d === today ? 'today-col' : ''}">${fmtDate(d, { weekday: 'short' })}<br><small>${fmtDate(d, { day: 'numeric', month: 'short' })}</small></th>`).join('')}</tr>`;
  let body = '';
  S.people.forEach(p => {
    const pm = meds.filter(m => m.personId === p.id); if (!pm.length) return;
    body += `<tr class="person-row"><td colspan="8">${esc(p.name)}</td></tr>`;
    const rows = []; pm.forEach(m => m.times.forEach(t => rows.push({ m, t })));
    rows.sort((a, b) => a.t.localeCompare(b.t) || a.m.name.localeCompare(b.m.name));
    rows.forEach(({ m, t }) => {
      const food = FOOD[m.food];
      body += `<tr><td class="med-cell"><b>${fmtTime(t)} · ${esc(m.name)}</b><small>${fmtAmt(m.dose)} ${unit(m.form, m.dose)}${food ? ', ' + food : ''}${m.strength ? ' · ' + esc(m.strength) : ''}</small></td>` +
        days.map(d => { if (!isDue(m, d)) return '<td class="na" aria-label="not due">—</td>'; const l = getLog(d, m, t); return `<td><span class="box ${l ? (l.s === 'taken' ? 't' : 's') : ''}" aria-label="${l ? l.s : 'to do'}"></span></td>`; }).join('') + '</tr>';
    });
  });
  $('#chartWrap').innerHTML = `<h2 class="chart-title">Medicine chart · ${esc(title)}</h2><table class="chart"><thead>${head}</thead><tbody>${body}</tbody></table>`;
}
$('#weekPrev').addEventListener('click', () => { ui.weekStart = addDays(ui.weekStart, -7); render(); });
$('#weekNext').addEventListener('click', () => { ui.weekStart = addDays(ui.weekStart, 7); render(); });
$('#btnPrint').addEventListener('click', () => window.print());

/* ---------- medicine form ---------- */
const dlg = $('#medDialog'), F = $('#medForm');
let editId = null, formTimes = [];
function renderTimes() {
  formTimes = [...new Set(formTimes.filter(Boolean))].sort();
  $('#timeRows').innerHTML = formTimes.map((t, i) => `<div class="time-row"><input type="time" value="${t}" data-ti="${i}" aria-label="Dose time ${i + 1}"><button type="button" data-rm="${i}" aria-label="Remove ${fmtTime(t)}">✕</button></div>`).join('');
  $$('#timePresets .chip').forEach(c => c.setAttribute('aria-pressed', String(formTimes.includes(c.dataset.time))));
  updateSummary();
}
$('#timePresets').addEventListener('click', e => {
  const c = e.target.closest('[data-time]'); if (!c) return;
  const t = c.dataset.time; formTimes = formTimes.includes(t) ? formTimes.filter(x => x !== t) : [...formTimes, t]; renderTimes();
});
$('#timeRows').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { formTimes.splice(+b.dataset.rm, 1); renderTimes(); } });
$('#timeRows').addEventListener('change', e => { const i = e.target.dataset.ti; if (i != null) { formTimes[+i] = e.target.value; renderTimes(); } });
$('#addTime').addEventListener('click', () => {
  const last = formTimes.length ? tMins(formTimes[formTimes.length - 1]) : 7 * 60;
  let m = Math.min(last + 240, 23 * 60 + 30); while (formTimes.includes(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`) && m < 1439) m += 30;
  formTimes.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`); renderTimes();
  const inputs = $$('#timeRows input'); const idx = formTimes.indexOf(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`); if (inputs[idx]) inputs[idx].focus();
});

function readForm() {
  const v = n => F.elements[n].value.trim();
  const sched = F.elements.sched.value;
  return {
    name: v('name'), strength: v('strength'), personName: v('person'), dose: parseAmt(v('dose')), form: v('form'),
    times: [...formTimes], food: v('food'),
    sched: { type: sched, days: $$('input[name="wd"]:checked', F).map(x => +x.value), every: parseInt(v('every'), 10) },
    start: v('start'), end: v('end'), stock: parseAmt(v('stock')), pack: parseAmt(v('pack')), lowDays: parseInt(v('lowDays'), 10), notes: v('notes'),
  };
}
function validate(d) {
  const errs = [];
  if (!d.name) errs.push(['name', 'Type the medicine name (as written on the strip).']);
  if (!d.personName) errs.push(['person', 'Say who takes it — e.g. “Papa” or “Me”.']);
  if (d.dose == null || isNaN(d.dose) || d.dose <= 0) errs.push(['dose', 'Amount per dose must be a number like 1, 2 or ½ (not a percentage).']);
  else if (d.dose > 100) errs.push(['dose', 'Amount per dose looks too large — check it.']);
  if (!d.times.length) errs.push([null, 'Pick at least one time of day.']);
  if (d.sched.type === 'weekdays' && !d.sched.days.length) errs.push([null, 'Tick at least one weekday.']);
  if (d.sched.type === 'interval' && !(d.sched.every >= 2 && d.sched.every <= 60)) errs.push(['every', '“Once every … days” must be between 2 and 60.']);
  if (!d.start) errs.push(['start', 'Pick a start date.']);
  if (d.end && d.start && d.end < d.start) errs.push(['end', 'The course can’t end before it starts.']);
  if (d.stock != null && (isNaN(d.stock) || d.stock < 0)) errs.push(['stock', 'Stock must be a count like 24 — leave empty to skip.']);
  if (d.pack != null && (isNaN(d.pack) || d.pack <= 0)) errs.push(['pack', 'Strip size must be a number like 10 or 15.']);
  if (!(d.lowDays >= 1 && d.lowDays <= 60)) errs.push(['lowDays', 'Warning days must be between 1 and 60.']);
  return errs;
}
const UNIT_LABEL = { ml: ['ml of syrup you have right now', 'ml in one bottle'], drop: ['Drops you have (approx.)', 'Drops in one bottle'], puff: ['Puffs left in hand', 'Puffs in one inhaler'], unit: ['Units you have right now', 'Units in one pen / vial'], sachet: ['Sachets you have right now', 'Sachets in one box'], apply: ['Applications left (approx.)', 'Applications in one tube'], capsule: ['Capsules you have right now', 'Capsules in one strip'], tablet: ['Tablets you have right now', 'Tablets in one strip'] };
function updateSummary() {
  const d = readForm(), box = $('#medSummary');
  const [sl, pl] = UNIT_LABEL[d.form] || UNIT_LABEL.tablet; $('#stockLabel').textContent = sl; $('#packLabel').textContent = pl;
  const s = d.sched.type; $('#weekdayPick').hidden = s !== 'weekdays'; $('#intervalPick').hidden = s !== 'interval';
  $$('[aria-invalid]', F).forEach(x => x.removeAttribute('aria-invalid'));
  const errs = validate(d);
  // Only flag fields the user has touched, but always show the message list.
  errs.forEach(([f]) => { if (f && F.elements[f].dataset.touched) F.elements[f].setAttribute('aria-invalid', 'true'); });
  if (errs.length) { box.className = 'summary bad'; box.innerHTML = errs.map(e => `<p>• ${esc(e[1])}</p>`).join(''); return errs; }
  const m = { ...d, active: true, id: editId || '_preview', stock: d.stock };
  const pd = perDay(m), who = d.personName.toLowerCase() === 'me' ? 'You take' : `${d.personName} takes`;
  let html = `<p><b>${esc(who)} ${fmtAmt(d.dose)} ${unit(d.form, d.dose)}</b> at ${d.times.map(fmtTime).join(' and ')}${FOOD[d.food] ? ', ' + FOOD[d.food] : ''}, ${esc(schedText(m))}.</p>`;
  html += `<p>That is ${+pd.toFixed(2)} ${unit(d.form, pd)} a day on average.</p>`;
  if (d.stock != null) {
    const f = forecast(m);
    if (f && f.runOut) html += `<p>${fmtAmt(d.stock)} ${unit(d.form, d.stock)} in hand will last <b>${f.days} day${f.days === 1 ? '' : 's'}</b> — runs out ${fmtDate(f.runOut, { weekday: 'long', day: 'numeric', month: 'short' })}.</p>`;
    else if (f && f.until) html += `<p>${fmtAmt(d.stock)} in hand is enough for the whole course (${fmtAmt(f.left)} spare).</p>`;
  }
  box.className = 'summary'; box.innerHTML = html; return [];
}
F.addEventListener('input', e => { if (e.target.name) e.target.dataset.touched = '1'; updateSummary(); });
F.addEventListener('change', updateSummary);

function openMed(id) {
  editId = id || null; F.reset(); $$('[data-touched]', F).forEach(x => delete x.dataset.touched);
  const m = id && S.meds.find(x => x.id === id);
  $('#medDialogTitle').textContent = m ? 'Edit medicine' : 'Add medicine';
  $('#medDelete').hidden = !m; $('#medPause').hidden = !m;
  $('#personList').innerHTML = S.people.map(p => `<option value="${esc(p.name)}">`).join('');
  if (m) {
    const E = F.elements;
    E.name.value = m.name; E.strength.value = m.strength || ''; E.person.value = person(m.personId)?.name || ''; E.dose.value = fmtAmt(m.dose); E.form.value = m.form;
    E.food.value = m.food; E.sched.value = m.sched.type; $$('input[name="wd"]', F).forEach(x => { x.checked = (m.sched.days || []).includes(+x.value); });
    E.every.value = m.sched.every || 2; E.start.value = m.start; E.end.value = m.end || '';
    E.stock.value = m.stock != null ? fmtAmt(m.stock) : ''; E.pack.value = m.pack ? fmtAmt(m.pack) : ''; E.lowDays.value = m.lowDays ?? 5; E.notes.value = m.notes || '';
    formTimes = [...m.times];
    $('#medPause').textContent = m.active ? 'Stop medicine' : 'Restart medicine';
  } else {
    F.elements.start.value = todayStr();
    F.elements.person.value = ui.person !== 'all' ? person(ui.person)?.name || '' : (S.people.length === 1 ? S.people[0].name : '');
    formTimes = ['08:00'];
  }
  renderTimes();
  dlg.showModal();
  setTimeout(() => F.elements.name.focus(), 30);
}
F.addEventListener('submit', e => {
  e.preventDefault();
  $$('input', F).forEach(x => { x.dataset.touched = '1'; });
  const errs = updateSummary();
  if (errs.length) { const f = errs.find(x => x[0]); if (f) F.elements[f[0]].focus(); else $('#medSummary').scrollIntoView({ block: 'nearest' }); return; }
  const d = readForm();
  let p = S.people.find(x => x.name.toLowerCase() === d.personName.toLowerCase());
  if (!p) { p = { id: uid(), name: d.personName, color: COLORS[S.people.length % COLORS.length] }; S.people.push(p); }
  const sched = { type: d.sched.type };
  if (d.sched.type === 'weekdays') sched.days = d.sched.days;
  if (d.sched.type === 'interval') sched.every = d.sched.every;
  const rec = { name: d.name, strength: d.strength, personId: p.id, dose: d.dose, form: d.form, times: d.times, food: d.food, sched, start: d.start, end: d.end || '', stock: d.stock == null ? null : +d.stock.toFixed(3), pack: d.pack || null, lowDays: d.lowDays, notes: d.notes };
  if (editId) Object.assign(S.meds.find(x => x.id === editId), rec);
  else S.meds.push({ id: uid(), active: true, created: Date.now(), ...rec });
  pruneEmptyPeople(); save(); dlg.close(); render();
  toast(editId ? 'Saved.' : `${d.name} added for ${p.name}.`);
});
$('#medDelete').addEventListener('click', () => {
  const m = S.meds.find(x => x.id === editId); if (!m) return;
  if (!confirm(`Delete ${m.name}? Its tick history will be removed too. (Use “Stop medicine” to keep history.)`)) return;
  S.meds = S.meds.filter(x => x.id !== editId);
  for (const d of Object.keys(S.log)) { for (const k of Object.keys(S.log[d])) if (k.startsWith(editId + '|')) delete S.log[d][k]; if (!Object.keys(S.log[d]).length) delete S.log[d]; }
  pruneEmptyPeople(); save(); dlg.close(); render(); toast(`${m.name} deleted.`);
});
$('#medPause').addEventListener('click', () => {
  const m = S.meds.find(x => x.id === editId); if (!m) return;
  m.active = !m.active; save(); dlg.close(); render(); toast(m.active ? `${m.name} restarted.` : `${m.name} stopped. It stays in your list.`);
});
function pruneEmptyPeople() { S.people = S.people.filter(p => S.meds.some(m => m.personId === p.id)); }

/* ---------- stock dialog ---------- */
const sdlg = $('#stockDialog'), SF = $('#stockForm'); let stockId = null;
function openStock(id) {
  const m = S.meds.find(x => x.id === id); if (!m) return; stockId = id; SF.reset();
  $('#stockDialogTitle').textContent = `Add stock · ${m.name}`;
  $('#looseUnit').textContent = unit(m.form, 2);
  SF.elements.packs.closest('label').firstChild.textContent = `${packWord(m.form, 2)[0].toUpperCase() + packWord(m.form, 2).slice(1)} bought${m.pack ? ` (${fmtAmt(m.pack)} each)` : ''} `;
  SF.elements.packs.disabled = !m.pack; if (!m.pack) SF.elements.packs.value = 0;
  $('#stockFor').textContent = m.stock == null ? 'You are not counting this medicine yet. Enter how many you have now to start.' : `Now: ${fmtAmt(m.stock)} ${unit(m.form, m.stock)}.` + (m.pack ? '' : ' Tip: add the strip size in Edit to count strips.');
  if (m.stock == null) { SF.elements.setExact.checked = true; }
  stockSummary(); sdlg.showModal();
}
function stockCalc() {
  const m = S.meds.find(x => x.id === stockId); const E = SF.elements;
  $('#exactWrap').hidden = !E.setExact.checked;
  if (E.setExact.checked) { const x = parseAmt(E.exact.value); return { m, val: x, err: x == null || isNaN(x) || x < 0 ? 'Type the count you have now, like 30.' : null }; }
  const packs = parseInt(E.packs.value || '0', 10), loose = parseAmt(E.loose.value) ?? 0;
  if (isNaN(packs) || packs < 0 || isNaN(loose) || loose < 0) return { m, err: 'Use whole numbers like 2 strips and 0 loose.' };
  const add = packs * (m.pack || 0) + loose;
  return { m, val: (m.stock || 0) + add, add, err: add <= 0 ? 'Enter how many you bought.' : null };
}
function stockSummary() {
  const r = stockCalc(), box = $('#stockSummary');
  if (r.err) { box.className = 'summary bad'; box.textContent = r.err; return r; }
  const f = forecast({ ...r.m, stock: r.val });
  box.className = 'summary';
  box.textContent = (r.add != null ? `${fmtAmt(r.m.stock || 0)} + ${fmtAmt(r.add)} = ${fmtAmt(r.val)} ${unit(r.m.form, r.val)}. ` : `New count: ${fmtAmt(r.val)} ${unit(r.m.form, r.val)}. `) +
    (f && f.runOut ? `Lasts ${f.days} day${f.days === 1 ? '' : 's'}, until ${fmtDate(f.runOut)}.` : f && f.until ? 'Enough for the rest of the course.' : '');
  return r;
}
SF.addEventListener('input', stockSummary); SF.addEventListener('change', stockSummary);
SF.addEventListener('submit', e => {
  e.preventDefault(); const r = stockSummary(); if (r.err) return;
  r.m.stock = +r.val.toFixed(3); save(); sdlg.close(); render(); toast(`${r.m.name}: ${fmtAmt(r.m.stock)} in stock.`);
});

/* ---------- menu: people, backup, reminders ---------- */
const mdlg = $('#menuDialog');
$('#btnMenu').addEventListener('click', () => { renderPeopleEdit(); $('#icsNote').textContent = ''; mdlg.showModal(); });
function renderPeopleEdit() {
  $('#peopleEdit').innerHTML = S.people.length ? S.people.map(p => `<div class="person-edit"><input type="color" value="${esc(p.color)}" data-pc="${p.id}" aria-label="Colour for ${esc(p.name)}"><input value="${esc(p.name)}" data-pn="${p.id}" aria-label="Name" maxlength="30"><span class="opt">${S.meds.filter(m => m.personId === p.id).length} med.</span></div>`).join('') +
    '<p class="hint">Rename or recolour here. A person appears when you add a medicine for them and disappears when they have none.</p>' : '<p class="hint">People are added automatically when you add a medicine “for whom”.</p>';
}
$('#peopleEdit').addEventListener('change', e => {
  const t = e.target, p = person(t.dataset.pc || t.dataset.pn); if (!p) return;
  if (t.dataset.pc) p.color = t.value;
  else { const n = t.value.trim(); if (!n) { t.value = p.name; return; } if (S.people.some(x => x !== p && x.name.toLowerCase() === n.toLowerCase())) { toast('Another person already has that name.'); t.value = p.name; return; } p.name = n; }
  save(); render();
});
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
$('#btnExport').addEventListener('click', () => download(`dosebook-backup-${todayStr()}.json`, JSON.stringify({ app: 'dosebook', exported: new Date().toISOString(), ...S }, null, 2), 'application/json'));
$('#btnCsv').addEventListener('click', () => {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['date', 'time', 'person', 'medicine', 'strength', 'dose', 'unit', 'status', 'marked_at']];
  Object.keys(S.log).sort().forEach(d => Object.entries(S.log[d]).forEach(([k, v]) => {
    const [id, t] = k.split('|'); const m = S.meds.find(x => x.id === id); if (!m) return;
    rows.push([d, t, person(m.personId)?.name, m.name, m.strength, m.dose, unit(m.form, m.dose), v.s, new Date(v.at).toISOString()]);
  }));
  if (rows.length === 1) return toast('No ticks yet — mark some doses first.');
  download(`dosebook-history-${todayStr()}.csv`, rows.map(r => r.map(q).join(',')).join('\r\n'), 'text/csv');
});
$('#importFile').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (!d || !Array.isArray(d.meds) || !Array.isArray(d.people) || typeof d.log !== 'object') throw new Error('shape');
    d.meds.forEach(m => { if (!m.id || !m.name || !Array.isArray(m.times) || typeof m.dose !== 'number') throw new Error('med'); });
    if (S.meds.length && !confirm(`Replace your current ${S.meds.length} medicine(s) with the ${d.meds.length} in this backup?`)) return;
    S = { v: 1, people: d.people, meds: d.meds, log: d.log || {} }; save(); mdlg.close(); render(); toast(`Imported ${d.meds.length} medicine(s).`);
  } catch (err) { toast('That file is not a Dosebook backup.'); }
});
$('#btnReset').addEventListener('click', () => {
  if (!S.meds.length) return toast('Nothing to delete.');
  if (!confirm('Delete all medicines, people and history from this device? Export a backup first if unsure.')) return;
  S = blank(); save(); ui.person = 'all'; mdlg.close(); render(); toast('All data deleted.');
});
$('#btnSample').addEventListener('click', () => { if (S.meds.length && !confirm('Replace your data with the sample family?')) return; mdlg.close(); loadSample(true); });

/* Calendar reminders (.ics) */
function icsEsc(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
function fold(line) { const out = []; while (line.length > 72) { out.push(line.slice(0, 72)); line = ' ' + line.slice(72); } out.push(line); return out.join('\r\n'); }
$('#btnIcs').addEventListener('click', () => {
  const today = todayStr();
  const meds = medsFor().filter(m => m.active && !(m.end && m.end < today));
  if (!meds.length) { $('#icsNote').textContent = 'Add a current medicine first.'; return; }
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dosebook//Medicine reminders//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Medicines (Dosebook)'];
  let n = 0;
  meds.forEach(m => {
    const p = person(m.personId);
    let first = m.start > today ? m.start : today;
    if (m.sched.type === 'interval') { const k = Math.ceil(diffDays(m.start, first) / m.sched.every); first = addDays(m.start, Math.max(0, k) * m.sched.every); }
    if (m.sched.type === 'weekdays') { let g = 0; while (!isDue(m, first) && g++ < 8) first = addDays(first, 1); }
    let rule = 'FREQ=DAILY';
    if (m.sched.type === 'interval') rule = `FREQ=DAILY;INTERVAL=${m.sched.every}`;
    if (m.sched.type === 'weekdays') rule = `FREQ=WEEKLY;BYDAY=${m.sched.days.map(d => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d]).join(',')}`;
    if (m.end) rule += `;UNTIL=${m.end.replace(/-/g, '')}T235959`;
    m.times.forEach(t => {
      const dt = first.replace(/-/g, '') + 'T' + t.replace(':', '') + '00';
      const sum = `${p ? p.name + ': ' : ''}${m.name} - ${fmtAmt(m.dose)} ${unit(m.form, m.dose)}${FOOD[m.food] ? ', ' + FOOD[m.food] : ''}`;
      L.push('BEGIN:VEVENT', `UID:${m.id}-${t.replace(':', '')}@dosebook`, `DTSTAMP:${stamp}`, `DTSTART:${dt}`, 'DURATION:PT10M', `RRULE:${rule}`,
        fold(`SUMMARY:${icsEsc(sum)}`), fold(`DESCRIPTION:${icsEsc((m.strength ? m.strength + '. ' : '') + (m.notes ? m.notes + '. ' : '') + 'Open Dosebook to tick it off.')}`),
        'BEGIN:VALARM', 'ACTION:DISPLAY', fold(`DESCRIPTION:${icsEsc(sum)}`), 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
      n++;
    });
  });
  L.push('END:VCALENDAR');
  download(`dosebook-reminders${ui.person !== 'all' ? '-' + (person(ui.person)?.name || '').toLowerCase().replace(/\W+/g, '-') : ''}.ics`, L.join('\r\n') + '\r\n', 'text/calendar');
  $('#icsNote').textContent = `${n} repeating reminder${n === 1 ? '' : 's'} saved${ui.person !== 'all' ? ' for ' + person(ui.person)?.name : ''}. Times use this phone's clock (${Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time'}). If you import again later, delete the old Dosebook calendar first to avoid doubles.`;
});

/* ---------- dialogs: close buttons ---------- */
document.addEventListener('click', e => { const c = e.target.closest('[data-close]'); if (c) c.closest('dialog').close(); });
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
$('#btnAdd').addEventListener('click', () => openMed());
$('#btnAdd2').addEventListener('click', () => openMed());

/* ---------- sample family ---------- */
function loadSample(force) {
  if (S.meds.length && !force) return;
  const t = todayStr(), ago = n => addDays(t, -n);
  const papa = { id: uid(), name: 'Papa', color: COLORS[0] }, maa = { id: uid(), name: 'Maa', color: COLORS[1] }, me = { id: uid(), name: 'Me', color: COLORS[2] };
  const med = o => ({ id: uid(), active: true, created: Date.now(), strength: '', food: 'after', sched: { type: 'daily' }, start: ago(60), end: '', pack: 10, lowDays: 5, notes: '', form: 'tablet', dose: 1, ...o });
  const sunday = new Date().getDay() === 0 ? t : addDays(t, 7 - new Date().getDay());
  S = { v: 1, people: [papa, maa, me], log: {}, meds: [
    med({ personId: papa.id, name: 'Telma 40', strength: '40 mg · BP', times: ['08:00'], stock: 4, pack: 15, notes: 'Dr. Mehta — review in March' }),
    med({ personId: papa.id, name: 'Glycomet 500', strength: 'Metformin · sugar', times: ['08:00', '21:30'], stock: 38, pack: 10 }),
    med({ personId: papa.id, name: 'Vitamin D3 60K', strength: 'weekly sachet', form: 'sachet', times: ['09:00'], sched: { type: 'weekdays', days: [0] }, start: ago(30), end: addDays(sunday, 21), stock: 2, pack: 4, food: 'with' }),
    med({ personId: maa.id, name: 'Thyronorm 50', strength: '50 mcg · thyroid', times: ['06:30'], food: 'before', stock: 62, pack: 100, notes: 'Empty stomach, 30 min before tea' }),
    med({ personId: maa.id, name: 'Shelcal 500', strength: 'calcium', times: ['13:30'], stock: 11, pack: 15 }),
    med({ personId: me.id, name: 'Azithral 500', strength: 'antibiotic course', times: ['13:30'], start: ago(1), end: addDays(t, 1), stock: 2, pack: 3, food: 'any' }),
  ] };
  // a little history so the chart and checklist look lived-in
  const [telma, glyc, , thy, shel, azi] = S.meds;
  for (let i = 1; i <= 3; i++) {
    const d = ago(i); S.log[d] = {};
    [[telma, '08:00'], [glyc, '08:00'], [glyc, '21:30'], [thy, '06:30'], [shel, '13:30']].forEach(([m, tm], j) => { S.log[d][logKey(m, tm)] = { s: i === 2 && j === 4 ? 'skipped' : 'taken', at: Date.now() - i * 86400000 }; });
  }
  S.log[ago(1)][logKey(azi, '13:30')] = { s: 'taken', at: Date.now() - 86400000 };
  if (nowMins() > tMins('06:30') + 20) (S.log[t] = S.log[t] || {})[logKey(thy, '06:30')] = { s: 'taken', at: Date.now() - 3600000 };
  save(); ui.person = 'all'; ui.view = 'today'; ui.day = t; render(); toast('Sample family loaded — try ticking a dose.');
}

/* ---------- boot ---------- */
if (new URLSearchParams(location.search).has('sample') && !S.meds.length) loadSample();
render();
setInterval(() => { if (ui.view === 'today' && !document.hidden && !$('dialog[open]')) render(); }, 60000);
let lastDay = todayStr();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const t = todayStr(); if (t !== lastDay) { if (ui.day === lastDay) ui.day = t; lastDay = t; ui.weekStart = mondayOf(t); }
  render();
});
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
