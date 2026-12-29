/* Recallpad: notes → flashcards → exam-aware spaced repetition. All data stays in localStorage. */
'use strict';

// ---------- helpers ----------
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const parseYMD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseYMD(s); d.setDate(d.getDate() + n); return ymd(d); };
const diffDays = (a, b) => Math.round((parseYMD(b) - parseYMD(a)) / 86400000); // b - a
const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && ymd(parseYMD(s)) === s;
const fmtDate = s => parseYMD(s).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const plural = (n, w, p) => `${n} ${n === 1 ? w : (p || w + 's')}`;
const norm = s => String(s).toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, ' ').trim();
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const hue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

// ---------- storage ----------
const KEY = 'recallpad:v1', KEYKEY = 'recallpad:apikey';
const defaults = () => ({ decks: [], cards: [], log: {}, extra: {}, settings: { model: 'claude-haiku-5-5', newPerDay: 15, theme: 'auto' } });
let db;
try { db = Object.assign(defaults(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { db = defaults(); }
db.settings = Object.assign(defaults().settings, db.settings || {});
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { toast('Couldn’t save: browser storage is full or blocked.'); } };
const getKey = () => localStorage.getItem(KEYKEY) || '';
const deckById = id => db.decks.find(d => d.id === id);
const cardsOf = id => db.cards.filter(c => c.deck === id);

function applyTheme() {
  const t = db.settings.theme;
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
}
applyTheme();

// ---------- toast ----------
let toastT;
function toast(msg, action, fn) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>` + (action ? `<button type="button">${esc(action)}</button>` : '');
  t.hidden = false;
  if (action) t.querySelector('button').onclick = () => { t.hidden = true; fn(); };
  clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), action ? 6000 : 3200);
}

// ---------- scheduling ----------
// Returns the new state for a card if rated r (1 Forgot, 2 Hard, 3 Got it, 4 Easy).
function schedule(c, r) {
  const t = today();
  let ease = c.ease || 2.5, ivl = c.ivl || 0, lapses = c.lapses || 0;
  if (r === 1) { if (ivl > 0) lapses++; ease = Math.max(1.3, ease - 0.2); ivl = 0; }
  else if (ivl === 0) { ivl = r === 2 ? 1 : r === 3 ? 2 : 4; if (r === 4) ease += 0.1; }
  else if (r === 2) { ivl = Math.max(1, Math.round(ivl * 1.2)); ease = Math.max(1.3, ease - 0.15); }
  else if (r === 3) { ivl = Math.max(ivl + 1, Math.round(ivl * ease)); }
  else { ivl = Math.max(ivl + 2, Math.round(ivl * ease * 1.3)); ease += 0.15; }
  ivl = Math.min(ivl, 3650);
  let capped = false;
  const d = deckById(c.deck);
  if (d && validDate(d.exam) && ivl > 0) {
    const left = diffDays(t, d.exam);
    // Never schedule after the exam: the last review lands on the day before it.
    if (left >= 2 && ivl > left - 1) { ivl = left - 1; capped = true; }
    else if (left === 1 && ivl > 1) { ivl = 1; capped = true; }
  }
  return { ivl, ease: Math.round(ease * 100) / 100, lapses, due: addDays(t, ivl), capped };
}
function fmtIvl(s) {
  if (s.ivl === 0) return 'again soon';
  const n = s.ivl;
  const base = n === 1 ? 'tomorrow' : n < 31 ? `${n} days` : n < 365 ? `${Math.round(n / 30)} mo` : `${(n / 365).toFixed(1)} yr`;
  return s.capped ? `${base} · pre-exam` : base;
}

function examInfo(d) {
  if (!d || !validDate(d.exam)) return null;
  const left = diffDays(today(), d.exam);
  return { left, date: d.exam };
}
// how many new cards a deck should introduce today
function newLimit(d) {
  const t = today();
  const cs = cardsOf(d.id);
  const unseen = cs.filter(c => !c.introduced).length;
  const seenToday = cs.filter(c => c.introduced === t).length;
  let lim = db.settings.newPerDay;
  const ex = examInfo(d);
  if (ex && ex.left >= 1) {
    const need = Math.ceil((unseen + seenToday) / Math.max(1, ex.left - 1));
    lim = Math.max(lim, need);
  }
  if (db.extra[d.id] && db.extra[d.id].date === t) lim += db.extra[d.id].n;
  return Math.max(0, Math.min(unseen, lim - seenToday));
}
function deckDue(d) {
  const t = today();
  const cs = cardsOf(d.id);
  const due = cs.filter(c => c.introduced && c.due <= t);
  const nl = newLimit(d);
  const fresh = cs.filter(c => !c.introduced).sort((a, b) => (a.created || 0) - (b.created || 0)).slice(0, nl);
  return { due, fresh, unseen: cs.filter(c => !c.introduced).length };
}
function deckCounts(d) {
  const cs = cardsOf(d.id);
  const m = cs.filter(c => c.introduced && c.ivl >= 21).length;
  const n = cs.filter(c => !c.introduced).length;
  return { total: cs.length, mature: m, learning: cs.length - m - n, unseen: n };
}

// ---------- tabs ----------
const VIEWS = ['today', 'make', 'decks', 'settings'];
let currentView = 'today';
function go(v) {
  if (session) endSession(true);
  currentView = v;
  VIEWS.forEach(x => {
    $('#view-' + x).hidden = x !== v;
    $('#tab-' + x).setAttribute('aria-selected', String(x === v));
  });
  $('#view-review').hidden = true;
  if (v === 'today') renderToday();
  if (v === 'make') renderMake();
  if (v === 'decks') { if (!openDeck || !deckById(openDeck)) showDeckList(); else renderDeckDetail(); }
  if (v === 'settings') renderSettings();
  window.scrollTo({ top: 0 });
}
VIEWS.forEach(v => $('#tab-' + v).addEventListener('click', () => go(v)));
$$('.tabs [role=tab]').forEach((b, i, all) => b.addEventListener('keydown', e => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const n = all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length]; n.focus(); n.click();
}));
document.addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) go(g.dataset.go); });

// ---------- TODAY ----------
function streak() {
  let s = 0, d = today();
  if (!db.log[d]) d = addDays(d, -1);
  while (db.log[d]) { s++; d = addDays(d, -1); }
  return s;
}
function renderToday() {
  const has = db.cards.length > 0;
  $('#todayEmpty').hidden = has;
  $('#todayMain').hidden = !has;
  if (!has) return;
  const t = today();
  $('#todayDate').textContent = fmtDate(t);
  let due = 0, fresh = 0, unseenAll = 0;
  const rows = db.decks.map(d => { const q = deckDue(d); due += q.due.length; fresh += q.fresh.length; unseenAll += q.unseen; return { d, q }; });
  const learned = db.cards.filter(c => c.introduced).length;
  $('#stats').innerHTML = [
    [due + fresh, 'to revise now'], [db.log[t] || 0, 'answered today'],
    [streak(), 'day streak'], [`${learned}/${db.cards.length}`, 'cards learned']
  ].map(([b, s]) => `<div class="stat"><b>${esc(b)}</b><span>${s}</span></div>`).join('');
  const total = due + fresh;
  if (total) {
    const mins = Math.max(1, Math.round(total * 20 / 60));
    $('#todayLine').textContent = `${plural(total, 'card')} to revise: ${plural(due, 'review')} and ${fresh} new. About ${plural(mins, 'minute')}.`;
  } else {
    const next = db.cards.filter(c => c.introduced && c.due > t).map(c => c.due).sort()[0];
    $('#todayLine').textContent = '✅ All caught up for today.' + (next ? ` Next cards come back ${next === addDays(t, 1) ? 'tomorrow' : 'on ' + fmtDate(next)}.` : '');
  }
  $('#startAll').hidden = !total;
  $('#extraNew').hidden = !!total || unseenAll === 0;
  $('#deckQueue').innerHTML = rows.map(({ d, q }) => {
    const ex = examInfo(d);
    const chip = ex ? (ex.left < 0 ? `<span class="chip past">Exam passed</span>` : ex.left === 0 ? `<span class="chip soon">Exam today · all the best!</span>` : `<span class="chip ${ex.left <= 7 ? 'soon' : ''}">Exam in ${plural(ex.left, 'day')}</span>`) : '';
    const n = q.due.length + q.fresh.length;
    return `<div class="dq"><div><div class="dq-name">${esc(d.name)} ${chip}</div>
      <div class="dq-meta">${n ? `${q.due.length} due · ${q.fresh.length} new` : 'Nothing due'}${q.unseen ? ` · ${q.unseen} not learned yet` : ''}</div></div>
      ${n ? `<button class="btn small" data-rev="${d.id}">Revise</button>` : ''}</div>`;
  }).join('');
  // forecast
  const days = [...Array(7)].map((_, i) => addDays(t, i + 1));
  const counts = days.map(d => db.cards.filter(c => c.introduced && (c.due === d)).length);
  const mx = Math.max(1, ...counts);
  $('#forecast').setAttribute('aria-label', 'Reviews due: ' + days.map((d, i) => `${fmtDate(d)} ${counts[i]}`).join(', '));
  $('#forecast').innerHTML = days.map((d, i) => `<div class="fc"><b>${counts[i]}</b><i style="height:${Math.round(counts[i] / mx * 80)}%"></i><span>${parseYMD(d).toLocaleDateString(undefined, { weekday: 'short' })}</span></div>`).join('');
}
$('#deckQueue').addEventListener('click', e => { const b = e.target.closest('[data-rev]'); if (b) startSession(b.dataset.rev); });
$('#startAll').addEventListener('click', () => startSession(null));
function addExtra(deckId) {
  const t = today();
  (deckId ? [deckById(deckId)] : db.decks).forEach(d => {
    if (!d) return;
    const e = db.extra[d.id] && db.extra[d.id].date === t ? db.extra[d.id] : { date: t, n: 0 };
    e.n += 10; db.extra[d.id] = e;
  });
  save();
}
$('#extraNew').addEventListener('click', () => { addExtra(null); startSession(null); });

// ---------- REVIEW SESSION ----------
let session = null; // { ids:[], i, deck, done, undo:[] , revealed, picked, order:[] }
function startSession(deckId) {
  const decks = deckId ? [deckById(deckId)].filter(Boolean) : db.decks;
  let rev = [], fresh = [];
  decks.forEach(d => { const q = deckDue(d); rev.push(...q.due); fresh.push(...q.fresh); });
  rev = shuffle(rev).sort((a, b) => a.due.localeCompare(b.due));
  const ids = [...rev, ...fresh].map(c => c.id);
  if (!ids.length) { toast('Nothing to revise right now.'); return; }
  session = { ids, i: 0, deck: deckId, done: 0, again: 0, undo: [] };
  VIEWS.forEach(x => ($('#view-' + x).hidden = true));
  $('#view-review').hidden = false;
  $('#reviewDone').hidden = true;
  $('#reviewCard').hidden = false; $$('.review-actions').forEach(x => (x.hidden = false));
  showCard();
  window.scrollTo({ top: 0 });
}
function curCard() { return session && db.cards.find(c => c.id === session.ids[session.i]); }
function showCard() {
  const c = curCard();
  if (!c) { finishSession(); return; }
  session.revealed = false; session.picked = null;
  const d = deckById(c.deck);
  $('#rvDeck').textContent = d ? d.name : '';
  $('#rvCtx').textContent = c.ctx ? '· ' + c.ctx : '';
  $('#rvState').textContent = !c.introduced ? 'New' : c.ivl === 0 ? 'Relearning' : 'Review';
  if (c.type === 'cloze') $('#rvQ').innerHTML = esc(c.q).replace(/_{3,}/, '<span class="blank" aria-label="blank"></span>');
  else $('#rvQ').textContent = c.q;
  const opts = $('#rvOptions');
  if (c.type === 'mcq' && Array.isArray(c.options) && c.options.length > 1) {
    session.order = shuffle(c.options);
    opts.innerHTML = session.order.map((o, i) => `<button class="opt" data-opt="${i}"><kbd>${i + 1}</kbd><span>${esc(o)}</span></button>`).join('');
    opts.hidden = false;
  } else { opts.hidden = true; opts.innerHTML = ''; session.order = null; }
  $('#rvA').hidden = true;
  $('#rvExplain').hidden = true;
  $('#showAns').hidden = false;
  $('#showAns').innerHTML = session.order ? 'Pick an option, or show answer <kbd>Space</kbd>' : 'Show answer <kbd>Space</kbd>';
  $('#rateRow').hidden = true; $('#rateHint').hidden = true;
  $('#explainBtn').hidden = true;
  $('#undoBtn').disabled = !session.undo.length;
  const left = session.ids.length - session.i;
  $('#progText').textContent = `${plural(left, 'card')} left`;
  $('#progBar').style.width = `${Math.round(session.i / session.ids.length * 100)}%`;
  $('#showAns').focus({ preventScroll: true });
}
function reveal() {
  const c = curCard(); if (!c || session.revealed) return;
  session.revealed = true;
  const a = $('#rvA');
  if (c.type === 'cloze' && c.full) {
    const i = c.full.indexOf(c.a);
    a.innerHTML = i >= 0 ? esc(c.full.slice(0, i)) + '<mark>' + esc(c.a) + '</mark>' + esc(c.full.slice(i + c.a.length)) : '<mark>' + esc(c.a) + '</mark>';
  } else a.textContent = c.a;
  if (session.order) {
    $$('#rvOptions .opt').forEach((b, i) => {
      b.disabled = true;
      if (session.order[i] === c.a) b.classList.add('right');
      else if (session.picked === i) b.classList.add('wrong');
    });
    if (session.picked != null) {
      const ok = session.order[session.picked] === c.a;
      a.innerHTML = (ok ? '✅ Correct. ' : '❌ Not quite. The answer is: ') + '<mark>' + esc(c.a) + '</mark>';
    }
  }
  a.hidden = false;
  if (c.explain) { $('#rvExplain').textContent = c.explain; $('#rvExplain').hidden = false; }
  $('#showAns').hidden = true;
  [1, 2, 3, 4].forEach(r => ($('#iv' + r).textContent = fmtIvl(schedule(c, r))));
  $('#rateRow').hidden = false; $('#rateHint').hidden = false;
  $('#explainBtn').hidden = !getKey() || !!c.explain;
  const wrong = session.order && session.picked != null && session.order[session.picked] !== c.a;
  $(wrong ? '.rate-btn.r1' : '.rate-btn.r3').focus({ preventScroll: true });
}
function rate(r) {
  const c = curCard(); if (!c || !session.revealed) return;
  const t = today();
  session.undo.push({ card: JSON.parse(JSON.stringify(c)), ids: [...session.ids], i: session.i, done: session.done, again: session.again, log: db.log[t] || 0 });
  if (session.undo.length > 30) session.undo.shift();
  const s = schedule(c, r);
  Object.assign(c, { ivl: s.ivl, ease: s.ease, lapses: s.lapses, due: s.due, last: t, reps: (c.reps || 0) + 1 });
  if (!c.introduced) c.introduced = t;
  db.log[t] = (db.log[t] || 0) + 1;
  session.done++;
  if (r === 1) { session.again++; session.ids.splice(Math.min(session.ids.length, session.i + 4), 0, c.id); }
  save();
  session.i++;
  showCard();
}
function undo() {
  if (!session || !session.undo.length) return;
  const u = session.undo.pop();
  const idx = db.cards.findIndex(c => c.id === u.card.id);
  if (idx >= 0) db.cards[idx] = u.card;
  Object.assign(session, { ids: u.ids, i: u.i, done: u.done, again: u.again });
  db.log[today()] = u.log; if (!u.log) delete db.log[today()];
  save();
  $('#reviewDone').hidden = true; $('#reviewCard').hidden = false; $$('.review-actions').forEach(x => (x.hidden = false));
  showCard();
}
function finishSession() {
  $('#progBar').style.width = '100%';
  $('#progText').textContent = '';
  $('#reviewCard').hidden = true; $$('.review-actions').forEach(x => (x.hidden = true));
  $('#reviewDone').hidden = false;
  const unique = new Set(session.ids).size;
  $('#doneLine').textContent = `You answered ${plural(session.done, 'card')} (${unique} different)` + (session.again ? `, and went back over ${session.again} you’d forgotten.` : ', with nothing forgotten. Excellent!') + ` Streak: ${plural(streak(), 'day')}.`;
  const decks = session.deck ? [deckById(session.deck)].filter(Boolean) : db.decks;
  $('#doneMore').hidden = !decks.some(d => cardsOf(d.id).some(c => !c.introduced));
  $('#undoBtn').disabled = !session.undo.length;
  $('#doneBack').focus();
}
function endSession(silent) {
  session = null;
  $('#view-review').hidden = true;
  if (!silent) go('today');
}
$('#showAns').addEventListener('click', reveal);
$('#rvOptions').addEventListener('click', e => { const b = e.target.closest('[data-opt]'); if (b && session && !session.revealed) { session.picked = +b.dataset.opt; reveal(); } });
$('#rateRow').addEventListener('click', e => { const b = e.target.closest('[data-rate]'); if (b) rate(+b.dataset.rate); });
$('#undoBtn').addEventListener('click', undo);
$('#endReview').addEventListener('click', () => endSession());
$('#doneBack').addEventListener('click', () => endSession());
$('#doneMore').addEventListener('click', () => { const d = session.deck; addExtra(d); startSession(d); });
$('#editCur').addEventListener('click', () => { const c = curCard(); if (c) openEdit(c.id, () => { if (!db.cards.find(x => x.id === c.id)) { session.ids = session.ids.filter(x => x !== c.id); } showCard(); }); });
$('#explainBtn').addEventListener('click', async () => {
  const c = curCard(); if (!c) return;
  const b = $('#explainBtn'); b.disabled = true; b.textContent = 'Explaining…';
  try {
    c.explain = (await explainCard(c)).trim(); save();
    if (curCard() === c) { $('#rvExplain').textContent = c.explain; $('#rvExplain').hidden = false; b.hidden = true; }
  } catch (e) { toast(e.message); }
  b.disabled = false; b.textContent = 'Explain this';
});
document.addEventListener('keydown', e => {
  if (!session || $('#view-review').hidden || document.querySelector('dialog[open]')) return;
  if (e.target.matches('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
  const doneShown = !$('#reviewDone').hidden;
  if (e.key === 'Escape') { e.preventDefault(); endSession(); return; }
  if (e.key === 'u' || e.key === 'U') { e.preventDefault(); undo(); return; }
  if (doneShown) return;
  if (e.key === 'e' || e.key === 'E') { e.preventDefault(); $('#editCur').click(); return; }
  if (!session.revealed) {
    if (e.key === ' ' || e.key === 'Enter') { if (e.target.closest('.opt, .tools')) return; e.preventDefault(); reveal(); }
    else if (session.order && /^[1-9]$/.test(e.key) && +e.key <= session.order.length) { e.preventDefault(); session.picked = +e.key - 1; reveal(); }
  } else if (/^[1-4]$/.test(e.key)) { e.preventDefault(); rate(+e.key); }
  else if (e.key === ' ') { e.preventDefault(); rate(3); }
});

// ---------- EDIT DIALOG ----------
let editId = null, editDone = null;
function openEdit(id, done) {
  const c = db.cards.find(x => x.id === id); if (!c) return;
  editId = id; editDone = done || null;
  $('#edQ').value = c.q; $('#edA').value = c.a;
  $('#edMcq').hidden = c.type !== 'mcq';
  $('#edOpts').value = c.type === 'mcq' ? [c.a, ...(c.options || []).filter(o => o !== c.a)].join('\n') : '';
  $('#editDlg').showModal(); $('#edQ').focus();
}
$('#editForm').addEventListener('submit', e => {
  e.preventDefault();
  const c = db.cards.find(x => x.id === editId);
  const q = $('#edQ').value.trim(), a = $('#edA').value.trim();
  if (!q || !a) { toast('A card needs both a question and an answer.'); return; }
  if (c) {
    if (c.type === 'mcq') {
      const opts = $('#edOpts').value.split('\n').map(s => s.trim()).filter(Boolean);
      const rest = opts.filter(o => o !== a && o !== c.a);
      c.options = [a, ...rest];
      if (c.options.length < 2) { c.type = 'qa'; delete c.options; }
    }
    if (c.type === 'cloze') {
      if (c.full && c.full.includes(c.a) && !c.full.includes(a)) c.full = c.full.replace(c.a, a);
      if (!/_{3,}/.test(q)) c.type = 'qa';
    }
    c.q = q; c.a = a; delete c.explain; save();
  }
  $('#editDlg').close(); afterEdit();
});
$('#edCancel').addEventListener('click', () => { $('#editDlg').close(); });
$('#edDelete').addEventListener('click', () => {
  const idx = db.cards.findIndex(x => x.id === editId); if (idx < 0) return;
  const [gone] = db.cards.splice(idx, 1); save();
  $('#editDlg').close(); afterEdit();
  toast('Card deleted.', 'Undo', () => { db.cards.splice(idx, 0, gone); save(); refresh(); });
});
function afterEdit() { const f = editDone; editDone = null; if (f) f(); else refresh(); }
function refresh() {
  if (session && !$('#view-review').hidden) { showCard(); return; }
  if (currentView === 'decks') { if (openDeck && deckById(openDeck)) renderDeckDetail(); else showDeckList(); }
  else if (currentView === 'today') renderToday();
}

// ---------- OFFLINE CARD MAKER ----------
const STOP = new Set('the a an and or of to in on for with by from at as is are was were be been being this that these those it its into than then also which who whom whose what when where why how not no but if so such can could may might will would shall should do does did have has had very more most many much some any each other their there they them we our you your he she his her i me my about over under between during after before because while'.split(' '));
const PRON = /^(this|that|these|those|it|they|there|he|she|we|you|i|here|which|what|such|one|some|many|all|each|both|its|their|our|his|her)\b/i;
const NOT_TERMS = /^(note|notes|example|examples|e\.?g|eg|ans|answer|q|question|remember|tip|important|imp|hint|ex|i\.?e|ref|page|chapter|ch|unit|topic|date|time|step|steps)$/i;
const BULLET = /^\s*(?:[-*•●▪◦‣·–]|\(?\d{1,2}[.)]|\(?[a-hivx]{1,3}[.)])\s+/i;
const UNIT = '(?:%|°\\s?[CF]|km\\/h|km|kg|mg|ml|mm|cm|m\\/s|m|g|L|l|K|J|W|V|Hz|years?|days?|hours?|minutes?|seconds?|crores?|lakhs?|million|billion|per ?cent)';
const NUM_RE = new RegExp(`(\\d+(?:[.,]\\d+)*)(\\s?${UNIT})?`, 'g');
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const lcFirst = s => (s && !/^[A-Z]{2}/.test(s)) ? s[0].toLowerCase() + s.slice(1) : s;
const words = s => (String(s).match(/\S+/g) || []).length;
const isPluralish = t => { const last = t.trim().split(/\s+/).pop().toLowerCase(); return /[^su]s$/.test(last) && !/(sis|ss|us|is)$/.test(last); };

function findNumber(s) {
  for (const m of s.matchAll(NUM_RE)) {
    const before = s[m.index - 1] || ' ', after = s[m.index + m[0].length] || ' ';
    if (/[\w]/.test(before) || /[A-Za-z]/.test(after)) continue;
    const tok = m[0].trim();
    if (m[1].replace(/\D/g, '').length >= 2 || m[2]) return tok;
  }
  return null;
}
function pickKeyword(s) {
  const toks = s.match(/[A-Za-z\u0900-\u097f][\w\u0900-\u097f'’-]*/g) || [];
  // proper-noun runs not at sentence start
  const runs = [...s.matchAll(/(?:^|[^.!?]\s)((?:[A-Z][a-z]+(?:\s(?:of|the|de|van|von)\s)?\s?){1,4})/g)]
    .map(m => m[1].trim()).filter(r => r && s.indexOf(r) > 0 && !STOP.has(r.toLowerCase()));
  if (runs.length) return runs.sort((a, b) => b.length - a.length)[0];
  const long = toks.filter(w => w.length >= 7 && !STOP.has(w.toLowerCase())).sort((a, b) => b.length - a.length);
  return long[0] || null;
}
function clozeOf(sentence, token) {
  const i = sentence.indexOf(token);
  if (i < 0) return null;
  return { q: sentence.slice(0, i) + '_____' + sentence.slice(i + token.length), a: token, full: sentence };
}

function makeOffline(text) {
  const out = [], seen = new Set();
  const add = c => {
    if (!c || !c.q || !c.a) return;
    c.q = c.q.trim(); c.a = String(c.a).trim();
    const k = norm(c.q); if (!k || seen.has(k) || c.q.length > 400) return;
    seen.add(k); out.push(c);
  };
  const lines = text.replace(/\r/g, '').split('\n');
  let heading = '', list = null, outer = '';
  const flush = () => {
    if (list && list.isList) heading = outer;
    if (list && !list.bad && list.items.length >= 2 && list.items.length <= 12) {
      const h = list.head.replace(/[:\-–—]+$/, '').trim();
      add({ type: 'qa', q: `${h}: name all ${list.items.length}.`, a: list.items.join('\n'), ctx: '' });
    }
    list = null;
  };
  const nextNonEmpty = i => { for (let j = i + 1; j < lines.length; j++) if (lines[j].trim()) return lines[j]; return ''; };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw) { flush(); continue; }
    const bullet = BULLET.test(raw);
    let content = raw.replace(BULLET, '').replace(/^#{1,6}\s+/, '').replace(/\*\*|__/g, '').trim();
    if (!content) continue;

    // Q: … / A: … pairs (same line or next line)
    const qm = content.match(/^(?:q|ques|question)\s*\d*\s*[:.)-]\s*(.+?)(?:\s+(?:a|ans|answer)\s*[:.)-]\s*(.+))?$/i);
    if (qm) {
      if (qm[2]) { add({ type: 'qa', q: qm[1], a: qm[2], ctx: heading }); continue; }
      const nx = (lines[i + 1] || '').trim().match(/^(?:a|ans|answer)\s*[:.)-]\s*(.+)$/i);
      if (nx) { add({ type: 'qa', q: qm[1], a: nx[1], ctx: heading }); i++; continue; }
    }

    // Headings: markdown #, "Something:" with nothing after, or a short unpunctuated line
    const isMdHead = /^#{1,6}\s/.test(raw);
    const colonHead = !bullet && /[:：]$/.test(content) && words(content) <= 10;
    const tdTry = content.match(/^([^:=–—]{2,70}?)\s*(?::|\s[–—-]\s|\s?=\s?|\s→\s|\s->\s)\s*(.+)$/);
    const tdOk = tdTry && words(tdTry[1]) <= 7 && !NOT_TERMS.test(tdTry[1].trim()) && !/^\d+$/.test(tdTry[1].trim()) &&
      (words(tdTry[2]) >= 2 || /\d/.test(tdTry[2]));
    const shortHead = !bullet && !tdOk && words(content) <= 8 && !/[.?!;,]$/.test(content) && !/\d{3,}/.test(content) &&
      (BULLET.test(nextNonEmpty(i)) || i === 0 || !lines[i - 1].trim());
    if (isMdHead || colonHead || shortHead) {
      flush();
      const h = content.replace(/[:：]$/, '').trim();
      const isList = BULLET.test(nextNonEmpty(i));
      if (!isList) outer = h;
      heading = h;
      list = { head: h, items: [], bad: false, isList };
      continue;
    }

    if (bullet && list) {
      if (tdOk) list.items.push(tdTry[1].trim());
      else if (words(content) <= 8) list.items.push(content.replace(/[.;,]$/, ''));
      else list.bad = true;
    } else if (!bullet && list && list.items.length) flush();

    if (tdOk) {
      const term = tdTry[1].trim().replace(/^(the|a|an)\s+/i, m => m), def = tdTry[2].trim().replace(/[.;]$/, '');
      let q;
      if (/\?$/.test(term)) q = term;
      else if (/^[\d₹$]|^(in |on |around |about |c\. ?)?\d{3,4}\b/i.test(def) && words(def) <= 4) q = `${term}: when / how much?`;
      else q = `What ${isPluralish(term) ? 'are' : 'is'} ${lcFirst(term)}?`;
      add({ type: 'qa', q, a: cap(def), ctx: heading });
      continue;
    }

    // sentence-level patterns
    const sentences = content.split(/(?<=[.!?])\s+(?=[A-Z0-9“"(\u0900-\u097f])/);
    for (let s of sentences) {
      s = s.trim();
      if (words(s) < 4) continue;
      const bare = s.replace(/[.!]$/, '');
      let made = false;
      const named = bare.match(/^(.{6,160}?)\s+(?:is|are|was|were)\s+(?:called|known as|termed|named|referred to as)\s+(.{2,80})$/i);
      if (named && !PRON.test(named[1])) {
        add({ type: 'qa', q: `What is the term for: ${lcFirst(named[1])}?`, a: cap(named[2].replace(/^["“']|["”']$/g, '')), ctx: heading }); made = true;
      }
      const defn = !named && bare.match(/^(?:the\s+)?([A-Za-z][\w\s'’()-]{1,50}?)\s+(is defined as|refers to|means|is|are)\s+(.{8,})$/i);
      if (defn && !PRON.test(defn[1]) && words(defn[1]) <= 5 && !STOP.has(defn[1].toLowerCase())) {
        const strong = /^(is defined as|refers to|means)$/i.test(defn[2]) || /^(a|an|the)\s/i.test(defn[3]);
        const num = findNumber(bare);
        if (strong || (!num && words(defn[3]) >= 4)) {
          add({ type: 'qa', q: `What ${/^are$/i.test(defn[2]) ? 'are' : 'is'} ${lcFirst(defn[1].trim())}?`, a: cap(defn[3]), ctx: heading, guess: !strong }); made = true;
        }
      }
      const num = findNumber(s);
      if (num && words(s) <= 45) { const c = clozeOf(s, num); if (c) { add({ type: 'cloze', ...c, ctx: heading }); made = true; } }
      if (!made && words(s) >= 6 && words(s) <= 40) {
        const kw = pickKeyword(s);
        const c = kw && clozeOf(s, kw);
        if (c) add({ type: 'cloze', ...c, ctx: heading, guess: true });
      }
    }
  }
  flush();
  return out.slice(0, 250);
}

// ---------- AI ----------
async function callClaude(content, maxTokens) {
  const key = getKey();
  if (!key) throw new Error('Add your Anthropic API key in AI & settings first.');
  let res;
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model: db.settings.model, max_tokens: maxTokens, messages: [{ role: 'user', content }] })
    });
  } catch {
    throw new Error(navigator.onLine ? 'Couldn’t reach Anthropic. Check your connection and try again.' : 'You’re offline. The offline card maker still works; use AI when you’re back online.');
  }
  if (!res.ok) {
    let msg = ''; try { msg = (await res.json()).error?.message || ''; } catch {}
    if (res.status === 401) throw new Error('Anthropic rejected the key. Check it in AI & settings.');
    if (res.status === 429) throw new Error('Rate limit reached on your key. Wait a minute and try again.');
    if (res.status === 529 || res.status >= 500) throw new Error('Anthropic is busy right now. Try again in a moment.');
    if (res.status === 400 && /credit|billing/i.test(msg)) throw new Error('Your Anthropic account has no credit left. Add credit at console.anthropic.com.');
    if (res.status === 404 || /model/i.test(msg)) throw new Error(`That model isn’t available on your key. Pick another in AI & settings. ${msg}`.trim());
    throw new Error(`AI request failed (${res.status}). ${msg}`.trim());
  }
  const data = await res.json();
  return (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
}
function aiPrompt(src, n, level, lang, mcq) {
  const lv = { school: 'a school student (Class 6–12, board exams)', college: 'a college/university student', competitive: 'a student preparing for a competitive exam (e.g. JEE, NEET, UPSC, CA, banking)' }[level];
  const lg = lang === 'same' ? 'the same language as the source (Hindi stays Hindi, English stays English)' : lang;
  return `You make revision flashcards for ${lv}. From the ${src}, write up to ${n} flashcards covering the most exam-relevant facts, definitions, reasons ("why"), processes, formulas, dates and differences.
Rules:
- One idea per card. The question must make sense on its own (name the topic, never say "the passage" or "the text").
- Answers short and exact: at most 25 words, formulas in plain text (e.g. v = u + at, H₂O).
- Only use facts in the source. If a fact in the source is clearly wrong, skip it.
- ${mcq ? 'About one third of the cards should be multiple choice: give the correct answer in "a" and exactly 3 plausible, similar-length wrong options in "wrong".' : 'Do not make multiple-choice cards.'}
- Write questions and answers in ${lg}.
Return ONLY JSON, no prose:
{"deck_name":"short subject – chapter name","cards":[{"type":"qa","q":"...","a":"...","topic":"2-4 word sub-topic"}${mcq ? ',{"type":"mcq","q":"...","a":"correct option","wrong":["...","...","..."],"topic":"..."}' : ''}]}
If the source has no study content (or a photo is unreadable), return {"deck_name":"","cards":[],"error":"short reason"}.`;
}
function parseCards(raw) {
  const s = raw.replace(/```(?:json)?/g, '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('The AI reply wasn’t in the expected format. Try again.');
  let j; try { j = JSON.parse(s.slice(a, b + 1)); } catch { throw new Error('The AI reply was cut off or malformed. Try fewer cards.'); }
  const cards = (Array.isArray(j.cards) ? j.cards : []).map(c => {
    const q = String(c.q || '').trim(), ans = String(c.a || '').trim();
    if (!q || !ans) return null;
    const wrong = Array.isArray(c.wrong) ? c.wrong.map(String).map(x => x.trim()).filter(x => x && x !== ans).slice(0, 4) : [];
    if (c.type === 'mcq' && wrong.length >= 2) return { type: 'mcq', q, a: ans, options: [ans, ...wrong], ctx: String(c.topic || '').slice(0, 60), ai: true };
    return { type: 'qa', q, a: ans, ctx: String(c.topic || '').slice(0, 60), ai: true };
  }).filter(Boolean);
  return { deckName: String(j.deck_name || '').slice(0, 80), cards, error: String(j.error || '') };
}
async function explainCard(c) {
  const prompt = `A student is revising this flashcard.
Q: ${c.q}
A: ${c.a}${c.type === 'mcq' ? `\nOptions: ${(c.options || []).join(' / ')}` : ''}
Explain the answer simply in at most 70 words, in the same language as the card. Then add one line starting "Trick:" with a short memory trick or mnemonic. Plain text, no markdown.`;
  return callClaude([{ type: 'text', text: prompt }], 400);
}
function setMode() {
  const on = !!getKey();
  $('#modePill').textContent = on ? 'AI ready' : 'Offline mode';
  $('#modePill').classList.toggle('on', on);
}

// ---------- MAKE VIEW ----------
let src = 'notes', preview = [], photoData = null, suggestedName = '';
const SAMPLE_NOTES = `Life Processes – Nutrition

Autotrophic nutrition: organisms make their own food from simple inorganic substances.
Heterotrophic nutrition – organisms depend on other organisms for their food.
The process by which green plants make food using sunlight is called photosynthesis.
Chlorophyll is a green pigment present in chloroplasts.

Raw materials of photosynthesis:
- Carbon dioxide
- Water
- Sunlight
- Chlorophyll

Stomata are tiny pores on the surface of leaves that allow exchange of gases.
In an adult human the small intestine is about 7.5 m long.
Q: Which organ secretes bile?
A: Liver
Jan Ingenhousz showed in 1779 that plants need light to release oxygen.`;

function renderMake() {
  setMode();
  const sel = $('#mkDeck');
  const keep = sel.value;
  sel.innerHTML = db.decks.map(d => `<option value="${d.id}">${esc(d.name)} (${cardsOf(d.id).length})</option>`).join('') + '<option value="__new">+ New deck…</option>';
  sel.value = keep && (keep === '__new' || deckById(keep)) ? keep : (pendingDeck && deckById(pendingDeck) ? pendingDeck : (db.decks[0]?.id || '__new'));
  pendingDeck = null;
  $('#newDeckBox').hidden = sel.value !== '__new';
  setSrc(src);
  renderPreview();
}
let pendingDeck = null;
$('#mkDeck').addEventListener('change', () => { $('#newDeckBox').hidden = $('#mkDeck').value !== '__new'; if ($('#mkDeck').value === '__new') $('#ndName').focus(); });
function setSrc(s) {
  src = s;
  $$('.seg [data-src]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.src === s)));
  $$('[data-pane]').forEach(p => (p.hidden = p.dataset.pane !== s));
  $('#makeOffline').hidden = s !== 'notes';
  $('#makeAI').hidden = s === 'manual';
  $('#aiOpts').hidden = s === 'manual';
  $('#addManual').hidden = s !== 'manual';
  $('#previewCard').hidden = s === 'manual';
  $('#makeStatus').textContent = ''; $('#makeStatus').className = 'status';
  if (s === 'manual') manualStatus();
}
$$('.seg [data-src]').forEach(b => b.addEventListener('click', () => setSrc(b.dataset.src)));
$('#notes').addEventListener('input', () => { $('#notesCount').textContent = plural(words($('#notes').value), 'word'); });
$('#sampleNotes').addEventListener('click', () => { $('#notes').value = SAMPLE_NOTES; $('#notes').dispatchEvent(new Event('input')); $('#notes').focus(); });

function status(msg, cls) { const s = $('#makeStatus'); s.textContent = msg; s.className = 'status ' + (cls || ''); }

// Validates the deck choice; returns deck id (creating a new deck) or null.
function resolveDeck(fallbackName) {
  const v = $('#mkDeck').value;
  if (v !== '__new') return deckById(v) ? v : null;
  const name = $('#ndName').value.trim() || fallbackName || '';
  if (!name) { status('Give the new deck a name (e.g. “Class 10 Science – Ch 6”).', 'err'); $('#ndName').focus(); return null; }
  const ex = $('#ndExam').value;
  if (ex && !validDate(ex)) { status('That exam date isn’t a real date.', 'err'); return null; }
  const d = { id: uid(), name, exam: ex || '', created: Date.now() };
  db.decks.push(d); save();
  $('#ndName').value = ''; $('#ndExam').value = '';
  return d.id;
}
$('#ndExam').addEventListener('input', () => {
  const v = $('#ndExam').value;
  if (v && validDate(v) && diffDays(today(), v) < 0) status('That exam date is in the past. Pick the upcoming exam day, or leave it empty.', 'err');
  else if (v && validDate(v)) status(`Exam in ${plural(diffDays(today(), v), 'day')}. Reviews will be planned to finish before it.`, 'ok');
  else status('');
});

$('#makeOffline').addEventListener('click', () => {
  const t = $('#notes').value.trim();
  if (!t) { status('Paste some notes first, or tap “Use sample notes”.', 'err'); $('#notes').focus(); return; }
  const cards = makeOffline(t);
  if (!cards.length) { status('Couldn’t find facts to turn into cards. Try lines like “Term: meaning”, or switch to “Type my own”.', 'err'); return; }
  preview = cards.map(c => ({ ...c, keep: !c.guess }));
  const strong = preview.filter(c => c.keep).length;
  status(`Made ${plural(cards.length, 'card')}${cards.length - strong ? `: ${strong} ticked and ${plural(cards.length - strong, "guess", "guesses")} left unticked. Check the guesses before adding them.` : '.'}`, 'ok');
  renderPreview(); if (matchMedia('(max-width: 899px)').matches) $('#previewCard').scrollIntoView({ behavior: 'smooth' });
});

$('#makeAI').addEventListener('click', async () => {
  if (!getKey()) { status('AI needs your own Anthropic key. Add it in AI & settings, or use “Make cards (offline)”.', 'err'); return; }
  const n = +$('#aiCount').value, level = $('#aiLevel').value, lang = $('#aiLang').value, mcq = $('#aiMcq').checked;
  const content = [];
  if (src === 'photo') {
    if (!photoData) { status('Choose or take a photo first.', 'err'); return; }
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: photoData } });
    content.push({ type: 'text', text: aiPrompt('photo of a textbook page or handwritten notes above (read all the text carefully)', n, level, lang, mcq) });
  } else {
    const t = $('#notes').value.trim();
    if (words(t) < 8) { status('Paste a bit more: at least a few sentences of notes.', 'err'); return; }
    content.push({ type: 'text', text: aiPrompt('notes below', n, level, lang, mcq) + `\n\nNOTES:\n"""\n${t.slice(0, 40000)}\n"""` });
  }
  const btn = $('#makeAI'); btn.disabled = true; btn.textContent = 'Making cards…';
  status('Asking Claude… this usually takes 5–20 seconds.', 'busy');
  try {
    const out = parseCards(await callClaude(content, Math.min(8000, 400 + n * 160)));
    if (!out.cards.length) { status(out.error ? `No cards: ${out.error}` : 'Claude found nothing to make cards from.', 'err'); }
    else {
      suggestedName = out.deckName;
      if ($('#mkDeck').value === '__new' && !$('#ndName').value.trim() && suggestedName) $('#ndName').value = suggestedName;
      preview = out.cards.map(c => ({ ...c, keep: true }));
      status(`Claude made ${plural(out.cards.length, 'card')}. Check them, then add.`, 'ok');
      renderPreview(); if (matchMedia('(max-width: 899px)').matches) $('#previewCard').scrollIntoView({ behavior: 'smooth' });
    }
  } catch (e) { status(e.message, 'err'); }
  btn.disabled = false; btn.textContent = '✨ Make cards with AI';
});

// photo
$('#photo').addEventListener('change', async () => {
  const f = $('#photo').files[0]; if (!f) return;
  if (!f.type.startsWith('image/')) { status('That isn’t an image. Choose a JPG or PNG photo.', 'err'); return; }
  try {
    photoData = await downscale(f, 1600);
    $('#photoPrev').src = 'data:image/jpeg;base64,' + photoData; $('#photoPrev').hidden = false;
    $('#dropText').innerHTML = `<b>${esc(f.name)}</b> · tap to change`;
    status(getKey() ? 'Photo ready. Tap “Make cards with AI”.' : 'Photo ready, but reading it needs your Claude key (AI & settings).', getKey() ? 'ok' : 'err');
  } catch { status('Couldn’t open that photo. Try another one.', 'err'); }
});
function downscale(file, max) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url); resolve(cv.toDataURL('image/jpeg', 0.85).split(',')[1]);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
    img.src = url;
  });
}

// preview list
function renderPreview() {
  const has = preview.length > 0;
  $('#pvEmpty').hidden = has; $('#pvActions').hidden = !has;
  const k = preview.filter(c => c.keep).length;
  $('#pvCount').textContent = has ? `${k} of ${preview.length} selected` : '';
  $('#pvAdd').textContent = `Add ${plural(k, 'card')}`; $('#pvAdd').disabled = !k;
  $('#pvList').innerHTML = preview.map((c, i) => `<li class="pv-item ${c.keep ? '' : 'off'}">
    <input type="checkbox" data-k="${i}" ${c.keep ? 'checked' : ''} aria-label="Keep card ${i + 1}">
    <div class="pv-fields">
      <div class="pv-tag"><span>${c.type === 'mcq' ? 'Multiple choice' : c.type === 'cloze' ? 'Fill in the blank' : 'Question'}</span>${c.ctx ? `<span>· ${esc(c.ctx)}</span>` : ''}${c.guess ? '<span class="guess">· guess, check it</span>' : ''}</div>
      <textarea rows="2" data-f="q" data-i="${i}" aria-label="Question ${i + 1}">${esc(c.q)}</textarea>
      <textarea rows="${Math.min(5, Math.max(1, String(c.a).split('\n').length))}" data-f="a" data-i="${i}" aria-label="Answer ${i + 1}">${esc(c.a)}</textarea>
      ${c.type === 'mcq' ? `<ul class="pv-opts">${c.options.map(o => `<li class="${o === c.a ? 'ok' : ''}">${esc(o)}${o === c.a ? ' ✓' : ''}</li>`).join('')}</ul>` : ''}
    </div></li>`).join('');
}
$('#pvList').addEventListener('change', e => {
  const k = e.target.dataset.k; if (k == null) return;
  preview[k].keep = e.target.checked; e.target.closest('.pv-item').classList.toggle('off', !e.target.checked);
  const n = preview.filter(c => c.keep).length;
  $('#pvCount').textContent = `${n} of ${preview.length} selected`; $('#pvAdd').textContent = `Add ${plural(n, 'card')}`; $('#pvAdd').disabled = !n;
});
$('#pvList').addEventListener('input', e => {
  const i = e.target.dataset.i; if (i == null) return;
  const c = preview[i], f = e.target.dataset.f, v = e.target.value;
  if (f === 'a' && c.type === 'mcq') { c.options = c.options.map(o => (o === c.a ? v : o)); }
  if (f === 'a' && c.type === 'cloze' && c.full) { if (c.full.includes(c.a) && v) c.full = c.full.replace(c.a, v); }
  c[f] = v;
});
$('#pvAll').addEventListener('click', () => { preview.forEach(c => (c.keep = true)); renderPreview(); });
$('#pvClear').addEventListener('click', () => { preview = []; renderPreview(); status(''); });
$('#pvAdd').addEventListener('click', () => {
  const keep = preview.filter(c => c.keep && String(c.q).trim() && String(c.a).trim());
  if (!keep.length) { status('Nothing selected.', 'err'); return; }
  const id = resolveDeck(suggestedName); if (!id) return;
  const n = addCards(id, keep);
  preview = []; suggestedName = '';
  renderMake();
  $('#mkDeck').value = id; $('#newDeckBox').hidden = true;
  status(`Added ${plural(n, 'card')} to “${deckById(id).name}”.`, 'ok');
  toast(`Added ${plural(n, 'card')}.`, 'Revise now', () => startSession(id));
});
function addCards(deckId, list) {
  const existing = new Set(cardsOf(deckId).map(c => norm(c.q)));
  let n = 0, t = Date.now();
  list.forEach(c => {
    const k = norm(c.q); if (existing.has(k)) return; existing.add(k);
    const card = { id: uid(), deck: deckId, type: c.type || 'qa', q: String(c.q).trim(), a: String(c.a).trim(), ctx: c.ctx || '', created: t + n, ivl: 0, ease: 2.5, reps: 0, lapses: 0, due: '', introduced: '' };
    if (card.type === 'mcq') card.options = c.options;
    if (card.type === 'cloze') { if (!/_{3,}/.test(card.q)) card.type = 'qa'; else card.full = c.full || card.q.replace(/_{3,}/, card.a); }
    db.cards.push(card); n++;
  });
  save();
  return n;
}

// manual entry
function parseManual(text) {
  const ok = [], bad = [];
  text.split('\n').forEach((line, i) => {
    const l = line.trim(); if (!l) return;
    const parts = l.includes('\t') ? l.split('\t') : l.split('|');
    const q = (parts[0] || '').trim(), a = parts.slice(1).join(l.includes('\t') ? ' ' : '|').trim();
    if (q && a) ok.push({ type: 'qa', q, a, ctx: '' }); else bad.push(i + 1);
  });
  return { ok, bad };
}
function manualStatus() {
  const { ok, bad } = parseManual($('#manual').value);
  const s = $('#manualStatus');
  if (!ok.length && !bad.length) { s.textContent = 'Type a question, then “ | ”, then the answer.'; s.className = 'small muted'; }
  else { s.textContent = `${plural(ok.length, 'card')} ready` + (bad.length ? ` · line ${bad.slice(0, 5).join(', ')}${bad.length > 5 ? '…' : ''} ${bad.length === 1 ? 'has' : 'have'} no answer yet (add “ | answer”)` : ''); s.className = 'small ' + (bad.length ? 'warn' : 'ok'); }
  $('#addManual').textContent = ok.length ? `Add ${plural(ok.length, 'card')}` : 'Add these cards';
}
$('#manual').addEventListener('input', manualStatus);
$('#addManual').addEventListener('click', () => {
  const { ok, bad } = parseManual($('#manual').value);
  if (!ok.length) { status('Write at least one line like “Capital of Kerala? | Thiruvananthapuram”.', 'err'); $('#manual').focus(); return; }
  const id = resolveDeck(); if (!id) return;
  const n = addCards(id, ok);
  $('#manual').value = bad.length ? $('#manual').value.split('\n').filter((l, i) => bad.includes(i + 1)).join('\n') : '';
  renderMake(); $('#mkDeck').value = id; $('#newDeckBox').hidden = true; setSrc('manual');
  status(`Added ${plural(n, 'card')} to “${deckById(id).name}”.` + (ok.length - n ? ` ${ok.length - n} were already in the deck.` : '') + (bad.length ? ' Lines without answers were kept for you to finish.' : ''), 'ok');
  toast(`Added ${plural(n, 'card')}.`, 'Revise now', () => startSession(id));
});

// ---------- DECKS ----------
let openDeck = null;
function showDeckList() {
  openDeck = null;
  $('#decksList').hidden = false; $('#deckDetail').hidden = true;
  $('#decksEmpty').hidden = db.decks.length > 0;
  $('#decks').innerHTML = db.decks.map(d => {
    const c = deckCounts(d), ex = examInfo(d), q = deckDue(d);
    const pct = x => c.total ? (x / c.total * 100).toFixed(1) : 0;
    return `<button class="deck" data-open="${d.id}" style="border-top-color:hsl(${hue(d.name)} 55% 52%)">
      <h3>${esc(d.name)}</h3>
      <span class="small muted">${plural(c.total, 'card')}${ex ? ` · ${ex.left > 0 ? `exam in ${plural(ex.left, 'day')} (${fmtDate(ex.date)})` : ex.left === 0 ? 'exam today' : 'exam passed'}` : ' · no exam date'}</span>
      <div class="bar" aria-hidden="true"><i class="m" style="width:${pct(c.mature)}%"></i><i class="l" style="width:${pct(c.learning)}%"></i><i class="n" style="width:${pct(c.unseen)}%"></i></div>
      <div class="legend"><span style="--c:var(--ok)">${c.mature} strong</span><span style="--c:var(--warn)">${c.learning} learning</span><span style="--c:var(--line)">${c.unseen} new</span></div>
      <span class="small">${q.due.length + q.fresh.length ? `<b>${q.due.length + q.fresh.length} to revise today</b>` : 'Nothing due today'}</span>
    </button>`;
  }).join('');
}
$('#decks').addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (b) { openDeck = b.dataset.open; renderDeckDetail(); } });
$('#deckBack').addEventListener('click', showDeckList);
$('#newDeckBtn').addEventListener('click', () => { go('make'); $('#mkDeck').value = '__new'; $('#newDeckBox').hidden = false; $('#ndName').focus(); });
function planText(d) {
  const c = deckCounts(d), ex = examInfo(d);
  if (!ex) return 'Add an exam date and Recallpad will pace new cards so you’ve seen every card before the exam. It also won’t schedule any review after that day.';
  if (ex.left < 0) return `The exam date (${fmtDate(ex.date)}) has passed, so reviews now use normal spacing. Set your next exam date to plan again.`;
  if (ex.left === 0) return 'The exam is today. Revise anything due, then rest. All the best!';
  const per = c.unseen ? Math.max(db.settings.newPerDay, Math.ceil(c.unseen / Math.max(1, ex.left - 1))) : 0;
  return `Exam in ${plural(ex.left, 'day')} (${fmtDate(ex.date)}). ` + (c.unseen ? `${plural(c.unseen, 'card')} not learned yet → about ${per} new a day to see them all by ${fmtDate(addDays(ex.date, -1))}. ` : 'You’ve seen every card. ') + 'No review is scheduled after the exam.';
}
function renderDeckDetail() {
  const d = deckById(openDeck); if (!d) { showDeckList(); return; }
  $('#decksList').hidden = true; $('#deckDetail').hidden = false;
  $('#ddName').value = d.name; $('#ddExam').value = d.exam || '';
  $('#ddPlan').textContent = planText(d);
  const q = deckDue(d);
  $('#ddReview').disabled = !(q.due.length + q.fresh.length);
  $('#ddReview').textContent = q.due.length + q.fresh.length ? `Revise this deck (${q.due.length + q.fresh.length})` : 'Nothing due today';
  renderDeckCards();
}
function renderDeckCards() {
  const d = deckById(openDeck); if (!d) return;
  const term = norm($('#ddSearch').value);
  const all = cardsOf(d.id);
  const list = all.filter(c => !term || norm(c.q + ' ' + c.a).includes(term));
  $('#ddCountH').textContent = `Cards (${all.length})`;
  $('#ddNone').hidden = list.length > 0 || !all.length;
  $('#ddNone').textContent = all.length ? 'No cards match.' : '';
  $('#ddCards').innerHTML = !all.length ? '<li class="muted">This deck is empty. Tap “Add cards”.</li>' : list.map(c => `<li class="ci">
    <div><div class="ci-q">${esc(c.q)}</div><div class="ci-a">${esc(c.a)}</div>
    <div class="ci-meta">${c.type === 'mcq' ? 'Multiple choice · ' : c.type === 'cloze' ? 'Fill in the blank · ' : ''}${!c.introduced ? 'New' : c.due <= today() ? 'Due today' : `Next: ${fmtDate(c.due)}`}${c.lapses ? ` · forgotten ${plural(c.lapses, 'time')}` : ''}</div></div>
    <button class="btn small ghost" data-edit="${c.id}" aria-label="Edit card">Edit</button></li>`).join('');
}
$('#ddSearch').addEventListener('input', renderDeckCards);
$('#ddCards').addEventListener('click', e => { const b = e.target.closest('[data-edit]'); if (b) openEdit(b.dataset.edit); });
$('#ddName').addEventListener('change', () => { const d = deckById(openDeck); const v = $('#ddName').value.trim(); if (d && v) { d.name = v; save(); toast('Deck renamed.'); } else $('#ddName').value = d.name; });
$('#ddExam').addEventListener('change', () => {
  const d = deckById(openDeck); const v = $('#ddExam').value;
  if (v && !validDate(v)) { toast('That isn’t a real date.'); return; }
  d.exam = v || '';
  // Pull back any review that now falls after the new exam date
  if (validDate(d.exam) && diffDays(today(), d.exam) >= 1) {
    const last = addDays(d.exam, -1) < today() ? today() : addDays(d.exam, -1);
    cardsOf(d.id).forEach(c => { if (c.introduced && c.due > last) c.due = last; });
  }
  save(); $('#ddPlan').textContent = planText(d);
  if (v && diffDays(today(), v) < 0) toast('That date is in the past. Reviews will use normal spacing.');
  else toast(v ? 'Exam date saved. Reviews re-planned.' : 'Exam date removed.');
});
$('#ddReview').addEventListener('click', () => startSession(openDeck));
$('#ddAdd').addEventListener('click', () => { pendingDeck = openDeck; $('#mkDeck').value = openDeck; go('make'); });
$('#ddCsv').addEventListener('click', () => {
  const d = deckById(openDeck);
  const rows = [['question', 'answer', 'type', 'wrong_options', 'next_review', 'interval_days']].concat(cardsOf(d.id).map(c =>
    [c.q, c.type === 'cloze' && c.full ? c.a : c.a, c.type, c.type === 'mcq' ? (c.options || []).filter(o => o !== c.a).join(' | ') : '', c.introduced ? c.due : '', c.ivl || 0]));
  download(`${slug(d.name)}.csv`, '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n'), 'text/csv');
});
$('#ddDelete').addEventListener('click', () => {
  const d = deckById(openDeck); const n = cardsOf(d.id).length;
  if (!confirm(`Delete “${d.name}” and its ${plural(n, 'card')}? This can’t be undone (download a backup first if unsure).`)) return;
  db.cards = db.cards.filter(c => c.deck !== d.id); db.decks = db.decks.filter(x => x.id !== d.id); delete db.extra[d.id]; save();
  toast('Deck deleted.'); showDeckList();
});

// ---------- SETTINGS / DATA ----------
function renderSettings() {
  $('#apiKey').value = getKey() ? '••••••••' + getKey().slice(-4) : '';
  $('#model').value = db.settings.model;
  $('#newPerDay').value = db.settings.newPerDay;
  $('#theme').value = db.settings.theme;
  $('#keyStatus').textContent = getKey() ? 'A key is saved in this browser.' : 'No key saved. Recallpad runs in offline mode.';
  $('#keyStatus').className = 'status ' + (getKey() ? 'ok' : '');
}
function keyInput() { const v = $('#apiKey').value.trim(); return v.startsWith('••') ? getKey() : v; }
$('#saveKey').addEventListener('click', () => {
  const v = keyInput();
  if (!v) { $('#keyStatus').textContent = 'Paste your key first.'; $('#keyStatus').className = 'status err'; return; }
  if (!/^sk-ant-/.test(v)) { $('#keyStatus').textContent = 'That doesn’t look like an Anthropic key (they start with “sk-ant-”).'; $('#keyStatus').className = 'status err'; return; }
  localStorage.setItem(KEYKEY, v); renderSettings(); setMode(); toast('Key saved on this device.');
});
$('#testKey').addEventListener('click', async () => {
  const v = keyInput(); if (!v) { $('#keyStatus').textContent = 'Paste your key first.'; $('#keyStatus').className = 'status err'; return; }
  const old = getKey(); localStorage.setItem(KEYKEY, v);
  $('#keyStatus').textContent = 'Testing…'; $('#keyStatus').className = 'status busy';
  try { await callClaude([{ type: 'text', text: 'Reply with the word OK.' }], 5); $('#keyStatus').textContent = '✓ The key works. AI features are on.'; $('#keyStatus').className = 'status ok'; setMode(); }
  catch (e) { if (old) localStorage.setItem(KEYKEY, old); else localStorage.removeItem(KEYKEY); $('#keyStatus').textContent = e.message; $('#keyStatus').className = 'status err'; }
});
$('#delKey').addEventListener('click', () => { localStorage.removeItem(KEYKEY); renderSettings(); setMode(); toast('Key removed from this browser.'); });
$('#model').addEventListener('change', () => { db.settings.model = $('#model').value; save(); });
$('#newPerDay').addEventListener('input', () => {
  const v = $('#newPerDay').value.trim(), n = Number(v), s = $('#npdStatus');
  if (!/^\d+$/.test(v) || n < 1 || n > 200) { s.textContent = 'Enter a whole number from 1 to 200.'; s.className = 'small status err'; return; }
  db.settings.newPerDay = n; save();
  s.textContent = `Up to ${n} new cards a day in each deck, plus ~${n * 2}–${n * 4} reviews once you’re going (≈${Math.round(n * 3 * 20 / 60)} min).`; s.className = 'small status ok';
});
$('#theme').addEventListener('change', () => { db.settings.theme = $('#theme').value; save(); applyTheme(); });

const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'deck';
const csvCell = v => { const s = String(v ?? ''); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function dataStatus(m, cls) { $('#dataStatus').textContent = m; $('#dataStatus').className = 'status ' + (cls || ''); }
$('#exportJson').addEventListener('click', () => {
  download(`recallpad-backup-${today()}.json`, JSON.stringify({ app: 'recallpad', version: 1, exported: new Date().toISOString(), decks: db.decks, cards: db.cards, log: db.log, settings: db.settings }, null, 1), 'application/json');
  dataStatus(`Backup downloaded: ${plural(db.decks.length, 'deck')}, ${plural(db.cards.length, 'card')}. Your API key is not included.`, 'ok');
});
$('#importJson').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (!Array.isArray(j.decks) || !Array.isArray(j.cards)) throw new Error();
    const mode = db.cards.length ? (confirm(`Restore ${plural(j.decks.length, 'deck')} and ${plural(j.cards.length, 'card')}?\n\nOK = merge with what’s here (keeps both)\nCancel = don’t restore`) ? 'merge' : null) : 'merge';
    if (!mode) return;
    const deckIds = new Set(db.decks.map(d => d.id)), cardIds = new Set(db.cards.map(c => c.id));
    j.decks.forEach(d => { if (d && d.id && d.name && !deckIds.has(d.id)) db.decks.push({ id: String(d.id), name: String(d.name), exam: validDate(d.exam) ? d.exam : '', created: d.created || Date.now() }); });
    let n = 0;
    j.cards.forEach(c => { if (c && c.id && c.q && c.a && deckById(c.deck) && !cardIds.has(c.id)) { db.cards.push(c); n++; } });
    Object.entries(j.log || {}).forEach(([k, v]) => { if (validDate(k)) db.log[k] = Math.max(db.log[k] || 0, +v || 0); });
    save(); dataStatus(`Restored ${plural(n, 'card')}.`, 'ok');
  } catch { dataStatus('That file isn’t a Recallpad backup.', 'err'); }
});

// CSV import
function parseCSV(text) {
  text = text.replace(/^\ufeff/, '');
  const first = text.split(/\r?\n/)[0] || '';
  const delim = first.includes('\t') ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"' && cell === '') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const clean = rows.map(r => r.map(c => c.trim())).filter(r => r[0] && r[1]);
  if (clean.length && /^(question|front|term|q|prompt)$/i.test(clean[0][0]) && /^(answer|back|definition|a|meaning)$/i.test(clean[0][1])) clean.shift();
  return clean.map(r => {
    const wrong = (r[3] || '').split('|').map(s => s.trim()).filter(Boolean);
    if (r[2] === 'mcq' && wrong.length >= 2) return { type: 'mcq', q: r[0], a: r[1], options: [r[1], ...wrong], ctx: '' };
    return { type: 'qa', q: r[0], a: r[1], ctx: '' };
  });
}
let csvPending = null;
$('#importCsv').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const cards = parseCSV(await f.text());
  if (!cards.length) { dataStatus('No cards found. The file needs a question in the first column and an answer in the second.', 'err'); return; }
  csvPending = cards;
  $('#csvInfo').textContent = `Found ${plural(cards.length, 'card')} in “${f.name}”. First one: “${cards[0].q}” → “${cards[0].a}”.`;
  $('#csvDeck').innerHTML = db.decks.map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join('') + '<option value="__new">+ New deck…</option>';
  $('#csvDeck').value = '__new'; $('#csvNew').value = f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 80); $('#csvNewWrap').hidden = false;
  $('#csvDlg').showModal();
});
$('#csvDeck').addEventListener('change', () => ($('#csvNewWrap').hidden = $('#csvDeck').value !== '__new'));
$('#csvCancel').addEventListener('click', () => $('#csvDlg').close());
$('#csvForm').addEventListener('submit', e => {
  e.preventDefault();
  let id = $('#csvDeck').value;
  if (id === '__new') {
    const name = $('#csvNew').value.trim(); if (!name) { $('#csvNew').focus(); return; }
    const d = { id: uid(), name, exam: '', created: Date.now() }; db.decks.push(d); id = d.id;
  }
  const n = addCards(id, csvPending); csvPending = null;
  $('#csvDlg').close();
  dataStatus(`Imported ${plural(n, 'card')} into “${deckById(id).name}”.`, 'ok');
});
$('#wipe').addEventListener('click', () => {
  if (!confirm('Delete ALL decks, cards and history on this device? Your API key is kept. This can’t be undone.')) return;
  const s = db.settings; db = defaults(); db.settings = s; save(); dataStatus('Everything deleted.', 'ok'); preview = [];
});

// ---------- SAMPLE DECK ----------
function loadSample() {
  const id = uid();
  db.decks.push({ id, name: 'Sample · Class 10 Science – Life Processes', exam: addDays(today(), 45), created: Date.now() });
  const C = (q, a, extra) => ({ type: 'qa', q, a, ctx: '', ...extra });
  addCards(id, [
    C('What is photosynthesis?', 'The process by which green plants make food (glucose) from carbon dioxide and water, using sunlight and chlorophyll.', { ctx: 'Nutrition' }),
    { type: 'cloze', q: 'Food made in the leaves is transported to other parts of the plant by the _____.', a: 'phloem', full: 'Food made in the leaves is transported to other parts of the plant by the phloem.', ctx: 'Transportation' },
    { type: 'mcq', q: 'In which cell organelle does aerobic respiration release most of its energy?', a: 'Mitochondria', options: ['Mitochondria', 'Nucleus', 'Ribosome', 'Chloroplast'], ctx: 'Respiration' },
    C('What are stomata?', 'Tiny pores on leaves for exchange of gases (CO₂ in, O₂ out) and loss of water vapour (transpiration).', { ctx: 'Nutrition' }),
    C('Holozoic nutrition: name the 5 steps in order.', 'Ingestion → digestion → absorption → assimilation → egestion', { ctx: 'Nutrition' }),
    { type: 'mcq', q: 'Which blood vessels carry blood away from the heart to the organs?', a: 'Arteries', options: ['Arteries', 'Veins', 'Capillaries', 'Lymph vessels'], ctx: 'Circulation' },
    C('What is the basic filtration (functional) unit of the kidney?', 'The nephron.', { ctx: 'Excretion' }),
    { type: 'cloze', q: 'The human heart has _____ chambers: two atria and two ventricles.', a: 'four', full: 'The human heart has four chambers: two atria and two ventricles.', ctx: 'Circulation' },
    C('Why are the right and left sides of the human heart separated?', 'To stop oxygenated and deoxygenated blood from mixing, so the body gets a highly efficient supply of oxygen.', { ctx: 'Circulation' }),
    C('Which food does the enzyme pepsin digest, and where?', 'Proteins, in the stomach (it works in acidic conditions made by HCl).', { ctx: 'Nutrition' }),
    { type: 'mcq', q: 'Bile juice is made by the…', a: 'Liver', options: ['Liver', 'Gall bladder', 'Pancreas', 'Stomach'], ctx: 'Nutrition' },
    C('Anaerobic respiration in yeast: write the word equation.', 'Glucose → ethanol + carbon dioxide + energy', { ctx: 'Respiration' })
  ]);
  toast('Sample deck added: 12 cards with an exam in 45 days.');
  renderToday();
}
$('#loadSample').addEventListener('click', loadSample);

// ---------- boot ----------
setMode();
renderToday();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
window.addEventListener('storage', e => { if (e.key === KEY) location.reload(); });
