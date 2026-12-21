/* Hisaab — split group expenses, settle with UPI. Local-first, no backend. */
(() => {
  'use strict';

  const KEY = 'hisaab.v1';
  const $ = (s, el = document) => el.querySelector(s);
  const main = $('#main');

  // ---------- state ----------
  let state = load();
  let route = { view: 'home', gid: null, tab: 'expenses' };
  let undoStack = null;

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && Array.isArray(s.groups)) return s;
    } catch (e) { /* ignore */ }
    return { version: 1, groups: [] };
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { toast('Could not save — storage is full or blocked'); }
  }
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
  const group = () => state.groups.find(g => g.id === route.gid);
  const member = (g, id) => g.members.find(m => m.id === id) || { id, name: 'Removed', upi: '' };

  // ---------- money ----------
  const SYM = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'AED ', SGD: 'S$', THB: '฿' };
  const fmtCache = {};
  function fmt(minor, cur = 'INR', signed = false) {
    const loc = cur === 'INR' ? 'en-IN' : undefined;
    const frac = minor % 100 !== 0 ? 2 : 0;
    const k = cur + frac;
    if (!fmtCache[k]) fmtCache[k] = new Intl.NumberFormat(loc, { minimumFractionDigits: frac, maximumFractionDigits: 2 });
    const v = Math.abs(minor) / 100;
    const s = (SYM[cur] || cur + ' ') + fmtCache[k].format(v);
    if (signed && minor > 0) return '+' + s;
    if (minor < 0) return '−' + s;
    return s;
  }
  // Parse "450+120.5-20" or "3*80" into minor units. Returns NaN if invalid.
  function parseAmount(str) {
    const s = String(str || '').replace(/[,₹$€£\s]/g, '').replace(/×|x/gi, '*');
    if (!s || !/^[0-9.+\-*]+$/.test(s)) return NaN;
    const terms = s.match(/[+\-]?[^+\-]+/g);
    if (!terms) return NaN;
    let total = 0;
    for (const t of terms) {
      const sign = t[0] === '-' ? -1 : 1;
      const body = t.replace(/^[+\-]/, '');
      const factors = body.split('*');
      let prod = 1;
      for (const f of factors) {
        if (!/^\d*\.?\d+$|^\d+\.$/.test(f)) return NaN;
        prod *= parseFloat(f);
      }
      total += sign * prod;
    }
    const minor = Math.round(total * 100);
    return Number.isFinite(minor) ? minor : NaN;
  }
  const toInput = minor => (minor / 100).toFixed(2).replace(/\.00$/, '');

  // ---------- math ----------
  function shares(exp) {
    const out = {};
    const parts = exp.split.parts;
    const ids = Object.keys(parts).filter(id => parts[id] > 0);
    if (exp.split.mode === 'exact' || exp.split.mode === 'items') { ids.forEach(id => out[id] = parts[id]); return out; }
    const W = ids.reduce((a, id) => a + parts[id], 0);
    if (!W) return out;
    let given = 0;
    const fr = ids.map(id => {
      const raw = exp.amount * parts[id] / W;
      const fl = Math.floor(raw);
      out[id] = fl; given += fl;
      return { id, f: raw - fl };
    }).sort((a, b) => b.f - a.f);
    let rem = exp.amount - given;
    for (let i = 0; rem > 0; i = (i + 1) % fr.length, rem--) out[fr[i].id]++;
    return out;
  }
  function balances(g) {
    const b = {}, paid = {}, spent = {};
    g.members.forEach(m => { b[m.id] = 0; paid[m.id] = 0; spent[m.id] = 0; });
    for (const e of g.expenses) {
      if (e.kind === 'payment') {
        b[e.paidBy] = (b[e.paidBy] || 0) + e.amount;
        b[e.to] = (b[e.to] || 0) - e.amount;
        continue;
      }
      b[e.paidBy] = (b[e.paidBy] || 0) + e.amount;
      paid[e.paidBy] = (paid[e.paidBy] || 0) + e.amount;
      const sh = shares(e);
      for (const id in sh) { b[id] = (b[id] || 0) - sh[id]; spent[id] = (spent[id] || 0) + sh[id]; }
    }
    return { b, paid, spent };
  }
  // Greedy: largest debtor pays largest creditor. Gives at most n-1 payments.
  function settlements(b) {
    const cred = [], debt = [];
    for (const id in b) { if (b[id] > 0) cred.push({ id, v: b[id] }); else if (b[id] < 0) debt.push({ id, v: -b[id] }); }
    const out = [];
    while (cred.length && debt.length) {
      cred.sort((a, c) => c.v - a.v); debt.sort((a, c) => c.v - a.v);
      const c = cred[0], d = debt[0], v = Math.min(c.v, d.v);
      out.push({ from: d.id, to: c.id, amount: v });
      c.v -= v; d.v -= v;
      if (!c.v) cred.shift();
      if (!d.v) debt.shift();
    }
    return out;
  }
  const total = g => g.expenses.filter(e => e.kind !== 'payment').reduce((a, e) => a + e.amount, 0);

  // Itemised bill: each item is split equally among the people who had it; service charge, GST and tip
  // are shared in proportion to what each person ordered; discount reduces everyone proportionally.
  // In India GST is charged on food + service charge, so tax is applied after service.
  // Everything is in paise and the final parts always sum exactly to the bill total.
  function itemsCalc(d, memberIds) {
    const base = {}, problems = [];
    let sub = 0;
    d.items.forEach((it, i) => {
      const label = it.n || `item ${i + 1}`;
      if (it.bad) { problems.push(`Check the price of “${label}”`); return; }
      if (!(it.p > 0)) return;
      sub += it.p;
      const w = it.w.filter(id => memberIds.includes(id));
      if (!w.length) { problems.push(`Tap who had “${label}”`); return; }
      const sh = shares({ amount: it.p, split: { mode: 'equal', parts: Object.fromEntries(w.map(id => [id, 1])) } });
      for (const id in sh) base[id] = (base[id] || 0) + sh[id];
    });
    const svc = Math.round(sub * (d.svc || 0) / 100);
    const tax = Math.round((sub + svc) * (d.tax || 0) / 100);
    const tip = d.tip || 0, disc = d.disc || 0;
    const tot = sub + svc + tax + tip - disc;
    if (!sub && !problems.length) problems.push('Add at least one item with a price');
    if (sub && tot <= 0) problems.push('Discount is larger than the bill');
    const parts = !problems.length && tot > 0 ? shares({ amount: tot, split: { mode: 'shares', parts: base } }) : {};
    return { sub, svc, tax, tip, disc, total: tot, base, parts, problems };
  }

  // ---------- utils ----------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function hue(str) { let h = 0; for (const ch of str) h = (h * 31 + ch.codePointAt(0)) % 360; return h; }
  function avatar(name) {
    const initials = name.trim().split(/\s+/).map(w => [...w][0]).slice(0, 2).join('').toUpperCase() || '?';
    return `<span class="avatar" style="background:hsl(${hue(name)} 45% 42%)" aria-hidden="true">${esc(initials)}</span>`;
  }
  const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  function dayLabel(iso) {
    const t = today();
    const y = new Date(Date.parse(t) - 864e5).toISOString().slice(0, 10);
    if (iso === t) return 'Today';
    if (iso === y) return 'Yesterday';
    const d = new Date(iso + 'T00:00:00');
    return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  }
  let toastTimer;
  function toast(msg, action) {
    const t = $('#toast');
    t.innerHTML = esc(msg) + (action ? ` <button type="button">${esc(action.label)}</button>` : '');
    if (action) t.querySelector('button').onclick = () => { action.fn(); t.classList.remove('show'); };
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), action ? 6000 : 2600);
  }
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function copy(text, msg = 'Copied') {
    try { await navigator.clipboard.writeText(text); toast(msg); }
    catch { prompt('Copy this:', text); }
  }
  async function shareText(text, title) {
    if (navigator.share) { try { await navigator.share({ title, text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    copy(text, 'Copied — paste it in your group chat');
  }
  const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'group';
  const validUpi = s => /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/.test(s);

  // Keep "@" in the UPI ID unencoded: several UPI apps reject "pa=name%40bank".
  function upiLink(to, amount, note) {
    const enc = s => encodeURIComponent(s).replace(/%40/g, '@');
    return `upi://pay?pa=${enc(to.upi)}&pn=${enc(to.name)}&am=${(amount / 100).toFixed(2)}&cu=INR&tn=${enc(note.slice(0, 50))}`;
  }
  function qrSvg(text) {
    if (typeof qrcode !== 'function') return '';
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }

  // ---------- routing ----------
  function go(view, gid = null, tab = 'expenses') {
    const h = view === 'group' ? `#/g/${gid}/${tab}` : '#/';
    if (location.hash !== h) location.hash = h; else readRoute();
  }
  function readRoute() {
    const h = location.hash;
    if (h.startsWith('#share=')) { handleShared(h.slice(7)); return; }
    const m = h.match(/^#\/g\/([^/]+)\/?(\w+)?/);
    if (m && state.groups.some(g => g.id === m[1])) route = { view: 'group', gid: m[1], tab: m[2] || 'expenses' };
    else route = { view: 'home', gid: null, tab: 'expenses' };
    render();
  }
  window.addEventListener('hashchange', readRoute);

  // ---------- render ----------
  function render() {
    closeMenu();
    const g = group();
    $('#backBtn').hidden = !g;
    $('#fab').hidden = !g && !state.groups.length;
    if (g) {
      $('#title').textContent = `${g.emoji} ${g.name}`;
      $('#subtitle').textContent = `${g.members.length} people · ${g.expenses.filter(e => e.kind !== 'payment').length} expenses`;
      $('#fabLabel').textContent = 'Add expense';
      document.title = `${g.name} — Hisaab`;
      renderGroup(g);
    } else {
      $('#title').textContent = 'Hisaab';
      $('#subtitle').textContent = 'Split it. Settle it. Stay friends.';
      $('#fabLabel').textContent = 'New group';
      document.title = 'Hisaab — split group expenses, settle with UPI';
      renderHome();
    }
  }

  function renderHome() {
    if (!state.groups.length) {
      main.innerHTML = `
        <section class="card hero">
          <h2>Who owes whom, sorted in seconds.</h2>
          <p>Log shared spends on a trip, in a flat or after dinner. Hisaab works out the <b>fewest payments</b> to settle everyone — with one‑tap UPI links and QR codes.</p>
          <ol class="steps">
            <li>Make a group and add friends (their UPI IDs are optional).</li>
            <li>Add expenses as they happen — split equally, by %, by shares, exact amounts, or <b>item by item</b> for restaurant bills (with service charge, GST and tip shared fairly).</li>
            <li>Hit <b>Settle up</b>: pay or request through any UPI app.</li>
          </ol>
          <div class="btns">
            <button class="btn primary" data-act="new-group">Create a group</button>
            <button class="btn" data-act="demo">Try a sample trip</button>
          </div>
        </section>
        <p class="foot">No signup. Nothing leaves your phone. Works offline.<br>Have a backup? <a href="#" data-act="import">Import JSON</a></p>`;
      return;
    }
    const cards = state.groups.slice().sort((a, b) => (b.updated || 0) - (a.updated || 0)).map(g => {
      const { b } = balances(g);
      const open = settlements(b).length;
      return `<button class="card group-card" data-open="${g.id}">
        <span class="g-emoji" aria-hidden="true">${esc(g.emoji)}</span>
        <span class="g-main"><b>${esc(g.name)}</b><small>${g.members.map(m => esc(m.name)).join(', ')}</small></span>
        <span class="g-total"><b class="num">${fmt(total(g), g.currency)}</b><small>${open ? `${open} to settle` : '✓ all square'}</small></span>
      </button>`;
    }).join('');
    main.innerHTML = `<div class="section-h"><h2>Your groups</h2><small>${state.groups.length}</small></div>
      <div class="groups">${cards}</div>
      <p class="foot">Stored only on this device · <a href="#" data-act="export-all">Back up all groups</a></p>`;
  }

  function renderGroup(g) {
    const { b, spent } = balances(g);
    const st = settlements(b);
    const tot = total(g);
    const tab = route.tab;
    const tabs = [['expenses', 'Expenses'], ['settle', `Settle up${st.length ? ` (${st.length})` : ''}`], ['people', 'People']]
      .map(([k, l]) => `<button role="tab" aria-selected="${tab === k}" data-tab="${k}" id="tab-${k}" aria-controls="panel">${l}</button>`).join('');
    const perHead = g.members.length ? Math.round(tot / g.members.length) : 0;
    let body = '';
    if (tab === 'settle') body = settleView(g, b, st, spent);
    else if (tab === 'people') body = peopleView(g, b, spent);
    else body = expensesView(g);
    main.innerHTML = `
      <section class="card summary" aria-label="Summary">
        <div><small>Group spend</small><b class="num">${fmt(tot, g.currency)}</b></div>
        <div><small>Avg / person</small><b class="num">${fmt(perHead, g.currency)}</b></div>
        <div><small>To settle</small><b class="num ${st.length ? 'neg' : 'pos'}">${st.length ? fmt(st.reduce((a, s) => a + s.amount, 0), g.currency) : 'All square'}</b></div>
      </section>
      <div class="tabs" role="tablist" aria-label="Group sections">${tabs}</div>
      <div id="panel" role="tabpanel" aria-labelledby="tab-${tab}">${body}</div>`;
  }

  function expensesView(g) {
    if (!g.expenses.length) {
      return `<section class="card all-square"><div class="big" aria-hidden="true">🧾</div><h3>No expenses yet</h3>
        <p>Tap <b>Add expense</b> when someone pays for the group.</p>
        <div class="btn-row" style="justify-content:center"><button class="btn primary" data-act="add-exp">Add the first expense</button></div></section>`;
    }
    const sorted = g.expenses.slice().sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
    let html = '', cur = null, open = false;
    for (const e of sorted) {
      if (e.date !== cur) {
        if (open) html += '</div>';
        cur = e.date;
        html += `<h3 class="day">${esc(dayLabel(e.date))}</h3><div class="card list">`;
        open = true;
      }
      if (e.kind === 'payment') {
        html += `<button class="item payment" data-exp="${e.id}">
          <span class="cat" aria-hidden="true">🤝</span>
          <span class="mid"><b>${esc(member(g, e.paidBy).name)} paid ${esc(member(g, e.to).name)}</b><small>Settlement</small></span>
          <span class="amt"><b class="num pos">${fmt(e.amount, g.currency)}</b></span></button>`;
        continue;
      }
      const sh = shares(e);
      const n = Object.keys(sh).length;
      html += `<button class="item" data-exp="${e.id}">
        <span class="cat" aria-hidden="true">${esc(e.cat || '🧾')}</span>
        <span class="mid"><b>${esc(e.desc)}</b><small>${esc(member(g, e.paidBy).name)} paid · ${e.split.mode === 'items' ? `itemised · ${e.split.items.length} item${e.split.items.length === 1 ? '' : 's'} · ${n} people` : `split ${n === g.members.length && e.split.mode === 'equal' ? 'equally' : `between ${n}`}`}</small></span>
        <span class="amt"><b class="num">${fmt(e.amount, g.currency)}</b></span></button>`;
    }
    if (open) html += '</div>';
    return html;
  }

  function settleView(g, b, st, spent) {
    let html = '';
    if (!st.length) {
      html += `<section class="card all-square"><div class="big" aria-hidden="true">🎉</div><h3>Everyone is square</h3>
        <p>${g.expenses.length ? 'No one owes anything. Nice.' : 'Add some expenses and payments will show up here.'}</p></section>`;
    } else {
      html += `<div class="section-h"><h2>Fewest payments</h2><small>${st.length} of max ${Math.max(g.members.length - 1, 1)}</small></div><div class="card">`;
      st.forEach((s, i) => {
        const f = member(g, s.from), t = member(g, s.to);
        html += `<div class="settle">
          <div class="who">${avatar(f.name)}<b>${esc(f.name)}</b><span class="arrow" aria-label="pays">→</span>${avatar(t.name)}<b>${esc(t.name)}</b></div>
          <span class="amt num">${fmt(s.amount, g.currency)}</span>
          <button class="btn small ${g.currency === 'INR' && t.upi ? 'upi' : ''}" data-settle="${i}">${g.currency === 'INR' && t.upi ? 'Pay via UPI' : 'Settle'}</button>
        </div>`;
      });
      html += `</div><div class="btn-row"><button class="btn" data-act="share-summary">Share summary</button></div>
        <p class="explain">Hisaab nets out who paid what, then matches the biggest debts with the biggest credits — so ${g.members.length} people never need more than ${Math.max(g.members.length - 1, 1)} payments.</p>`;
    }
    html += `<div class="section-h"><h2>Balances</h2><small>paid − share</small></div><div class="card">`;
    const max = Math.max(1, ...Object.values(b).map(Math.abs));
    g.members.slice().sort((x, y) => b[y.id] - b[x.id]).forEach(m => {
      const v = b[m.id] || 0;
      const w = Math.round(Math.abs(v) / max * 50);
      html += `<div class="bal">${avatar(m.name)}
        <div class="mid"><b>${esc(m.name)}</b><small>share ${fmt(spent[m.id] || 0, g.currency)}</small>
          <div class="bar" aria-hidden="true"><i style="background:var(${v >= 0 ? '--pos' : '--neg'});${v >= 0 ? `left:50%;width:${w}%` : `right:50%;width:${w}%`}"></i></div></div>
        <div class="num ${v > 0 ? 'pos' : v < 0 ? 'neg' : 'dim'}" style="text-align:right"><b>${v === 0 ? 'settled' : fmt(v, g.currency, true)}</b><small style="display:block;font-size:.72rem">${v > 0 ? 'gets back' : v < 0 ? 'owes' : ''}</small></div>
      </div>`;
    });
    html += '</div>';
    return html;
  }

  function peopleView(g, b, spent) {
    const { paid } = balances(g);
    let html = `<div class="section-h"><h2>People</h2><small>${g.members.length}</small></div><div class="card">`;
    g.members.forEach(m => {
      html += `<div class="member">${avatar(m.name)}
        <div class="mid"><b>${esc(m.name)}</b><small>${m.upi ? esc(m.upi) : 'no UPI ID'}</small></div>
        <div class="num" style="text-align:right;font-size:.85rem"><div>paid ${fmt(paid[m.id] || 0, g.currency)}</div><div class="dim">share ${fmt(spent[m.id] || 0, g.currency)}</div></div>
      </div>`;
    });
    html += `</div><div class="btn-row">
      <button class="btn" data-act="edit-group">Edit group & people</button>
      <button class="btn" data-act="share-link">Send group to a friend</button>
      <button class="btn" data-act="export-csv">Export CSV</button>
    </div>
    <p class="explain">“Send group” makes a link that contains this group’s data, so a friend can import a copy into their own Hisaab. No server involved — the data rides inside the link.</p>`;
    return html;
  }

  // ---------- menu ----------
  let deferredInstall = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; });
  function openMenu() {
    const g = group();
    const items = g ? [
      ['edit-group', 'Edit group & people'], ['share-summary', 'Share summary text'], ['share-link', 'Send group to a friend'],
      ['export-csv', 'Export this group (CSV)'], '-', ['export-all', 'Back up everything (JSON)'], ['import', 'Import backup (JSON)'],
      '-', ['delete-group', 'Delete group', 'danger']
    ] : [
      ['new-group', 'New group'], ['demo', 'Add sample trip'], '-', ['export-all', 'Back up everything (JSON)'], ['import', 'Import backup (JSON)']
    ];
    if (deferredInstall) items.push('-', ['install', 'Install app']);
    const menu = $('#menu');
    menu.innerHTML = items.map(it => it === '-' ? '<hr>' : `<button role="menuitem" data-act="${it[0]}" class="${it[2] || ''}">${it[1]}</button>`).join('');
    menu.hidden = false;
    $('#menuBtn').setAttribute('aria-expanded', 'true');
    menu.querySelector('button').focus();
  }
  function closeMenu() { $('#menu').hidden = true; $('#menuBtn').setAttribute('aria-expanded', 'false'); }
  $('#menuBtn').onclick = e => { e.stopPropagation(); $('#menu').hidden ? openMenu() : closeMenu(); };
  document.addEventListener('click', e => { if (!e.target.closest('#menu')) closeMenu(); });
  $('#menu').addEventListener('keydown', e => {
    const btns = [...$('#menu').querySelectorAll('button')];
    const i = btns.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length].focus(); }
    if (e.key === 'Escape') { closeMenu(); $('#menuBtn').focus(); }
  });
  $('#backBtn').onclick = () => go('home');
  $('#fab').onclick = () => group() ? openExpense() : openGroup();

  // ---------- delegated actions ----------
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-act],[data-open],[data-tab],[data-exp],[data-settle],[data-close]');
    if (!t) return;
    if (t.dataset.close !== undefined) { t.closest('dialog').close(); return; }
    if (t.dataset.open) return go('group', t.dataset.open);
    if (t.dataset.tab) return go('group', route.gid, t.dataset.tab);
    if (t.dataset.exp) return openExpense(t.dataset.exp);
    if (t.dataset.settle) return openPay(+t.dataset.settle);
    e.preventDefault();
    act(t.dataset.act);
  });
  document.addEventListener('keydown', e => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (['input', 'select', 'textarea'].includes(tag) || document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'n' || e.key === 'a') { e.preventDefault(); $('#fab').hidden || $('#fab').click(); }
    if (e.key === 'Escape' && group()) go('home');
    if (group() && ['1', '2', '3'].includes(e.key)) go('group', route.gid, ['expenses', 'settle', 'people'][+e.key - 1]);
  });

  function act(a) {
    closeMenu();
    const g = group();
    switch (a) {
      case 'new-group': return openGroup();
      case 'edit-group': return openGroup(g);
      case 'demo': return addDemo();
      case 'add-exp': return openExpense();
      case 'share-summary': return shareText(summaryText(g), g.name);
      case 'share-link': return shareGroupLink(g);
      case 'export-csv': return download(`${slug(g.name)}-hisaab.csv`, toCsv(g), 'text/csv');
      case 'export-all': return download(`hisaab-backup-${today()}.json`, JSON.stringify(state, null, 2), 'application/json');
      case 'import': return $('#fileIn').click();
      case 'install': if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; } return;
      case 'delete-group': {
        if (!confirm(`Delete “${g.name}” and all its expenses? This can't be undone.`)) return;
        state.groups = state.groups.filter(x => x.id !== g.id); save(); go('home'); toast('Group deleted');
      }
    }
  }

  // ---------- group dialog ----------
  let editingGroup = null;
  function memberRow(m = {}) {
    const d = document.createElement('div');
    d.className = 'member-row';
    d.dataset.id = m.id || '';
    d.innerHTML = `<input class="name-in" placeholder="Name" maxlength="24" aria-label="Name" value="${esc(m.name || '')}" autocomplete="off">
      <input class="upi-in" placeholder="name@upi (optional)" aria-label="UPI ID" value="${esc(m.upi || '')}" autocomplete="off" autocapitalize="off" spellcheck="false">
      <button type="button" class="icon-btn" aria-label="Remove person"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
    d.querySelector('button').onclick = () => {
      if (editingGroup && d.dataset.id && editingGroup.expenses.some(e => e.paidBy === d.dataset.id || e.to === d.dataset.id || (e.split && e.split.parts[d.dataset.id] > 0))) {
        $('#groupErr').textContent = 'This person is part of some expenses. Edit or delete those first.';
        return;
      }
      d.remove();
    };
    return d;
  }
  function openGroup(g = null) {
    editingGroup = g;
    const f = $('#groupForm');
    f.reset();
    $('#groupErr').textContent = '';
    $('#groupDlgTitle').textContent = g ? 'Edit group' : 'New group';
    const rows = $('#memberRows');
    rows.innerHTML = '';
    if (g) {
      f.name.value = g.name; f.emoji.value = g.emoji; f.currency.value = g.currency;
      g.members.forEach(m => rows.appendChild(memberRow(m)));
    } else {
      rows.appendChild(memberRow({ name: 'Me' })); rows.appendChild(memberRow()); rows.appendChild(memberRow());
    }
    $('#groupDlg').showModal();
    f.name.focus();
  }
  $('#addMemberRow').onclick = () => { const r = memberRow(); $('#memberRows').appendChild(r); r.querySelector('input').focus(); };
  $('#groupForm').addEventListener('submit', e => {
    if (e.submitter && e.submitter.value !== 'save') return;
    e.preventDefault();
    const f = e.target, err = $('#groupErr');
    const name = f.name.value.trim();
    const members = [];
    const seen = new Set();
    for (const r of $('#memberRows').children) {
      const n = r.querySelector('.name-in').value.trim();
      const upi = r.querySelector('.upi-in').value.trim();
      if (!n) { if (r.dataset.id) { err.textContent = 'Names can’t be empty.'; return; } continue; }
      if (seen.has(n.toLowerCase())) { err.textContent = `“${n}” is listed twice — give each person a unique name.`; return; }
      if (upi && !validUpi(upi)) { err.textContent = `“${upi}” doesn’t look like a UPI ID (e.g. priya@okaxis).`; return; }
      seen.add(n.toLowerCase());
      members.push({ id: r.dataset.id || uid(), name: n, upi });
    }
    if (!name) { err.textContent = 'Give the group a name.'; return; }
    if (members.length < 2) { err.textContent = 'Add at least two people.'; return; }
    if (editingGroup) {
      Object.assign(editingGroup, { name, emoji: f.emoji.value, currency: f.currency.value, members, updated: Date.now() });
      save(); $('#groupDlg').close(); render(); toast('Group updated');
    } else {
      const g = { id: uid(), name, emoji: f.emoji.value, currency: f.currency.value, members, expenses: [], created: Date.now(), updated: Date.now() };
      state.groups.push(g); save(); $('#groupDlg').close(); go('group', g.id); toast('Group created — add your first expense');
    }
  });

  // ---------- expense dialog ----------
  let editingExp = null;
  function openExpense(id = null) {
    const g = group();
    if (!g) return;
    const e = id ? g.expenses.find(x => x.id === id) : null;
    if (e && e.kind === 'payment') {
      if (confirm(`Delete this settlement (${member(g, e.paidBy).name} → ${member(g, e.to).name}, ${fmt(e.amount, g.currency)})?`)) deleteExp(g, e);
      return;
    }
    editingExp = e;
    const f = $('#expForm');
    f.reset();
    $('#expErr').textContent = '';
    $('#expDlgTitle').textContent = e ? 'Edit expense' : 'Add expense';
    $('#delExp').hidden = !e;
    $('#paidBy').innerHTML = g.members.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
    if (e) {
      f.desc.value = e.desc; f.amount.value = toInput(e.amount); f.date.value = e.date; f.cat.value = e.cat || '🧾';
      f.paidBy.value = e.paidBy;
      f.querySelector(`[name=mode][value=${e.split.mode}]`).checked = true;
    } else {
      f.date.value = today();
      f.paidBy.value = g.lastPayer && g.members.some(m => m.id === g.lastPayer) ? g.lastPayer : g.members[0].id;
    }
    buildSplitRows(g, e);
    $('#expDlg').showModal();
    f.desc.focus();
  }
  function splitMode() { return $('#expForm').querySelector('[name=mode]:checked').value; }
  // ---------- itemised bill editor ----------
  let itemsDraft = null;
  const newItem = (w = []) => ({ n: '', p: 0, w, raw: '' });
  function initItems(g, e) {
    const f = $('#expForm');
    if (e && e.split.mode === 'items') {
      itemsDraft = JSON.parse(JSON.stringify({ items: e.split.items, svc: e.split.svc, tax: e.split.tax, tip: e.split.tip, disc: e.split.disc }));
      itemsDraft.items.forEach(it => it.raw = it.p ? toInput(it.p) : '');
    } else {
      // Start from whatever amount was already typed, as one shared item.
      const a = parseAmount(f.amount.value);
      const first = newItem(g.members.map(m => m.id));
      if (Number.isFinite(a) && a > 0) { first.p = a; first.raw = toInput(a); first.n = f.desc.value.trim(); }
      itemsDraft = { items: [first, newItem()], svc: 0, tax: 0, tip: 0, disc: 0 };
    }
  }
  function renderItems(g) {
    const d = itemsDraft, cur = SYM[g.currency] || g.currency + ' ';
    const chips = (it, i) => g.members.map(m => {
      const on = it.w.includes(m.id);
      return `<button type="button" class="chip-m${on ? ' on' : ''}" data-item="${i}" data-who="${m.id}" aria-pressed="${on}">${esc(m.name)}</button>`;
    }).join('');
    $('#splitRows').innerHTML = `<div class="items">
      ${d.items.map((it, i) => `<div class="item-row">
        <div class="item-top">
          <input class="it-name" data-i="${i}" placeholder="Item ${i + 1}, e.g. Paneer tikka" maxlength="40" value="${esc(it.n)}" aria-label="Item ${i + 1} name" autocomplete="off">
          <input class="it-price num" data-i="${i}" inputmode="decimal" placeholder="${esc(cur.trim())} 0" value="${esc(it.raw)}" aria-label="Item ${i + 1} price">
          <button type="button" class="icon-btn" data-delitem="${i}" aria-label="Remove item ${i + 1}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        </div>
        <div class="chips" role="group" aria-label="Who had item ${i + 1}">
          <button type="button" class="chip-m all" data-allitem="${i}">${it.w.length === g.members.length ? 'Clear' : 'Everyone'}</button>${chips(it, i)}
          <span class="each num" data-each="${i}"></span>
        </div></div>`).join('')}
      <button type="button" class="btn small" data-additem>+ Add item</button>
      <div class="extras">
        <label>Service charge<span><input class="ex" data-ex="svc" inputmode="decimal" placeholder="0" value="${d.svc || ''}">%</span></label>
        <label>GST / tax<span><input class="ex" data-ex="tax" inputmode="decimal" placeholder="0" value="${d.tax || ''}">%</span></label>
        <label>Tip<span>${esc(cur.trim())}<input class="ex" data-ex="tip" inputmode="decimal" placeholder="0" value="${d.tip ? toInput(d.tip) : ''}"></span></label>
        <label>Discount<span>${esc(cur.trim())}<input class="ex" data-ex="disc" inputmode="decimal" placeholder="0" value="${d.disc ? toInput(d.disc) : ''}"></span></label>
      </div>
      <div class="bill" id="billSum" aria-live="polite"></div>
    </div>`;
    updateItems();
  }
  function readItemInputs() {
    const d = itemsDraft;
    document.querySelectorAll('#splitRows .it-name').forEach(i => { d.items[+i.dataset.i].n = i.value.trim(); });
    document.querySelectorAll('#splitRows .it-price').forEach(i => {
      const it = d.items[+i.dataset.i], v = parseAmount(i.value);
      it.raw = i.value; it.bad = i.value.trim() !== '' && !(Number.isFinite(v) && v >= 0); it.p = Number.isFinite(v) && v > 0 ? v : 0;
    });
    document.querySelectorAll('#splitRows .ex').forEach(i => {
      const k = i.dataset.ex;
      if (k === 'svc' || k === 'tax') { const v = parseFloat(i.value); d[k] = Number.isFinite(v) && v > 0 ? Math.min(v, 100) : 0; }
      else { const v = parseAmount(i.value); d[k] = Number.isFinite(v) && v > 0 ? v : 0; }
    });
  }
  function updateItems() {
    const g = group(), d = itemsDraft, f = $('#expForm');
    const c = itemsCalc(d, g.members.map(m => m.id));
    f.amount.value = c.total > 0 ? toInput(c.total) : '';
    d.items.forEach((it, i) => {
      const s = document.querySelector(`#splitRows [data-each="${i}"]`);
      if (s) s.textContent = it.p > 0 && it.w.length > 1 ? `${fmt(Math.round(it.p / it.w.length), g.currency)} each` : '';
    });
    const line = (l, v, cls = '') => `<div class="${cls}"><span>${l}</span><b class="num">${v}</b></div>`;
    let html = line('Items subtotal', fmt(c.sub, g.currency));
    if (c.svc) html += line(`Service charge ${d.svc}%`, fmt(c.svc, g.currency));
    if (c.tax) html += line(`GST / tax ${d.tax}%`, fmt(c.tax, g.currency));
    if (c.tip) html += line('Tip', fmt(c.tip, g.currency));
    if (c.disc) html += line('Discount', '−' + fmt(c.disc, g.currency));
    html += line('Bill total', fmt(Math.max(c.total, 0), g.currency), 'tot');
    if (!c.problems.length) {
      html += '<div class="per"><span>Each person pays</span></div>' + g.members.filter(m => c.parts[m.id]).map(m =>
        `<div class="pp">${avatar(m.name)}<span>${esc(m.name)}</span><small class="dim num">items ${fmt(c.base[m.id] || 0, g.currency)}</small><b class="num">${fmt(c.parts[m.id], g.currency)}</b></div>`).join('');
    }
    $('#billSum').innerHTML = html;
    const st = $('#splitStatus');
    st.classList.toggle('bad', !!c.problems.length);
    st.textContent = c.problems.length ? c.problems[0] : `✓ Bill adds up — ${fmt(c.total, g.currency)} across ${Object.keys(c.parts).length} people`;
    return c;
  }
  $('#splitRows').addEventListener('click', ev => {
    if (splitMode() !== 'items') return;
    const t = ev.target.closest('[data-who],[data-allitem],[data-delitem],[data-additem]');
    if (!t) return;
    readItemInputs();
    const d = itemsDraft, g = group();
    if (t.dataset.who) {
      const it = d.items[+t.dataset.item], id = t.dataset.who;
      it.w = it.w.includes(id) ? it.w.filter(x => x !== id) : [...it.w, id];
    } else if (t.dataset.allitem !== undefined) {
      const it = d.items[+t.dataset.allitem];
      it.w = it.w.length === g.members.length ? [] : g.members.map(m => m.id);
    } else if (t.dataset.delitem !== undefined) {
      d.items.splice(+t.dataset.delitem, 1);
      if (!d.items.length) d.items.push(newItem());
    } else if (t.dataset.additem !== undefined) {
      d.items.push(newItem());
    }
    renderItems(g);
    if (t.dataset.additem !== undefined) { const ins = document.querySelectorAll('#splitRows .it-name'); ins[ins.length - 1].focus(); }
  });

  function buildSplitRows(g, e) {
    const mode = splitMode();
    const f = $('#expForm');
    f.amount.readOnly = mode === 'items';
    f.amount.classList.toggle('locked', mode === 'items');
    $('#expDlg').classList.toggle('wide', mode === 'items');
    if (mode === 'items') { initItems(g, e); renderItems(g); return; }
    const parts = e && e.split.mode === mode ? e.split.parts : null;
    // Default % split: equal, with the rounding remainder on the last person so it totals exactly 100.
    const n = g.members.length, base = Math.floor(10000 / n) / 100;
    const defPct = i => i === n - 1 ? +(100 - base * (n - 1)).toFixed(2) : base;
    $('#splitRows').innerHTML = g.members.map((m, i) => {
      const p = parts ? (parts[m.id] || 0) : null;
      const on = parts ? p > 0 : true;
      if (mode === 'percent') {
        const v = parts ? (p ? +p.toFixed(2) : '') : defPct(i);
        return `<div class="split-row" data-id="${m.id}"><label class="who" for="p-${m.id}">${avatar(m.name)}<span>${esc(m.name)}</span></label>
          <span style="display:flex;align-items:center;gap:4px"><input class="val" id="p-${m.id}" type="number" min="0" max="100" step="0.01" inputmode="decimal" placeholder="0" value="${v}" aria-label="${esc(m.name)}'s percentage" style="width:78px">%</span>
          <span class="share num" data-share></span></div>`;
      }
      if (mode === 'exact') {
        return `<div class="split-row" data-id="${m.id}"><label class="who" for="x-${m.id}">${avatar(m.name)}<span>${esc(m.name)}</span></label>
          <input class="val" id="x-${m.id}" inputmode="decimal" placeholder="0" value="${p ? toInput(p) : ''}" aria-label="${esc(m.name)}'s amount"></div>`;
      }
      return `<div class="split-row" data-id="${m.id}"><label class="who"><input type="checkbox" ${on ? 'checked' : ''}>${avatar(m.name)}<span>${esc(m.name)}</span></label>
        ${mode === 'shares' ? `<input class="val" type="number" min="0" step="0.5" value="${p || 1}" aria-label="${esc(m.name)}'s shares" style="width:70px">` : ''}
        <span class="share num" data-share></span></div>`;
    }).join('');
    updateSplit();
  }
  function readSplit() {
    const mode = splitMode();
    if (mode === 'items') {
      readItemInputs();
      const d = itemsDraft, c = itemsCalc(d, group().members.map(m => m.id));
      return { mode, parts: c.parts, items: d.items.filter(it => it.p > 0 || it.n).map(it => ({ n: it.n, p: it.p, w: it.w.slice() })),
        svc: d.svc, tax: d.tax, tip: d.tip, disc: d.disc, calc: c };
    }
    const parts = {};
    for (const r of $('#splitRows').children) {
      const id = r.dataset.id;
      if (mode === 'exact') { const v = parseAmount(r.querySelector('.val').value); parts[id] = Number.isFinite(v) && v > 0 ? v : 0; }
      else if (mode === 'percent') { const v = parseFloat(r.querySelector('.val').value); parts[id] = Number.isFinite(v) && v > 0 ? v : 0; }
      else {
        const on = r.querySelector('input[type=checkbox]').checked;
        const val = mode === 'shares' ? parseFloat(r.querySelector('.val').value) || 0 : 1;
        parts[id] = on ? val : 0;
      }
    }
    return { mode, parts };
  }
  function updateSplit() {
    if (splitMode() === 'items') { readItemInputs(); updateItems(); return; }
    const g = group();
    const amount = parseAmount($('#expForm').amount.value);
    const split = readSplit();
    const st = $('#splitStatus');
    st.classList.remove('bad');
    if (split.mode === 'exact') {
      const sum = Object.values(split.parts).reduce((a, v) => a + v, 0);
      if (!Number.isFinite(amount)) st.textContent = `Assigned ${fmt(sum, g.currency)}`;
      else {
        const left = amount - sum;
        st.textContent = left === 0 ? '✓ Adds up exactly' : left > 0 ? `${fmt(left, g.currency)} left to assign` : `${fmt(-left, g.currency)} over the total`;
        if (left !== 0) st.classList.add('bad');
      }
      return;
    }
    const n = Object.values(split.parts).filter(v => v > 0).length;
    const sh = Number.isFinite(amount) && amount > 0 ? shares({ amount, split }) : {};
    for (const r of $('#splitRows').children) {
      const s = r.querySelector('[data-share]');
      s.textContent = sh[r.dataset.id] ? fmt(sh[r.dataset.id], g.currency) : '—';
    }
    if (!n) { st.textContent = 'Pick at least one person'; st.classList.add('bad'); return; }
    if (split.mode === 'percent') {
      const total = pctTotal(split);
      const left = +(100 - total).toFixed(2);
      if (Math.abs(left) < 0.005) st.textContent = '✓ Adds up to 100%';
      else { st.textContent = left > 0 ? `${left}% left to assign (total ${+total.toFixed(2)}%)` : `${-left}% over — total is ${+total.toFixed(2)}%, must be 100%`; st.classList.add('bad'); }
      return;
    }
    if (split.mode === 'shares') {
      const W = Object.values(split.parts).reduce((a, v) => a + v, 0);
      st.textContent = `${n} ${n === 1 ? 'person' : 'people'} · ${+W.toFixed(2)} shares total` +
        (Number.isFinite(amount) && amount > 0 ? ` · 1 share = ${fmt(Math.round(amount / W), g.currency)}` : '') +
        ' — shares are ratios, not %. Use "By %" for percentages.';
      return;
    }
    st.textContent = `Split between ${n} ${n === 1 ? 'person' : 'people'}`;
  }
  const pctTotal = split => Object.values(split.parts).reduce((a, v) => a + v, 0);
  $('#expForm').addEventListener('input', e => {
    if (e.target.name === 'mode') return;
    updateSplit();
  });
  $('#expForm').addEventListener('change', e => { if (e.target.name === 'mode') buildSplitRows(group(), editingExp); });
  $('#expForm').amount.addEventListener('blur', e => {
    const v = parseAmount(e.target.value);
    if (/[+\-*x×]/i.test(e.target.value.slice(1)) && Number.isFinite(v)) e.target.value = toInput(v);
  });
  $('#expForm').addEventListener('submit', ev => {
    if (ev.submitter && ev.submitter.value !== 'save') return;
    ev.preventDefault();
    const g = group(), f = ev.target, err = $('#expErr');
    let amount = parseAmount(f.amount.value);
    const desc = f.desc.value.trim();
    if (!desc) { err.textContent = 'Add a short description.'; return; }
    let itemSplit = null;
    if (splitMode() === 'items') {
      itemSplit = readSplit();
      if (itemSplit.calc.problems.length) { err.textContent = itemSplit.calc.problems[0] + '.'; return; }
      amount = itemSplit.calc.total;
      delete itemSplit.calc;
    }
    if (!Number.isFinite(amount) || amount <= 0) { err.textContent = 'Enter an amount greater than zero.'; return; }
    if (amount > 1e12) { err.textContent = 'That amount is too large.'; return; }
    const split = itemSplit || readSplit();
    const n = Object.values(split.parts).filter(v => v > 0).length;
    if (!n) { err.textContent = 'Pick at least one person to split with.'; return; }
    if (split.mode === 'exact' && Object.values(split.parts).reduce((a, v) => a + v, 0) !== amount) {
      err.textContent = 'Exact amounts must add up to the total.'; return;
    }
    if (split.mode === 'percent' && Math.abs(pctTotal(split) - 100) >= 0.005) {
      err.textContent = `Percentages must add up to 100% (now ${+pctTotal(split).toFixed(2)}%).`; return;
    }
    const data = { desc, amount, date: f.date.value || today(), cat: f.cat.value, paidBy: f.paidBy.value, split, kind: 'expense' };
    if (editingExp) Object.assign(editingExp, data);
    else g.expenses.push({ id: uid(), created: Date.now(), ...data });
    g.lastPayer = data.paidBy;
    g.updated = Date.now();
    save(); $('#expDlg').close(); render();
    toast(editingExp ? 'Expense updated' : `Added ${fmt(amount, g.currency)} · ${desc}`);
  });
  $('#delExp').onclick = () => { const g = group(); $('#expDlg').close(); deleteExp(g, editingExp); };
  function deleteExp(g, e) {
    const idx = g.expenses.indexOf(e);
    g.expenses.splice(idx, 1); g.updated = Date.now(); save(); render();
    undoStack = { g, e, idx };
    toast('Deleted', { label: 'Undo', fn: () => { undoStack.g.expenses.splice(undoStack.idx, 0, undoStack.e); save(); render(); } });
  }

  // ---------- pay dialog ----------
  let paying = null;
  function openPay(i) {
    const g = group();
    const st = settlements(balances(g).b);
    const s = st[i];
    if (!s) return;
    paying = s;
    const f = member(g, s.from), t = member(g, s.to);
    const note = `Hisaab: ${g.name}`;
    let body = `<div class="pay-head">${avatar(f.name)}<b>${esc(f.name)}</b><span class="dim">pays</span>${avatar(t.name)}<b>${esc(t.name)}</b></div>
      <div class="pay-amt num">${fmt(s.amount, g.currency)}</div>`;
    if (g.currency === 'INR' && t.upi) {
      const link = upiLink(t, s.amount, note);
      body += `<div class="qr" role="img" aria-label="UPI QR code to pay ${esc(t.name)}">${qrSvg(link)}</div>
        <p class="pay-note">Scan with any UPI app — or on ${esc(f.name)}'s phone, tap the button.</p>
        <div class="pay-btns">
          <a class="btn upi" href="${esc(link)}">Open UPI app</a>
          <button class="btn" type="button" data-copy="${esc(t.upi)}">Copy ${esc(t.upi)}</button>
          <button class="btn" type="button" data-req>Send request</button>
        </div>`;
    } else if (g.currency === 'INR') {
      body += `<div class="no-upi">No UPI ID saved for <b>${esc(t.name)}</b>. Add it under <b>Edit group</b> to get a one‑tap pay link and QR code — or settle in cash and mark it paid.</div>`;
    } else {
      body += `<div class="no-upi">Settle in cash or your usual payment app, then mark it as paid so balances stay right.</div>`;
    }
    $('#payBody').innerHTML = body;
    const c = $('#payBody [data-copy]');
    if (c) c.onclick = () => copy(c.dataset.copy, 'UPI ID copied');
    const r = $('#payBody [data-req]');
    if (r) r.onclick = () => shareText(`Hi ${f.name}, please send ${fmt(s.amount, g.currency)} to ${t.name} for “${g.name}”.\nUPI: ${t.upi}\nPay link: ${upiLink(t, s.amount, note)}`, 'Payment request');
    $('#markPaid').textContent = `Mark ${fmt(s.amount, g.currency)} as paid`;
    $('#payDlg').showModal();
  }
  $('#markPaid').onclick = () => {
    const g = group();
    if (!paying || !g) return;
    g.expenses.push({ id: uid(), kind: 'payment', paidBy: paying.from, to: paying.to, amount: paying.amount, date: today(), created: Date.now(), desc: 'Settlement' });
    g.updated = Date.now();
    save(); $('#payDlg').close(); render();
    toast(`Recorded: ${member(g, paying.from).name} → ${member(g, paying.to).name}`);
  };

  // ---------- share / export ----------
  function summaryText(g) {
    const { b } = balances(g);
    const st = settlements(b);
    const lines = [`${g.emoji} ${g.name} — Hisaab`, `Total spend: ${fmt(total(g), g.currency)} across ${g.expenses.filter(e => e.kind !== 'payment').length} expenses`, ''];
    if (!st.length) lines.push('Everyone is square 🎉');
    else {
      lines.push('To settle up:');
      st.forEach(s => {
        const t = member(g, s.to);
        lines.push(`• ${member(g, s.from).name} → ${t.name}: ${fmt(s.amount, g.currency)}${t.upi && g.currency === 'INR' ? ` (UPI: ${t.upi})` : ''}`);
      });
    }
    return lines.join('\n');
  }
  // Prefix cells that a spreadsheet would run as a formula (=, +, -, @) so exports are safe to open.
  function csvCell(v) { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
  function toCsv(g) {
    const head = ['Date', 'Description', 'Category', 'Type', 'Paid by', 'Paid to', 'Amount', ...g.members.map(m => `${m.name} share`)];
    const rows = g.expenses.slice().sort((a, b) => a.date.localeCompare(b.date)).map(e => {
      const sh = e.kind === 'payment' ? {} : shares(e);
      return [e.date, e.desc || 'Settlement', e.cat || '', e.kind, member(g, e.paidBy).name, e.kind === 'payment' ? member(g, e.to).name : '',
        (e.amount / 100).toFixed(2), ...g.members.map(m => sh[m.id] ? (sh[m.id] / 100).toFixed(2) : '')];
    });
    return [head, ...rows].map(r => r.map(csvCell).join(',')).join('\n');
  }
  const b64u = bytes => { let s = ''; bytes.forEach(c => s += String.fromCharCode(c)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64u = str => Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
  async function shareGroupLink(g) {
    const raw = new TextEncoder().encode(JSON.stringify({ hisaab: 1, group: g }));
    let code;
    if ('CompressionStream' in window) code = 'z' + b64u(await pipe(raw, new CompressionStream('deflate-raw')));
    else code = 'j' + b64u(raw);
    const url = location.href.split('#')[0] + '#share=' + code;
    shareText(`Here's our “${g.name}” expenses on Hisaab — open to import a copy:\n${url}`, g.name);
  }
  let pendingImport = null;
  async function handleShared(code) {
    try {
      let bytes = unb64u(code.slice(1));
      if (code[0] === 'z') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
      const data = JSON.parse(new TextDecoder().decode(bytes));
      if (!data || !data.group || !Array.isArray(data.group.members)) throw new Error('bad');
      pendingImport = sanitizeGroup(data.group);
      const exists = state.groups.some(x => x.id === pendingImport.id);
      $('#importBody').innerHTML = `<b>${esc(pendingImport.emoji)} ${esc(pendingImport.name)}</b> — ${pendingImport.members.length} people, ${pendingImport.expenses.length} entries.` +
        (exists ? '<br><br>You already have this group. Importing will <b>replace</b> your copy with this one.' : '');
      $('#importDlg').showModal();
    } catch (e) {
      toast('That share link looks broken or incomplete');
    }
    history.replaceState(null, '', location.pathname + location.search);
    route = { view: 'home', gid: null, tab: 'expenses' };
    render();
  }
  $('#importYes').onclick = () => {
    if (!pendingImport) return;
    state.groups = state.groups.filter(x => x.id !== pendingImport.id);
    state.groups.push(pendingImport); save();
    $('#importDlg').close(); go('group', pendingImport.id); toast('Group imported');
    pendingImport = null;
  };
  function sanitizeGroup(g) {
    const ids = new Set();
    const members = (g.members || []).filter(m => m && m.id && m.name).map(m => { ids.add(String(m.id)); return { id: String(m.id), name: String(m.name).slice(0, 24), upi: validUpi(String(m.upi || '')) ? String(m.upi) : '' }; });
    const expenses = (g.expenses || []).filter(e => e && Number.isInteger(e.amount) && e.amount > 0 && ids.has(String(e.paidBy))).map(e => {
      const out = { id: String(e.id || uid()), kind: e.kind === 'payment' ? 'payment' : 'expense', amount: e.amount, paidBy: String(e.paidBy),
        date: /^\d{4}-\d{2}-\d{2}$/.test(e.date) ? e.date : today(), created: +e.created || Date.now(), desc: String(e.desc || '').slice(0, 60), cat: String(e.cat || '🧾').slice(0, 8) };
      if (out.kind === 'payment') { if (!ids.has(String(e.to))) return null; out.to = String(e.to); }
      else {
        const mode = ['equal', 'percent', 'shares', 'exact', 'items'].includes(e.split && e.split.mode) ? e.split.mode : 'equal';
        const minorMode = mode === 'exact' || mode === 'items';
        const parts = {};
        for (const k in (e.split && e.split.parts) || {}) if (ids.has(k) && +e.split.parts[k] > 0) parts[k] = minorMode ? Math.round(+e.split.parts[k]) : +e.split.parts[k];
        if (!Object.keys(parts).length) return null;
        if (minorMode && Object.values(parts).reduce((a, v) => a + v, 0) !== out.amount) return null;
        out.split = { mode, parts };
        if (mode === 'items') {
          const s = e.split, num = (v, max) => Math.min(max, Math.max(0, +v || 0));
          out.split.items = (Array.isArray(s.items) ? s.items : []).slice(0, 100).map(it => ({
            n: String((it && it.n) || '').slice(0, 40), p: Math.round(num(it && it.p, 1e12)),
            w: (Array.isArray(it && it.w) ? it.w : []).map(String).filter(id => ids.has(id)) }));
          out.split.svc = num(s.svc, 100); out.split.tax = num(s.tax, 100);
          out.split.tip = Math.round(num(s.tip, 1e12)); out.split.disc = Math.round(num(s.disc, 1e12));
        }
      }
      return out;
    }).filter(Boolean);
    return { id: String(g.id || uid()), name: String(g.name || 'Imported group').slice(0, 40), emoji: String(g.emoji || '🧾').slice(0, 8),
      currency: SYM[g.currency] ? g.currency : 'INR', members, expenses, created: +g.created || Date.now(), updated: Date.now() };
  }
  $('#fileIn').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const groups = Array.isArray(data.groups) ? data.groups : data.group ? [data.group] : null;
      if (!groups) throw new Error('bad');
      let n = 0;
      for (const raw of groups) {
        const g = sanitizeGroup(raw);
        if (g.members.length < 2) continue;
        state.groups = state.groups.filter(x => x.id !== g.id);
        state.groups.push(g); n++;
      }
      save(); render(); toast(n ? `Imported ${n} group${n === 1 ? '' : 's'}` : 'No valid groups in that file');
    } catch { toast('Couldn’t read that file — is it a Hisaab backup?'); }
  });

  // ---------- demo ----------
  function addDemo() {
    const ids = ['a', 'b', 'c', 'd'].map(() => uid());
    const [a, b, c, d] = ids;
    const day = n => { const x = new Date(Date.now() - n * 864e5); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
    const eq = (...p) => ({ mode: 'equal', parts: Object.fromEntries(p.map(id => [id, 1])) });
    const ex = (desc, cat, amt, by, split, n) => ({ id: uid(), kind: 'expense', desc, cat, amount: amt * 100, paidBy: by, split, date: day(n), created: Date.now() - n * 1000 });
    const g = {
      id: uid(), name: 'Goa trip (sample)', emoji: '🏖️', currency: 'INR', created: Date.now(), updated: Date.now(),
      members: [{ id: a, name: 'Aarav', upi: 'aarav@okaxis' }, { id: b, name: 'Priya', upi: 'priya@oksbi' }, { id: c, name: 'Kabir', upi: '' }, { id: d, name: 'Meera', upi: 'meera@ybl' }],
      expenses: [
        ex('Villa booking — 2 nights', '🏨', 14400, a, eq(a, b, c, d), 3),
        ex('Scooter rentals', '🚕', 2400, c, { mode: 'shares', parts: { [a]: 1, [b]: 1, [c]: 2 } }, 2),
        ex('Dinner at the beach shack', '🍽️', 3860, b, eq(a, b, c, d), 2),
        ex('Groceries & water', '🛒', 1270, d, eq(a, b, c, d), 1),
        ex('Parasailing', '🎟️', 4500, a, { mode: 'exact', parts: { [a]: 150000, [d]: 150000, [b]: 150000 } }, 1),
        ex('Fuel', '⛽', 600, c, eq(a, c), 0),
      ],
    };
    // An itemised seafood dinner, to show the bill splitter.
    const bill = { items: [
      { n: 'Prawn curry', p: 65000, w: [a, b] }, { n: 'Fish thali', p: 42000, w: [c] },
      { n: 'Veg thali', p: 32000, w: [d] }, { n: 'Fresh lime sodas ×4', p: 36000, w: [a, b, c, d] }],
      svc: 5, tax: 5, tip: 10000, disc: 0 };
    const bc = itemsCalc(bill, ids);
    g.expenses.push(ex('Seafood dinner (itemised)', '🍽️', 0, a, { mode: 'items', parts: bc.parts, ...bill }, 0));
    g.expenses[g.expenses.length - 1].amount = bc.total;
    state.groups.push(g); save(); go('group', g.id, 'settle'); toast('Sample trip added — delete it anytime from the menu');
  }

  // ---------- boot ----------
  document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
  readRoute();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

  // expose pure helpers for tests
  window.__hisaab = { parseAmount, shares, balances, settlements, itemsCalc, upiLink, csvCell };
})();
