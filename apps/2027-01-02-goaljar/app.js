/* Goaljar: savings jars with a target and a date. All data stays in localStorage. */
(() => {
  'use strict';
  const KEY = 'goaljar:v1';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MON = MONTHS.map(m => m.slice(0, 3));
  const EMOJIS = ['🐷', '🛡️', '✈️', '🏖️', '📱', '💻', '🚗', '🏍️', '🏠', '🎓', '💍', '🪔', '🎁', '🩺', '👶', '🐶', '🎸', '💰'];
  const TEMPLATES = [
    { name: 'Emergency fund', emoji: '🛡️', months: 12, helper: true },
    { name: 'Trip', emoji: '✈️', months: 6 },
    { name: 'New phone', emoji: '📱', months: 6 },
    { name: 'Car / bike insurance', emoji: '🚗', months: 10, repeat: true },
    { name: 'Health insurance premium', emoji: '🩺', months: 10, repeat: true },
    { name: 'School fees (April)', emoji: '🎓', months: 0, april: true, repeat: true },
    { name: 'Diwali & gifts', emoji: '🪔', months: 0, diwali: true, repeat: true },
    { name: 'Laptop', emoji: '💻', months: 8 },
    { name: 'Wedding gifts / shagun', emoji: '💍', months: 9 },
  ];

  // ---------- state ----------
  let state = load();
  let editingId = null;
  let moneyCtx = null; // {jarId, type}
  let formEmoji = EMOJIS[0];
  let activeTab = 'jars';

  function blank() { return { v: 1, currency: 'INR', budget: null, jars: [], tx: [] }; }
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return blank();
      const d = JSON.parse(raw);
      return sanitize(d) || blank();
    } catch { return blank(); }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { toast('Could not save: storage is full or blocked.'); } }
  function sanitize(d) {
    if (!d || typeof d !== 'object' || !Array.isArray(d.jars) || !Array.isArray(d.tx)) return null;
    const num = x => (typeof x === 'number' && isFinite(x) ? x : 0);
    const out = blank();
    out.currency = typeof d.currency === 'string' && d.currency.length <= 4 ? d.currency : 'INR';
    out.budget = typeof d.budget === 'number' && d.budget > 0 ? d.budget : null;
    out.jars = d.jars.filter(j => j && j.id && j.name).map(j => ({
      id: String(j.id), name: String(j.name).slice(0, 60), emoji: String(j.emoji || '🐷').slice(0, 4),
      target: Math.max(0, num(j.target)), opening: Math.max(0, num(j.opening)),
      due: Math.round(num(j.due)), keptIn: String(j.keptIn || '').slice(0, 60), repeat: !!j.repeat,
      createdAt: String(j.createdAt || todayISO()), initialMonthly: Math.max(0, num(j.initialMonthly)),
      archived: !!j.archived, doneAt: j.doneAt ? String(j.doneAt) : null,
    }));
    const ids = new Set(out.jars.map(j => j.id));
    out.tx = d.tx.filter(t => t && ids.has(String(t.jarId)) && /^\d{4}-\d{2}-\d{2}$/.test(t.date)).map(t => ({
      id: String(t.id || uid()), jarId: String(t.jarId), date: t.date, amount: Math.abs(num(t.amount)),
      type: t.type === 'out' ? 'out' : 'in', note: String(t.note || '').slice(0, 80),
    })).filter(t => t.amount > 0);
    return out;
  }
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

  // ---------- dates ----------
  function today() { return new Date(); }
  function todayISO() { const d = today(); return iso(d); }
  function iso(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  const curMI = () => { const d = today(); return d.getFullYear() * 12 + d.getMonth(); };
  const miOf = isoStr => { const [y, m] = isoStr.split('-').map(Number); return y * 12 + (m - 1); };
  const miLabel = (mi, long = false) => `${(long ? MONTHS : MON)[((mi % 12) + 12) % 12]} ${Math.floor(mi / 12)}`;
  const fmtDate = s => { const [y, m, d] = s.split('-').map(Number); return `${d} ${MON[m - 1]} ${y}`; };

  // ---------- money ----------
  function nf() {
    const loc = state.currency === 'INR' ? 'en-IN' : 'en-US';
    return new Intl.NumberFormat(loc, { style: 'currency', currency: state.currency, minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }
  let _nf = null, _nfCur = null;
  function fmt(n) {
    if (_nfCur !== state.currency) { _nf = nf(); _nfCur = state.currency; }
    return _nf.format(Math.round(n * 100) / 100);
  }
  function curSymbol() {
    const p = nf().formatToParts(0).find(x => x.type === 'currency');
    return p ? p.value : state.currency;
  }
  const UNITS = { k: 1e3, thousand: 1e3, l: 1e5, lac: 1e5, lacs: 1e5, lakh: 1e5, lakhs: 1e5, lk: 1e5, cr: 1e7, crore: 1e7, crores: 1e7 };
  /** "1,50,000" | "150000" | "1.5 lakh" | "50k" | "₹2 cr" → number, '' → null, junk → NaN */
  function parseAmount(str) {
    let s = String(str || '').toLowerCase().trim();
    if (!s) return null;
    s = s.replace(/[₹$€£]|\b(rs\.?|inr|usd|eur|gbp|aed|sgd|cad|aud)\b|\/-/g, '').replace(/,/g, '').replace(/\s+/g, ' ').trim();
    const m = s.match(/^(\d*\.?\d+)\s*([a-z]+)?\.?$/);
    if (!m) return NaN;
    let n = parseFloat(m[1]);
    if (m[2]) { const u = UNITS[m[2]]; if (!u) return NaN; n *= u; }
    return Math.round(n * 100) / 100;
  }
  function echo(el, val, { required = false, allowZero = true } = {}) {
    el.classList.remove('bad', 'ok');
    if (val === null) { el.textContent = required ? 'Type an amount like 60000, 60k or 1.5 lakh.' : ''; return; }
    if (isNaN(val)) { el.textContent = 'That doesn’t look like an amount. Try 60000, 60k or 1.5 lakh.'; el.classList.add('bad'); return; }
    if (!allowZero && val <= 0) { el.textContent = 'Must be more than 0.'; el.classList.add('bad'); return; }
    el.textContent = `= ${fmt(val)}`; el.classList.add('ok');
  }

  // ---------- maths ----------
  function txOf(jarId) { return state.tx.filter(t => t.jarId === jarId); }
  function calc(j) {
    const cm = curMI();
    let saved = j.opening, net = 0;
    for (const t of state.tx) {
      if (t.jarId !== j.id) continue;
      const s = t.type === 'in' ? t.amount : -t.amount;
      saved += s;
      if (miOf(t.date) === cm) net += s;
    }
    saved = round2(saved); net = round2(net);
    const savedBefore = saved - net;
    const remBefore = Math.max(0, round2(j.target - savedBefore));
    const inst = Math.max(1, j.due - cm); // instalments this month .. month before the due month
    const plan = remBefore > 0 ? Math.min(remBefore, Math.ceil(remBefore / inst)) : 0;
    const putIn = Math.min(net, plan);
    const toGo = Math.max(0, round2(plan - net));
    const extra = Math.max(0, round2(net - plan));
    const remaining = Math.max(0, round2(j.target - saved));
    const pct = j.target > 0 ? Math.min(100, Math.max(0, (saved / j.target) * 100)) : 0;
    const full = j.target > 0 && saved >= j.target;
    let status, tone, drift = '', driftTone = '';
    if (full) { status = 'Full'; tone = 'full'; }
    else if (j.due < cm) { status = 'Date passed'; tone = 'bad'; }
    else if (j.due === cm) { status = 'Needed this month'; tone = 'warn'; }
    else if (j.initialMonthly > 0 && plan > j.initialMonthly * 1.03) {
      status = 'Behind'; tone = 'warn'; driftTone = 'warn';
      drift = `Was ${fmt(j.initialMonthly)}/month, now ${fmt(plan)}/month to be ready on time.`;
    } else if (j.initialMonthly > 0 && plan < j.initialMonthly * 0.97) {
      status = 'Ahead'; tone = 'good'; driftTone = 'good';
      drift = `Now ${fmt(plan)}/month (was ${fmt(j.initialMonthly)}). Nice.`;
    } else { status = 'On track'; tone = 'good'; }
    return { saved, net, plan, putIn, toGo, extra, remaining, remBefore, inst, pct, full, status, tone, drift, driftTone };
  }
  const round2 = n => Math.round(n * 100) / 100;
  /** plan for a hypothetical jar (form preview / initialMonthly) */
  function planFor(target, savedBefore, due) {
    const rem = Math.max(0, target - savedBefore);
    const inst = Math.max(1, due - curMI());
    return { inst, plan: rem > 0 ? Math.min(rem, Math.ceil(rem / inst)) : 0, rem };
  }
  function activeJars() { return state.jars.filter(j => !j.archived); }
  /** Fill jars from the top of the list with the monthly budget. */
  function allocate() {
    const b = state.budget;
    let left = b || 0;
    const rows = [];
    for (const j of activeJars()) {
      const c = calc(j);
      if (c.plan <= 0) continue;
      let alloc = null, ready = null;
      if (b) {
        alloc = Math.min(c.plan, left); left = round2(left - alloc);
        if (alloc < c.plan && alloc > 0) ready = curMI() + Math.ceil(c.remBefore / alloc);
      }
      rows.push({ j, c, alloc, ready });
    }
    const planned = round2(rows.reduce((s, r) => s + r.c.plan, 0));
    const allocated = round2(rows.reduce((s, r) => s + (r.alloc || 0), 0));
    return { rows, planned, allocated, budget: b, spare: b ? round2(b - allocated) : 0, short: b ? Math.max(0, round2(planned - b)) : 0 };
  }

  // ---------- render ----------
  function render() {
    $$('[data-cur]').forEach(e => (e.textContent = curSymbol()));
    const hasJars = state.jars.length > 0;
    $('#empty').hidden = hasJars;
    $('#monthCard').hidden = !hasJars;
    $('#tabs').hidden = !hasJars;
    ['jars', 'payday', 'history'].forEach(t => ($(`#panel-${t}`).hidden = !hasJars || activeTab !== t));
    $$('#tabs [role=tab]').forEach(b => { const on = b.id === `tab-${activeTab}`; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
    if (!hasJars) { renderTemplates(); return; }
    renderMonth();
    renderJars();
    if (activeTab === 'payday') renderPayday();
    if (activeTab === 'history') renderHistory();
  }

  function renderTemplates() {
    const box = $('#templates');
    if (box.childElementCount) return;
    TEMPLATES.forEach((t, i) => {
      const b = document.createElement('button');
      b.className = 'chip'; b.type = 'button'; b.textContent = `${t.emoji} ${t.name}`; b.dataset.tpl = i;
      box.appendChild(b);
    });
  }

  function renderMonth() {
    const cm = curMI();
    $('#monthTitle').textContent = `This month · ${miLabel(cm, true)}`;
    const a = allocate();
    let putIn = 0, toGo = 0, extra = 0;
    for (const j of activeJars()) { const c = calc(j); putIn += c.putIn; toGo += c.toGo; extra += c.extra; }
    putIn = round2(putIn); toGo = round2(toGo); extra = round2(extra);
    $('#stats').innerHTML = `
      <div class="stat"><div class="k">Planned</div><div class="v">${fmt(a.planned)}</div></div>
      <div class="stat in"><div class="k">Put in</div><div class="v">${fmt(putIn)}</div></div>
      <div class="stat go"><div class="k">To go</div><div class="v">${fmt(toGo)}</div></div>
      <p class="stats-note">${a.planned > 0 ? `${fmt(a.planned)} planned = ${fmt(putIn)} put in + ${fmt(toGo)} to go` : 'Nothing planned this month: every jar is full or done.'}${extra > 0 ? ` · plus ${fmt(extra)} extra beyond the plan` : ''}.</p>`;
    const bi = $('#budgetInput');
    if (document.activeElement !== bi) bi.value = state.budget ? String(state.budget) : '';
    echo($('#budgetEcho'), parseAmount(bi.value));
    if (!bi.value.trim()) $('#budgetEcho').textContent = 'Add it to check whether you can fill every jar at once.';
    const v = $('#budgetVerdict');
    if (!state.budget || a.planned === 0) { v.hidden = true; return; }
    v.hidden = false;
    if (a.short > 0) {
      v.className = 'verdict short';
      v.innerHTML = `<b>${fmt(a.short)} short</b> this month. Your jars need <b>${fmt(a.planned)}</b> but you can set aside <b>${fmt(a.budget)}</b>. Jars lower on your list get less, so they'll be ready later. See the new dates on each jar, or push a date back / lower a target.`;
    } else {
      v.className = 'verdict ok';
      v.innerHTML = `Your <b>${fmt(a.budget)}</b> covers all <b>${fmt(a.planned)}</b> planned this month${a.spare > 0 ? `, with <b>${fmt(a.spare)}</b> spare` : ' exactly'}. Every jar can be ready on time.`;
    }
  }

  function jarSVG(j, pct, idx) {
    const colors = ['var(--brand)', 'var(--accent)', 'var(--clay)', '#6b7fd7', '#3f9c6d', '#b3569b'];
    const col = colors[idx % colors.length];
    const top = 24, bottom = 104, h = bottom - top;
    const y = bottom - (h * pct) / 100;
    const cid = `c-${j.id}`;
    return `<svg class="jar-art" viewBox="0 0 80 110" aria-hidden="true">
      <defs><clipPath id="${cid}"><path d="M22 14h36v6c0 3 12 8 12 24v50c0 7-5 11-12 11H22c-7 0-12-4-12-11V44c0-16 12-21 12-24z"/></clipPath></defs>
      <path class="glass" d="M22 14h36v6c0 3 12 8 12 24v50c0 7-5 11-12 11H22c-7 0-12-4-12-11V44c0-16 12-21 12-24z"/>
      <rect clip-path="url(#${cid})" x="0" y="${y.toFixed(1)}" width="80" height="${(110 - y).toFixed(1)}" fill="${col}" opacity=".85"/>
      <rect class="lid" x="18" y="6" width="44" height="9" rx="3"/>
      <text class="emo" x="40" y="66" text-anchor="middle">${esc(j.emoji)}</text>
    </svg>`;
  }

  function renderJars() {
    const a = allocate();
    const allocBy = new Map(a.rows.map(r => [r.j.id, r]));
    const act = activeJars();
    const list = $('#jarList');
    list.innerHTML = act.length ? '' : `<div class="card"><p class="muted">All your jars are done. 🎉 Start a new one with <b>+ New jar</b>.</p></div>`;
    act.forEach((j, i) => {
      const c = calc(j);
      const r = allocBy.get(j.id);
      const el = document.createElement('article');
      el.className = 'card jar';
      el.dataset.id = j.id;
      const cm = curMI();
      let when;
      if (c.full) when = `Needed by ${miLabel(j.due)} · full already`;
      else if (j.due < cm) when = `Was needed by ${miLabel(j.due)} · ${fmt(c.remaining)} still short`;
      else if (j.due === cm) when = `Needed this month (${miLabel(j.due)}) · ${fmt(c.remaining)} to go`;
      else when = `Needed by ${miLabel(j.due)} · ${c.inst} monthly instalment${c.inst === 1 ? '' : 's'} left${c.plan ? ` of ${fmt(c.plan)}` : ''}`;
      let month = '';
      if (c.plan > 0) {
        month = c.toGo > 0
          ? `This month: <b>${fmt(c.toGo)}</b> to go <span class="muted">(${fmt(c.plan)} planned, ${fmt(Math.max(0, c.putIn))} in)</span>`
          : `<span class="done-ok">✓ This month's ${fmt(c.plan)} is in.</span>${c.extra > 0 ? ` <span class="muted">+${fmt(c.extra)} extra</span>` : ''}`;
      } else if (c.full) month = `<span class="done-ok">🎉 ${fmt(j.target)} saved. Time to spend it (or mark it done).</span>`;
      let realistic = '';
      if (r && r.alloc !== null && r.alloc < c.plan) {
        realistic = r.alloc > 0
          ? `Your budget covers ${fmt(r.alloc)} of ${fmt(c.plan)} this month. At that pace it's ready by <b>${miLabel(r.ready)}</b> instead of ${miLabel(j.due)}.`
          : `Your budget runs out before this jar, so nothing is left for it this month.`;
      }
      el.innerHTML = `
        ${jarSVG(j, c.pct, i)}
        <div>
          <div class="jar-top">
            <div><h3>${esc(j.name)}${j.repeat ? ' <span class="muted small" title="Comes back every year">↻ yearly</span>' : ''}</h3>${j.keptIn ? `<div class="kept">Kept in ${esc(j.keptIn)}</div>` : ''}</div>
            <span class="status ${c.tone}">${c.status}</span>
          </div>
          <div class="amounts"><b>${fmt(c.saved)}</b> <span class="muted">of ${fmt(j.target)} · ${Math.floor(c.pct)}%</span></div>
          <div class="bar" role="progressbar" aria-label="${esc(j.name)} progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.floor(c.pct)}"><i style="width:${c.pct.toFixed(1)}%"></i></div>
          <p class="meta">${when}</p>
          ${c.drift ? `<p class="drift ${c.driftTone}">${c.drift}</p>` : ''}
          ${month ? `<p class="this-month">${month}</p>` : ''}
          ${realistic ? `<p class="realistic">${realistic}</p>` : ''}
          <div class="jar-actions">
            ${c.full ? `<button class="btn primary small-btn" data-act="done">✓ Mark done${j.repeat ? ' & start next year' : ''}</button>` : `<button class="btn primary small-btn" data-act="in">+ Add money</button>`}
            <button class="btn ghost small-btn" data-act="out" ${c.saved <= 0 ? 'disabled' : ''}>Take out</button>
            <button class="btn ghost small-btn" data-act="edit">Edit</button>
            <span class="spacer"></span>
            <span class="order">
              <button class="icon-btn" data-act="up" aria-label="Move ${esc(j.name)} up (higher priority)" ${i === 0 ? 'disabled' : ''}>▲</button>
              <button class="icon-btn" data-act="down" aria-label="Move ${esc(j.name)} down (lower priority)" ${i === act.length - 1 ? 'disabled' : ''}>▼</button>
            </span>
          </div>
        </div>`;
      list.appendChild(el);
    });
    const done = state.jars.filter(j => j.archived);
    $('#doneWrap').hidden = !done.length;
    $('#doneCount').textContent = `(${done.length})`;
    const dl = $('#doneList'); dl.innerHTML = '';
    done.forEach((j, i) => {
      const c = calc(j);
      const el = document.createElement('article');
      el.className = 'card jar is-done'; el.dataset.id = j.id;
      el.innerHTML = `${jarSVG(j, c.pct, i + 2)}<div>
        <div class="jar-top"><h3>${esc(j.name)}</h3><span class="status full">Done</span></div>
        <div class="amounts"><b>${fmt(c.saved)}</b> <span class="muted">of ${fmt(j.target)}</span></div>
        <p class="meta">Needed by ${miLabel(j.due)}${j.doneAt ? ` · marked done ${fmtDate(j.doneAt)}` : ''}</p>
        <div class="jar-actions"><button class="btn ghost small-btn" data-act="reopen">Reopen</button><button class="btn ghost small-btn" data-act="delete">Delete</button></div></div>`;
      dl.appendChild(el);
    });
  }

  function renderPayday() {
    $('#paydayMonth').textContent = miLabel(curMI(), true);
    const ul = $('#checklist'); ul.innerHTML = '';
    const a = allocate();
    const rows = activeJars().map(j => ({ j, c: calc(j) })).filter(x => x.c.plan > 0);
    if (!rows.length) ul.innerHTML = '<li class="muted">Nothing to put in this month. Every jar is full or done.</li>';
    rows.forEach(({ j, c }) => {
      const li = document.createElement('li');
      li.dataset.id = j.id;
      const doneM = c.toGo === 0;
      li.className = doneM ? 'ticked' : '';
      li.innerHTML = `<button class="tick" data-act="tick" aria-pressed="${doneM}" aria-label="${doneM ? `Undo payday deposit for ${esc(j.name)}` : `Mark ${fmt(c.toGo)} put into ${esc(j.name)}`}">${doneM ? '✓' : ''}</button>
        <div class="name">${esc(j.emoji)} ${esc(j.name)}<small>${doneM ? `${fmt(c.plan)} in for ${MONTHS[curMI() % 12]}` : `${fmt(c.plan)} planned${c.putIn > 0 ? `, ${fmt(c.putIn)} already in` : ''}${c.putIn < 0 ? `, ${fmt(-c.putIn)} taken out this month` : ''}`}${j.keptIn ? ` · ${esc(j.keptIn)}` : ''}</small></div>
        <div class="amt">${doneM ? '✓' : fmt(c.toGo)}</div>`;
      ul.appendChild(li);
    });
    $('#fillAllBtn').disabled = !rows.some(r => r.c.toGo > 0);

    const t = $('#splitTable');
    if (!a.rows.length) { t.innerHTML = '<tbody><tr><td class="muted">Nothing planned this month.</td></tr></tbody>'; return; }
    const hasB = !!a.budget;
    $('#splitHint').textContent = hasB
      ? 'Your budget fills jars from the top of your list down. Reorder jars with ▲ ▼ on the Jars tab to change priority.'
      : 'Add your monthly budget at the top to see which jars it covers. Jars are filled from the top of your list down.';
    let html = `<thead><tr><th>Jar</th><th>Needs this month</th>${hasB ? '<th>Your budget gives</th>' : ''}</tr></thead><tbody>`;
    for (const r of a.rows) {
      const note = hasB && r.alloc < r.c.plan ? `<small class="short">${r.alloc > 0 ? `ready by ${miLabel(r.ready)} at this pace` : 'not covered'}</small>` : '';
      html += `<tr><td>${esc(r.j.emoji)} ${esc(r.j.name)}<small>needed by ${miLabel(r.j.due)}</small></td><td>${fmt(r.c.plan)}</td>${hasB ? `<td>${fmt(r.alloc)}${note}</td>` : ''}</tr>`;
    }
    html += `</tbody><tfoot><tr><td>Total</td><td>${fmt(a.planned)}</td>${hasB ? `<td>${fmt(a.allocated)}</td>` : ''}</tr>`;
    if (hasB) {
      html += `<tr class="sub-row"><td>Your monthly budget</td><td></td><td>${fmt(a.budget)}</td></tr>`;
      html += a.short > 0
        ? `<tr><td class="short">Short by</td><td></td><td class="short">${fmt(a.short)}</td></tr>`
        : `<tr><td class="spare">Spare</td><td></td><td class="spare">${fmt(a.spare)}</td></tr>`;
    }
    t.innerHTML = html + '</tfoot>';
  }

  function renderHistory() {
    const sel = $('#histFilter');
    const keep = sel.value;
    sel.innerHTML = '<option value="">all jars</option>' + state.jars.map(j => `<option value="${esc(j.id)}">${esc(j.emoji)} ${esc(j.name)}${j.archived ? ' (done)' : ''}</option>`).join('');
    sel.value = state.jars.some(j => j.id === keep) ? keep : '';
    const f = sel.value;
    const byId = new Map(state.jars.map(j => [j.id, j]));
    const items = state.tx.filter(t => !f || t.jarId === f).map(t => ({ ...t }));
    state.jars.filter(j => (!f || j.id === f) && j.opening > 0).forEach(j => items.push({ id: null, jarId: j.id, date: j.createdAt, amount: j.opening, type: 'in', note: 'Already saved when the jar was made' }));
    items.sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0));
    const ul = $('#historyList'); ul.innerHTML = '';
    $('#historyEmpty').hidden = items.length > 0;
    let lastM = null;
    for (const t of items) {
      const m = miOf(t.date);
      if (m !== lastM) { const s = document.createElement('li'); s.className = 'month-sep'; s.textContent = miLabel(m, true); ul.appendChild(s); lastM = m; }
      const j = byId.get(t.jarId);
      const li = document.createElement('li');
      li.innerHTML = `<span class="d">${fmtDate(t.date)}</span><span class="w">${esc(j.emoji)} ${esc(j.name)}${t.note ? `<small>${esc(t.note)}</small>` : ''}</span>
        <span class="a ${t.type}">${t.type === 'in' ? '+' : '−'}${fmt(t.amount)}</span>
        ${t.id ? `<button class="icon-btn" data-del="${esc(t.id)}" aria-label="Delete this entry">✕</button>` : '<span style="width:34px"></span>'}`;
      ul.appendChild(li);
    }
  }

  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  // ---------- jar form ----------
  function fillMonthYear(due) {
    const cm = curMI();
    const fm = $('#fMonth'), fy = $('#fYear');
    fm.innerHTML = MONTHS.map((m, i) => `<option value="${i}">${m}</option>`).join('');
    const y0 = Math.min(Math.floor(cm / 12), Math.floor(due / 12));
    let yo = '';
    for (let y = y0; y <= Math.floor(cm / 12) + 30; y++) yo += `<option value="${y}">${y}</option>`;
    fy.innerHTML = yo;
    fm.value = String(due % 12); fy.value = String(Math.floor(due / 12));
  }
  function formDue() { return Number($('#fYear').value) * 12 + Number($('#fMonth').value); }
  function renderEmojiRow() {
    const row = $('#emojiRow'); row.innerHTML = '';
    EMOJIS.forEach(e => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'emo-btn'; b.textContent = e; b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', e === formEmoji); b.tabIndex = e === formEmoji ? 0 : -1; b.setAttribute('aria-label', `Icon ${e}`);
      row.appendChild(b);
    });
  }
  function openJarForm(jar = null, tpl = null) {
    editingId = jar ? jar.id : null;
    const cm = curMI();
    $('#jarDialogTitle').textContent = jar ? 'Edit jar' : 'New jar';
    $('#jarSave').textContent = jar ? 'Save changes' : 'Create jar';
    $('#jarDelete').hidden = !jar;
    let due = cm + 12;
    if (tpl) {
      if (tpl.april) { due = Math.floor(cm / 12) * 12 + 3; if (due <= cm) due += 12; }
      else if (tpl.diwali) { due = Math.floor(cm / 12) * 12 + 9; if (due <= cm) due += 12; }
      else due = cm + (tpl.months || 12);
    }
    if (jar) due = jar.due;
    formEmoji = jar ? jar.emoji : tpl ? tpl.emoji : EMOJIS[0];
    if (!EMOJIS.includes(formEmoji)) EMOJIS.push(formEmoji);
    renderEmojiRow();
    $('#fName').value = jar ? jar.name : tpl ? tpl.name : '';
    $('#fTarget').value = jar ? String(jar.target) : '';
    $('#fOpening').value = jar && jar.opening ? String(jar.opening) : '';
    $('#fKept').value = jar ? jar.keptIn : '';
    $('#fRepeat').checked = jar ? jar.repeat : !!(tpl && tpl.repeat);
    $('#fNameErr').hidden = true;
    $('.helper').open = !!(tpl && tpl.helper);
    $('#hExp').value = ''; $('#hEcho').textContent = ''; $('#hUse').disabled = true;
    fillMonthYear(due);
    updateForm();
    $('#jarDialog').showModal();
    setTimeout(() => (tpl || jar ? $('#fTarget') : $('#fName')).focus(), 30);
  }
  function updateForm() {
    const target = parseAmount($('#fTarget').value);
    const opening = parseAmount($('#fOpening').value);
    echo($('#fTargetEcho'), target, { required: true, allowZero: false });
    echo($('#fOpeningEcho'), opening);
    const due = formDue(), cm = curMI();
    const jar = editingId ? state.jars.find(j => j.id === editingId) : null;
    const we = $('#fWhenEcho'); we.classList.remove('bad');
    const dueOk = due > cm || (jar && due === jar.due);
    if (!dueOk) { we.textContent = `Pick a month after ${miLabel(cm, true)} so there's time to save.`; we.classList.add('bad'); }
    else if (due <= cm) we.textContent = `This date has ${due < cm ? 'passed' : 'arrived'}. Everything left is due now.`;
    else {
      const n = due - cm;
      we.textContent = n === 1
        ? `1 monthly instalment (${miLabel(cm, true)}), so the money is ready by ${miLabel(due, true)}.`
        : `${n} monthly instalments (${miLabel(cm)} to ${miLabel(due - 1)}), so the money is ready by ${miLabel(due, true)}.`;
    }
    const pv = $('#planPreview');
    const tOk = typeof target === 'number' && !isNaN(target) && target > 0;
    const oOk = opening === null || (!isNaN(opening) && opening >= 0);
    if (!tOk || !oOk || !dueOk) { pv.hidden = true; return; }
    // Money already recorded in the jar (edit mode) counts too.
    let savedBefore = opening || 0;
    if (jar) { const c = calc(jar); savedBefore += round2(c.saved - jar.opening - c.net); }
    const p = planFor(target, savedBefore, due);
    pv.hidden = false; pv.classList.remove('bad');
    if (p.rem <= 0) { pv.textContent = `That's already the full ${fmt(target)}. This jar will start full.`; return; }
    const weekly = Math.ceil((p.plan * 12) / 52);
    pv.innerHTML = `You'll put in <b>${fmt(p.plan)} a month</b> for ${p.inst} month${p.inst === 1 ? '' : 's'} (about ${fmt(weekly)} a week) to have ${fmt(target)} by ${miLabel(due, true)}.`;
  }
  function saveJar(e) {
    e.preventDefault();
    const name = $('#fName').value.trim();
    const target = parseAmount($('#fTarget').value);
    const opening = parseAmount($('#fOpening').value);
    const due = formDue(), cm = curMI();
    const jar = editingId ? state.jars.find(j => j.id === editingId) : null;
    if (!name) { $('#fNameErr').textContent = 'Give the jar a name, e.g. “Goa trip”.'; $('#fNameErr').hidden = false; $('#fName').focus(); return; }
    $('#fNameErr').hidden = true;
    if (typeof target !== 'number' || isNaN(target) || target <= 0) { echo($('#fTargetEcho'), target === null ? NaN : target, { allowZero: false }); if (target === null) $('#fTargetEcho').textContent = 'Type the total you need, e.g. 60000 or 60k.'; $('#fTarget').focus(); return; }
    if (opening !== null && isNaN(opening)) { $('#fOpening').focus(); return; }
    if (!(due > cm || (jar && due === jar.due))) { $('#fMonth').focus(); return; }
    const data = { name, emoji: formEmoji, target, opening: opening || 0, due, keptIn: $('#fKept').value.trim(), repeat: $('#fRepeat').checked };
    let j;
    if (jar) {
      const planChanged = jar.target !== data.target || jar.due !== data.due || jar.opening !== data.opening;
      Object.assign(jar, data);
      if (planChanged) jar.initialMonthly = calc(jar).plan;
      j = jar;
      toast('Jar updated');
    } else {
      j = { id: uid(), ...data, createdAt: todayISO(), initialMonthly: 0, archived: false, doneAt: null };
      state.jars.push(j);
      j.initialMonthly = calc(j).plan;
      toast(`“${name}” jar created`);
    }
    save();
    $('#jarDialog').close();
    activeTab = 'jars';
    render();
  }

  // ---------- money dialog ----------
  function openMoney(jarId, type) {
    const j = state.jars.find(x => x.id === jarId); if (!j) return;
    const c = calc(j);
    moneyCtx = { jarId, type };
    $('#moneyTitle').textContent = type === 'in' ? `Add money to ${j.name}` : `Take money out of ${j.name}`;
    $('#moneySub').textContent = type === 'in'
      ? `${fmt(c.saved)} saved of ${fmt(j.target)}. ${c.toGo > 0 ? `This month's plan still needs ${fmt(c.toGo)}.` : ''}`
      : `${fmt(c.saved)} is in this jar. Use this when you spend it or borrow from it.`;
    $('#mSave').textContent = type === 'in' ? 'Add' : 'Take out';
    $('#mAmount').value = type === 'in' && c.toGo > 0 ? String(c.toGo) : '';
    $('#mDate').value = todayISO(); $('#mDate').max = todayISO();
    $('#mNote').value = '';
    const q = $('#mQuick'); q.innerHTML = '';
    const opts = type === 'in'
      ? [c.toGo > 0 && ['This month’s plan', c.toGo], c.remaining > 0 && ['Fill it up', c.remaining]].filter(Boolean)
      : [c.saved > 0 && ['All of it', c.saved]].filter(Boolean);
    opts.forEach(([label, v]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.dataset.v = v; b.textContent = `${label}: ${fmt(v)}`; q.appendChild(b); });
    updateMoney();
    $('#moneyDialog').showModal();
    setTimeout(() => $('#mAmount').select(), 30);
  }
  function updateMoney() {
    const v = parseAmount($('#mAmount').value);
    const el = $('#mEcho');
    echo(el, v, { required: true, allowZero: false });
    if (moneyCtx && moneyCtx.type === 'out' && typeof v === 'number' && !isNaN(v)) {
      const j = state.jars.find(x => x.id === moneyCtx.jarId);
      const c = calc(j);
      if (v > c.saved) { el.textContent = `You only have ${fmt(c.saved)} in this jar.`; el.classList.remove('ok'); el.classList.add('bad'); }
    }
  }
  function saveMoney(e) {
    e.preventDefault();
    const v = parseAmount($('#mAmount').value);
    if (typeof v !== 'number' || isNaN(v) || v <= 0) { updateMoney(); $('#mAmount').focus(); return; }
    const j = state.jars.find(x => x.id === moneyCtx.jarId);
    if (moneyCtx.type === 'out' && v > calc(j).saved + 0.001) { updateMoney(); $('#mAmount').focus(); return; }
    let date = $('#mDate').value || todayISO();
    if (date > todayISO()) date = todayISO();
    const before = calc(j).pct;
    state.tx.push({ id: uid(), jarId: j.id, date, amount: v, type: moneyCtx.type, note: $('#mNote').value.trim() });
    save();
    $('#moneyDialog').close();
    const after = calc(j);
    toast(moneyCtx.type === 'in' ? milestone(before, after.pct, j) || `${fmt(v)} added to ${j.name}` : `${fmt(v)} taken out of ${j.name}`);
    render();
  }
  function milestone(before, after, j) {
    for (const m of [100, 75, 50, 25]) if (before < m && after >= m) return m === 100 ? `🎉 ${j.name} is full!` : `${m}% of ${j.name} saved. Keep going!`;
    return '';
  }

  // ---------- actions ----------
  function move(id, dir) {
    const act = activeJars();
    const i = act.findIndex(j => j.id === id), k = i + dir;
    if (i < 0 || k < 0 || k >= act.length) return;
    const a = state.jars.indexOf(act[i]), b = state.jars.indexOf(act[k]);
    [state.jars[a], state.jars[b]] = [state.jars[b], state.jars[a]];
    save(); render();
    const btn = $(`.jar[data-id="${id}"] [data-act="${dir < 0 ? 'up' : 'down'}"]`);
    (btn && !btn.disabled ? btn : $(`.jar[data-id="${id}"] [data-act="edit"]`))?.focus();
  }
  function markDone(id) {
    const j = state.jars.find(x => x.id === id); if (!j) return;
    const c = calc(j);
    j.archived = true; j.doneAt = todayISO();
    if (j.repeat) {
      const next = { ...j, id: uid(), archived: false, doneAt: null, due: j.due + 12, opening: Math.max(0, round2(c.saved - j.target)), createdAt: todayISO() };
      next.due = Math.max(next.due, curMI() + 1);
      state.jars.splice(state.jars.indexOf(j) + 1, 0, next);
      next.initialMonthly = calc(next).plan;
      toast(`Done! Next year's “${j.name}” jar is started for ${miLabel(next.due)}.`);
    } else toast(`🎉 “${j.name}” done. Enjoy it!`);
    save(); render();
  }
  async function confirmBox(title, text, yes = 'Yes') {
    $('#confirmTitle').textContent = title; $('#confirmText').textContent = text; $('#confirmYes').textContent = yes;
    const d = $('#confirmDialog');
    d.returnValue = '';
    d.showModal();
    return new Promise(res => d.addEventListener('close', () => res(d.returnValue === 'yes'), { once: true }));
  }
  async function deleteJar(id) {
    const j = state.jars.find(x => x.id === id); if (!j) return;
    const n = txOf(id).length;
    if (!(await confirmBox(`Delete “${j.name}”?`, `This removes the jar${n ? ` and its ${n} money entr${n === 1 ? 'y' : 'ies'}` : ''}. It can't be undone (unless you have a backup).`, 'Delete'))) return;
    state.jars = state.jars.filter(x => x.id !== id);
    state.tx = state.tx.filter(t => t.jarId !== id);
    save();
    if ($('#jarDialog').open) $('#jarDialog').close();
    toast('Jar deleted'); render();
  }
  function tick(id) {
    const j = state.jars.find(x => x.id === id); if (!j) return;
    const c = calc(j);
    if (c.toGo > 0) {
      const before = c.pct;
      state.tx.push({ id: uid(), jarId: id, date: todayISO(), amount: c.toGo, type: 'in', note: 'Payday' });
      save(); toast(milestone(before, calc(j).pct, j) || `${fmt(c.toGo)} into ${j.name} ✓`);
    } else {
      const cm = curMI();
      const last = state.tx.filter(t => t.jarId === id && t.note === 'Payday' && t.type === 'in' && miOf(t.date) === cm).pop();
      if (!last) { toast('Already covered this month by money you added.'); return; }
      state.tx = state.tx.filter(t => t !== last);
      save(); toast(`Undone: ${fmt(last.amount)} removed from ${j.name}`);
    }
    render();
    $(`#checklist li[data-id="${id}"] .tick`)?.focus();
  }
  function fillAll() {
    let n = 0, sum = 0;
    for (const j of activeJars()) { const c = calc(j); if (c.toGo > 0) { state.tx.push({ id: uid(), jarId: j.id, date: todayISO(), amount: c.toGo, type: 'in', note: 'Payday' }); n++; sum += c.toGo; } }
    if (!n) return;
    save(); toast(`${fmt(sum)} put into ${n} jar${n === 1 ? '' : 's'} ✓`); render();
  }

  // ---------- export / import / share ----------
  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const csvCell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  function csvJars() {
    const rows = [['Jar', 'Target', 'Saved', 'Remaining', 'Percent', 'Needed by', 'Monthly plan now', 'This month to go', 'Status', 'Kept in', 'Repeats yearly', 'Done']];
    for (const j of state.jars) {
      const c = calc(j);
      rows.push([j.name, j.target, c.saved, c.remaining, Math.floor(c.pct), miLabel(j.due), j.archived ? 0 : c.plan, j.archived ? 0 : c.toGo, j.archived ? 'Done' : c.status, j.keptIn, j.repeat ? 'yes' : 'no', j.archived ? 'yes' : 'no']);
    }
    download(`goaljar-jars-${todayISO()}.csv`, rows.map(r => r.map(csvCell).join(',')).join('\n'), 'text/csv');
  }
  function csvTx() {
    const byId = new Map(state.jars.map(j => [j.id, j]));
    const rows = [['Date', 'Jar', 'Type', 'Amount', 'Note']];
    state.jars.filter(j => j.opening > 0).forEach(j => rows.push([j.createdAt, j.name, 'starting amount', j.opening, 'Already saved when the jar was made']));
    [...state.tx].sort((a, b) => (a.date < b.date ? -1 : 1)).forEach(t => rows.push([t.date, byId.get(t.jarId).name, t.type === 'in' ? 'in' : 'out', t.type === 'in' ? t.amount : -t.amount, t.note]));
    download(`goaljar-money-log-${todayISO()}.csv`, rows.map(r => r.map(csvCell).join(',')).join('\n'), 'text/csv');
  }
  function exportJSON() { download(`goaljar-backup-${todayISO()}.json`, JSON.stringify({ app: 'goaljar', exportedAt: new Date().toISOString(), ...state }, null, 2), 'application/json'); toast('Backup downloaded'); }
  async function importJSON(file) {
    try {
      const d = sanitize(JSON.parse(await file.text()));
      if (!d) throw new Error('bad');
      if (state.jars.length && !(await confirmBox('Replace your jars?', `The backup has ${d.jars.length} jar(s) and ${d.tx.length} money entries. This replaces what's on this device now.`, 'Replace'))) return;
      state = d; save(); activeTab = 'jars'; render(); toast('Backup restored');
    } catch { toast('That file isn’t a Goaljar backup.'); }
  }
  function shareText() {
    const lines = [`🫙 My savings jars · ${miLabel(curMI(), true)}`, ''];
    for (const j of activeJars()) {
      const c = calc(j);
      lines.push(`${j.emoji} ${j.name}: ${fmt(c.saved)} of ${fmt(j.target)} (${Math.floor(c.pct)}%)${c.full ? ' ✅ full' : ` · by ${miLabel(j.due)} · ${fmt(c.plan)}/month · ${c.status.toLowerCase()}`}`);
    }
    const a = allocate();
    lines.push('', `This month: ${fmt(a.planned)} planned${a.budget ? `, budget ${fmt(a.budget)}${a.short ? ` (${fmt(a.short)} short)` : ''}` : ''}.`);
    lines.push('', 'Made with Goaljar: free, offline savings jars');
    return lines.join('\n');
  }
  function loadDemo() {
    const cm = curMI();
    const dISO = (mi, day) => `${Math.floor(mi / 12)}-${String((mi % 12) + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const t = todayISO();
    const mk = (name, emoji, target, opening, dueOff, keptIn, repeat, createdOff) => ({ id: uid(), name, emoji, target, opening, due: cm + dueOff, keptIn, repeat, createdAt: dISO(cm - createdOff, 1), initialMonthly: 0, archived: false, doneAt: null });
    const ef = mk('Emergency fund', '🛡️', 210000, 90000, 10, 'Liquid fund', false, 3);
    const goa = mk('Goa trip with college friends', '🏖️', 45000, 0, 5, 'Savings account', false, 2);
    const ins = mk('Car insurance renewal', '🚗', 18000, 4000, 7, 'Post office RD', true, 1);
    const phone = mk('New phone', '📱', 60000, 0, 9, '', false, 0);
    state = blank();
    state.budget = 22000;
    state.jars = [ef, goa, ins, phone];
    // Past months: set initial monthly as at creation, then record deposits
    const base = (j, created) => Math.ceil((j.target - j.opening) / (j.due - (cm - created)));
    ef.initialMonthly = base(ef, 3); goa.initialMonthly = base(goa, 2); ins.initialMonthly = base(ins, 1); phone.initialMonthly = 0;
    const tx = (j, mi, day, amount, note = 'Payday', type = 'in') => state.tx.push({ id: uid(), jarId: j.id, date: dISO(mi, day), amount, type, note });
    tx(ef, cm - 3, 2, 9000); tx(ef, cm - 2, 1, 9000); tx(ef, cm - 1, 1, 6000); tx(ef, cm - 1, 20, 2000, 'Fixed the geyser', 'out');
    tx(goa, cm - 2, 1, 6500); tx(goa, cm - 1, 1, 6500);
    tx(ins, cm - 1, 3, 1750);
    // this month (dated today so it's never in the future)
    state.tx.push({ id: uid(), jarId: goa.id, date: t, amount: 6500, type: 'in', note: 'Payday' });
    phone.initialMonthly = calc(phone).plan;
    save(); activeTab = 'jars'; render(); toast('Example jars loaded. Delete everything from More when you’re ready to start.');
  }

  // ---------- UI wiring ----------
  let toastTimer;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 3200); }
  function closeMenu() { $('#menu').hidden = true; $('#menuBtn').setAttribute('aria-expanded', 'false'); }

  $('#addBtn').addEventListener('click', () => openJarForm());
  $('#menuBtn').addEventListener('click', e => {
    e.stopPropagation();
    const m = $('#menu'); m.hidden = !m.hidden; $('#menuBtn').setAttribute('aria-expanded', String(!m.hidden));
    if (!m.hidden) m.querySelector('button').focus();
  });
  document.addEventListener('click', e => { if (!$('#menu').hidden && !e.target.closest('#menu')) closeMenu(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#menu').hidden) { closeMenu(); $('#menuBtn').focus(); } });
  $('#menu').addEventListener('keydown', e => {
    const items = $$('#menu button'); const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
  });

  async function doAct(act) {
    if (act === 'new') return openJarForm();
    if (act === 'demo') {
      if (state.jars.length && !(await confirmBox('Load example jars?', 'This replaces your current jars with examples. Back up first if you want to keep them.', 'Load examples'))) return;
      return loadDemo();
    }
    if (act === 'share') {
      if (!activeJars().length) return toast('Add a jar first.');
      const txt = shareText(); $('#shareText').value = txt; $('#waShare').href = `https://wa.me/?text=${encodeURIComponent(txt)}`; return $('#shareDialog').showModal();
    }
    if (act === 'csvJars') return state.jars.length ? csvJars() : toast('No jars yet.');
    if (act === 'csvTx') return state.jars.length ? csvTx() : toast('No jars yet.');
    if (act === 'export') return exportJSON();
    if (act === 'import') return $('#importFile').click();
    if (act === 'settings') { $('#sCur').value = state.currency; return $('#setDialog').showModal(); }
    if (act === 'wipe') {
      if (!(await confirmBox('Delete everything?', 'All jars, money entries and your budget will be removed from this device. Download a backup first if you might want them back.', 'Delete everything'))) return;
      state = blank(); save(); activeTab = 'jars'; render(); toast('Everything deleted');
    }
  }
  $('#menu').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b) return; closeMenu(); doAct(b.dataset.act); });
  $('#empty').addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (b) return doAct(b.dataset.act);
    const t = e.target.closest('[data-tpl]'); if (t) openJarForm(null, TEMPLATES[Number(t.dataset.tpl)]);
  });
  $('#importFile').addEventListener('change', e => { const f = e.target.files[0]; if (f) importJSON(f); e.target.value = ''; });

  // tabs
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('[role=tab]'); if (!b) return; activeTab = b.id.replace('tab-', ''); render(); });
  $('#tabs').addEventListener('keydown', e => {
    const tabs = $$('#tabs [role=tab]'); const i = tabs.findIndex(t => t.id === `tab-${activeTab}`);
    let k = null;
    if (e.key === 'ArrowRight') k = (i + 1) % tabs.length; if (e.key === 'ArrowLeft') k = (i - 1 + tabs.length) % tabs.length;
    if (e.key === 'Home') k = 0; if (e.key === 'End') k = tabs.length - 1;
    if (k === null) return; e.preventDefault(); activeTab = tabs[k].id.replace('tab-', ''); render(); tabs[k].focus();
  });

  // jar cards
  $('#main').addEventListener('click', e => {
    const b = e.target.closest('.jar [data-act]'); if (!b) return;
    const id = b.closest('.jar').dataset.id; const act = b.dataset.act;
    if (act === 'in' || act === 'out') openMoney(id, act);
    else if (act === 'edit') openJarForm(state.jars.find(j => j.id === id));
    else if (act === 'up') move(id, -1);
    else if (act === 'down') move(id, 1);
    else if (act === 'done') markDone(id);
    else if (act === 'reopen') { const j = state.jars.find(x => x.id === id); j.archived = false; j.doneAt = null; save(); render(); toast('Jar reopened'); }
    else if (act === 'delete') deleteJar(id);
  });
  $('#checklist').addEventListener('click', e => { const b = e.target.closest('[data-act=tick]'); if (b) tick(b.closest('li').dataset.id); });
  $('#fillAllBtn').addEventListener('click', fillAll);
  $('#historyList').addEventListener('click', async e => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    const t = state.tx.find(x => x.id === b.dataset.del); if (!t) return;
    const j = state.jars.find(x => x.id === t.jarId);
    if (!(await confirmBox('Delete this entry?', `${t.type === 'in' ? '+' : '−'}${fmt(t.amount)} · ${j.name} · ${fmtDate(t.date)}`, 'Delete'))) return;
    state.tx = state.tx.filter(x => x !== t); save(); render(); toast('Entry deleted');
  });
  $('#histFilter').addEventListener('change', renderHistory);

  // budget
  $('#budgetInput').addEventListener('input', e => {
    const v = parseAmount(e.target.value);
    if (v === null) state.budget = null;
    else if (!isNaN(v) && v > 0) state.budget = v;
    else { echo($('#budgetEcho'), v, { allowZero: false }); return; }
    save(); render();
  });

  // jar form wiring
  $('#jarForm').addEventListener('submit', saveJar);
  ['#fTarget', '#fOpening', '#fMonth', '#fYear'].forEach(s => $(s).addEventListener('input', updateForm));
  $('#fName').addEventListener('input', () => ($('#fNameErr').hidden = true));
  $('#emojiRow').addEventListener('click', e => { const b = e.target.closest('.emo-btn'); if (!b) return; formEmoji = b.textContent; renderEmojiRow(); $$('.emo-btn').find(x => x.textContent === formEmoji).focus(); });
  $('#emojiRow').addEventListener('keydown', e => {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const i = EMOJIS.indexOf(formEmoji); const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
    formEmoji = EMOJIS[(i + d + EMOJIS.length) % EMOJIS.length]; renderEmojiRow(); $$('.emo-btn').find(x => x.textContent === formEmoji).focus();
  });
  function helperCalc() {
    const v = parseAmount($('#hExp').value); const m = Number($('#hMonths').value);
    const ok = typeof v === 'number' && !isNaN(v) && v > 0;
    $('#hEcho').textContent = ok ? `${fmt(v)} × ${m} months = ${fmt(v * m)}` : $('#hExp').value.trim() ? 'Type your monthly expenses, e.g. 35000 or 35k.' : '';
    $('#hUse').disabled = !ok;
    return ok ? v * m : null;
  }
  $('#hExp').addEventListener('input', helperCalc);
  $('#hMonths').addEventListener('change', helperCalc);
  $('#hUse').addEventListener('click', () => { const v = helperCalc(); if (v) { $('#fTarget').value = String(v); updateForm(); $('.helper').open = false; $('#fTarget').focus(); } });
  $('#jarDelete').addEventListener('click', () => deleteJar(editingId));

  // money form wiring
  $('#moneyForm').addEventListener('submit', saveMoney);
  $('#mAmount').addEventListener('input', updateMoney);
  $('#mQuick').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; $('#mAmount').value = b.dataset.v; updateMoney(); $('#mAmount').focus(); });

  // settings
  $('#setForm').addEventListener('submit', e => { e.preventDefault(); state.currency = $('#sCur').value; save(); $('#setDialog').close(); render(); toast('Currency updated'); });

  // share
  $('#copyShare').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('#shareText').value); toast('Copied'); }
    catch { $('#shareText').select(); document.execCommand('copy'); toast('Copied'); }
  });

  // generic close buttons
  document.addEventListener('click', e => { const b = e.target.closest('[data-close]'); if (b) b.closest('dialog').close(); });

  // refresh when the month rolls over while the app stays open
  let lastMI = curMI();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && curMI() !== lastMI) { lastMI = curMI(); render(); } });

  render();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
