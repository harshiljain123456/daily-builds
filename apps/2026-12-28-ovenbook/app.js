/* Ovenbook — orders, costing & fair prices for home bakers. Local-first; all data in localStorage. */
(() => {
  'use strict';
  const KEY = 'ovenbook.v1';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const num = v => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
  const numOrNull = v => (String(v ?? '').trim() === '' ? null : num(v));
  const inr = (n, dp) => {
    n = r2(n);
    const d = dp ?? (Math.abs(n) < 100 && n % 1 !== 0 ? 2 : (n % 1 !== 0 ? 2 : 0));
    return (n < 0 ? '−₹' : '₹') + Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
  };
  const fmtQty = n => (Math.round(n * 100) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });

  // ---------- units ----------
  const UNITS = {
    g: { k: 'mass', f: 1, label: 'g' }, kg: { k: 'mass', f: 1000, label: 'kg' },
    ml: { k: 'vol', f: 1, label: 'ml' }, L: { k: 'vol', f: 1000, label: 'L' },
    tsp: { k: 'vol', f: 5, label: 'tsp' }, tbsp: { k: 'vol', f: 15, label: 'tbsp' }, cup: { k: 'vol', f: 240, label: 'cup' },
    pc: { k: 'count', f: 1, label: 'pc' }, dozen: { k: 'count', f: 12, label: 'dozen' },
  };
  const KIND_NAME = { mass: 'weight (g / kg)', vol: 'volume (ml / L / tsp / cup)', count: 'pieces' };
  const unitsFor = kind => Object.keys(UNITS).filter(u => UNITS[u].k === kind);
  const baseLabel = kind => (kind === 'mass' ? 'g' : kind === 'vol' ? 'ml' : 'pc');
  function niceAmount(base, kind) {
    if (kind === 'mass') return base >= 1000 ? `${fmtQty(base / 1000)} kg` : `${fmtQty(base)} g`;
    if (kind === 'vol') return base >= 1000 ? `${fmtQty(base / 1000)} L` : `${fmtQty(base)} ml`;
    return `${fmtQty(base)} pc`;
  }

  // ---------- date helpers (device local time) ----------
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => ymd(new Date());
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const dayDiff = (a, b) => Math.round((parseYmd(a) - parseYmd(b)) / 86400000);
  const prettyDate = s => parseYmd(s).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  const prettyTime = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'pm' : 'am'; return `${((h + 11) % 12) + 1}${m ? ':' + pad(m) : ''} ${ap}`; };
  const relDay = s => { const d = dayDiff(s, today()); return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d === -1 ? 'Yesterday' : null; };

  // ---------- state ----------
  const blank = () => ({
    v: 1,
    settings: { biz: '', upi: '', labourRate: 150, profitPct: 30, roundTo: 10, lang: 'en' },
    ingredients: [], recipes: [], orders: [],
  });
  let db = load();
  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY));
      if (raw && typeof raw === 'object') return normalise(raw);
    } catch {}
    return blank();
  }
  function normalise(raw) {
    const b = blank();
    const s = { ...b.settings, ...(raw.settings || {}) };
    return {
      v: 1, settings: s,
      ingredients: Array.isArray(raw.ingredients) ? raw.ingredients.filter(i => i && i.id && i.name && UNITS[i.packUnit]) : [],
      recipes: Array.isArray(raw.recipes) ? raw.recipes.filter(r => r && r.id && r.name).map(r => ({ items: [], ...r, items: Array.isArray(r.items) ? r.items : [] })) : [],
      orders: Array.isArray(raw.orders) ? raw.orders.filter(o => o && o.id && o.due).map(o => ({ lines: [], ...o, lines: Array.isArray(o.lines) ? o.lines : [] })) : [],
    };
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch { toast('Could not save — your browser storage may be full.'); }
  }

  // ---------- costing ----------
  const ingById = id => db.ingredients.find(i => i.id === id);
  const recById = id => db.recipes.find(r => r.id === id);
  const perBase = ing => { const u = UNITS[ing.packUnit]; const q = num(ing.packQty) * u.f; return q > 0 ? num(ing.packPrice) / q : 0; };
  function lineCost(item) {
    const ing = ingById(item.ingId); const u = UNITS[item.unit];
    if (!ing || !u) return { ok: false, why: 'missing' };
    if (UNITS[ing.packUnit].k !== u.k) return { ok: false, why: 'kind', ing };
    return { ok: true, cost: num(item.qty) * u.f * perBase(ing), base: num(item.qty) * u.f, kind: u.k, ing };
  }
  // Everything per ONE unit sold. Parts are rounded to paise so the breakdown visibly adds up.
  function costRecipe(r, overrides = {}) {
    const S = db.settings;
    const y = Math.max(num(r.yieldQty), 0) || 1;
    let ingBatch = 0, problems = 0;
    for (const it of r.items) { const c = lineCost(it); if (c.ok) ingBatch += c.cost; else if (it.ingId) problems++; }
    const ing = r2(ingBatch / y);
    const pack = r2(num(r.packaging));
    const over = r2(num(r.overhead) / y);
    const rate = overrides.labourRate ?? num(S.labourRate);
    const lab = r2((num(r.labourMins) / 60) * rate / y);
    const cost = r2(ing + pack + over + lab);
    const p = Math.min(Math.max(r.profitPct == null || r.profitPct === '' ? num(S.profitPct) : num(r.profitPct), 0), 90);
    const raw = p >= 100 ? cost : cost / (1 - p / 100);
    const step = Math.max(num(S.roundTo), 0) || 1;
    const price = cost > 0 ? Math.ceil(r2(raw) / step) * step : 0;
    const profit = r2(price - cost);
    const my = r.myPrice == null || r.myPrice === '' ? null : num(r.myPrice);
    return { y, ing, pack, over, lab, cost, p, raw: r2(raw), price, profit, my, problems, rate };
  }
  const markupFromMargin = p => (p >= 100 ? Infinity : (p / (100 - p)) * 100);
  const lineUnitCost = line => { const r = line.rid && recById(line.rid); return r ? costRecipe(r).cost : null; };

  // ---------- orders ----------
  const orderSub = o => r2(o.lines.reduce((s, l) => s + num(l.qty) * num(l.price), 0));
  const orderTotal = o => r2(orderSub(o) + num(o.delivery) - num(o.discount));
  const orderBal = o => (o.status === 'cancelled' ? 0 : r2(orderTotal(o) - num(o.paid)));
  const STATUS = {
    enquiry: { label: 'Enquiry', next: 'confirmed', nextLabel: 'Confirm' },
    confirmed: { label: 'Confirmed', next: 'ready', nextLabel: 'Mark ready' },
    ready: { label: 'Ready', next: 'delivered', nextLabel: 'Delivered' },
    delivered: { label: 'Delivered' }, cancelled: { label: 'Cancelled' },
  };
  const isOpen = o => o.status !== 'delivered' && o.status !== 'cancelled';
  function phoneDigits(p) {
    let d = String(p || '').replace(/\D/g, '');
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    if (d.length === 10) d = '91' + d;
    return d;
  }
  function phoneStatus(p) {
    const raw = String(p || '').replace(/\D/g, '');
    if (!raw) return { ok: true, msg: 'Optional: without it, WhatsApp opens and you pick the chat yourself.' };
    const d = phoneDigits(p);
    if (d.length < 11 || d.length > 15) return { ok: false, msg: `That's ${raw.length} digits. An Indian mobile has 10 (e.g. 98765 43210).` };
    return { ok: true, msg: `WhatsApp will open +${d}.` };
  }

  // ---------- UI basics ----------
  let tab = 'orders';
  let orderFilter = 'upcoming';
  let shopRange = 3, shopEnquiries = false;
  let shopTicks = new Set();
  let reportMonth = today().slice(0, 7);

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 2600);
  }
  function openDlg(d) { if (!d.open) d.showModal(); }
  $$('dialog').forEach(d => d.addEventListener('click', e => {
    if (e.target === d) d.close();
    if (e.target.closest('[data-close]')) d.close();
  }));
  let confirmFn = null;
  function confirmBox(title, text, yesLabel, fn) {
    $('#dlgConfirmTitle').textContent = title; $('#confirmText').textContent = text;
    $('#confirmYes').textContent = yesLabel || 'Yes, delete'; confirmFn = fn; openDlg($('#dlgConfirm'));
  }
  $('#confirmYes').addEventListener('click', () => { $('#dlgConfirm').close(); const f = confirmFn; confirmFn = null; f && f(); });

  function setTab(t) {
    tab = t;
    $$('.tabs button').forEach(b => { if (b.dataset.tab === t) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    $$('.view').forEach(v => { v.hidden = v.id !== 'view-' + t; });
    render();
    if (location.hash !== '#' + t) history.replaceState(null, '', '#' + t);
  }
  $$('.tabs button').forEach(b => b.addEventListener('click', () => { setTab(b.dataset.tab); window.scrollTo({ top: 0 }); }));

  function renderHeader() {
    const S = db.settings;
    $('#bizName').textContent = S.biz.trim() || 'Ovenbook';
    $('#bizSub').textContent = S.biz.trim() ? 'Ovenbook · orders & costing' : 'Orders · costing · fair prices';
    document.title = (S.biz.trim() ? S.biz.trim() + ' · ' : '') + 'Ovenbook — orders, costing & fair prices for home bakers';
  }

  function render() {
    renderHeader();
    if (tab === 'orders') renderOrders();
    else if (tab === 'shop') renderShop();
    else if (tab === 'recipes') renderRecipes();
    else if (tab === 'pantry') renderPantry();
    else renderMore();
  }

  const ICON_CAKE = `<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="10" y="30" width="44" height="24" rx="6" fill="var(--butter)"/><path d="M10 38c6 5 11 5 15 0s9-5 14 0 10 5 15 0" fill="none" stroke="var(--berry)" stroke-width="4"/><rect x="29" y="16" width="6" height="14" rx="2" fill="var(--berry)"/><path d="M32 6c3 4 3 7 0 9-3-2-3-5 0-9z" fill="var(--butter)"/></svg>`;

  // ---------- ORDERS VIEW ----------
  function renderOrders() {
    const v = $('#view-orders');
    const t = today();
    const all = db.orders;
    const open = all.filter(isOpen);
    const unpaid = all.filter(o => o.status !== 'cancelled' && orderBal(o) > 0.009);
    const week = all.filter(o => o.status !== 'cancelled' && dayDiff(o.due, t) >= 0 && dayDiff(o.due, t) < 7);
    const toCollect = unpaid.reduce((s, o) => s + orderBal(o), 0);
    const counts = { upcoming: open.length, unpaid: unpaid.length, delivered: all.filter(o => o.status === 'delivered').length, all: all.length };

    let head = `<div class="vh"><div><h2 id="h-orders">Orders</h2><p>${open.length ? `${open.length} to make` : 'Your order book'}${t ? ' · ' + prettyDate(t) : ''}</p></div>
      <button type="button" class="btn primary" data-act="new-order">+ New order</button></div>`;
    if (!all.length) {
      v.innerHTML = head + `<div class="empty">${ICON_CAKE}<h3>No orders yet</h3>
        <p>Add orders as they come in on WhatsApp or calls: who, what, when, and how much advance they've paid. Ovenbook keeps the balance and sends the confirmation.</p>
        <div class="btnrow"><button type="button" class="btn primary" data-act="new-order">+ Add your first order</button>
        <button type="button" class="btn" data-act="sample">Try with a sample bakery</button></div></div>`;
      return;
    }
    head += `<div class="strip">
      <div class="stat"><b>${week.length}</b><small>orders in the next 7 days</small></div>
      <div class="stat"><b>${inr(week.reduce((s, o) => s + orderTotal(o), 0))}</b><small>value of those orders</small></div>
      <div class="stat due"><b>${inr(toCollect)}</b><small>still to collect (${unpaid.length} order${unpaid.length === 1 ? '' : 's'})</small></div></div>`;
    head += `<div class="chips" role="group" aria-label="Show">${[['upcoming', 'To make'], ['unpaid', 'Balance due'], ['delivered', 'Delivered'], ['all', 'All']]
      .map(([k, l]) => `<button type="button" class="chip" data-filter="${k}" aria-pressed="${orderFilter === k}">${l}<span class="ct">${counts[k]}</span></button>`).join('')}</div>`;

    let list = orderFilter === 'upcoming' ? open : orderFilter === 'unpaid' ? unpaid : orderFilter === 'delivered' ? all.filter(o => o.status === 'delivered') : all.slice();
    const desc = orderFilter === 'delivered' || orderFilter === 'all';
    list.sort((a, b) => (a.due + (a.time || '99')).localeCompare(b.due + (b.time || '99')) * (desc ? -1 : 1));

    if (!list.length) {
      const msg = { upcoming: ['Nothing left to make', 'Every order is delivered or cancelled. Time for chai.'], unpaid: ['Everyone has paid', 'No balances pending. Lovely.'], delivered: ['Nothing delivered yet', 'Orders you mark “Delivered” show up here.'] }[orderFilter] || ['No orders', ''];
      v.innerHTML = head + `<div class="empty"><h3>${msg[0]}</h3><p>${msg[1]}</p></div>`;
      return;
    }
    // group by day
    const groups = []; let cur = null;
    for (const o of list) {
      const late = isOpen(o) && o.due < t;
      const key = late && !desc ? 'late' : o.due;
      if (!cur || cur.key !== key) { cur = { key, items: [], late: late && !desc, due: o.due }; groups.push(cur); }
      cur.items.push(o);
    }
    v.innerHTML = head + groups.map(g => {
      const title = g.late ? 'Overdue — past the date' : (relDay(g.due) ? `${relDay(g.due)} · ${prettyDate(g.due)}` : prettyDate(g.due));
      const tot = g.items.reduce((s, o) => s + (o.status === 'cancelled' ? 0 : orderTotal(o)), 0);
      return `<div class="day${g.late ? ' late' : ''}"><h3>${esc(title)}</h3><small>${g.items.length} order${g.items.length === 1 ? '' : 's'} · ${inr(tot)}</small></div>
        <div class="tickets">${g.items.map(ticket).join('')}</div>`;
    }).join('');
  }
  function ticket(o) {
    const st = STATUS[o.status] || STATUS.confirmed;
    const tot = orderTotal(o), bal = orderBal(o);
    const when = isOpen(o) && o.due < today() ? prettyDate(o.due) + (o.time ? ', ' + prettyTime(o.time) : '') : (o.time ? prettyTime(o.time) : '');
    return `<article class="ticket st-${o.status}" aria-label="Order for ${esc(o.customer)}">
      <div class="t-main">
        <div class="t-top"><span class="t-name">${esc(o.customer)}</span><span class="t-time">${esc(when)}</span></div>
        <ul class="t-items">${o.lines.map(l => `<li><span>${esc(fmtQty(num(l.qty)))} × ${esc(l.name || 'Item')}</span><span>${inr(num(l.qty) * num(l.price))}</span></li>`).join('')}</ul>
        ${o.notes ? `<div class="t-notes">“${esc(o.notes)}”</div>` : ''}
        <div class="t-money"><span class="pill">${st.label}</span><span>Total <b>${inr(tot)}</b></span>
          ${o.status === 'cancelled' ? '' : bal > 0.009 ? `<span class="bal">Balance ${inr(bal)}</span>` : bal < -0.009 ? `<span class="bal">Overpaid ${inr(-bal)}</span>` : `<span class="paidok">Paid in full ✓</span>`}</div>
      </div>
      <div class="t-actions">
        <button type="button" class="wa" data-act="share" data-id="${o.id}">WhatsApp</button>
        ${st.next ? `<button type="button" data-act="advance" data-id="${o.id}">${st.nextLabel}</button>` : ''}
        ${o.status !== 'cancelled' && bal > 0.009 ? `<button type="button" data-act="paid" data-id="${o.id}">Got ${inr(bal)}</button>` : ''}
        <button type="button" data-act="edit-order" data-id="${o.id}">Edit</button>
      </div></article>`;
  }

  // ---------- ORDER DIALOG ----------
  let editingOrder = null;
  function lineRow(l = {}) {
    const opts = db.recipes.map(r => `<option value="${r.id}"${l.rid === r.id ? ' selected' : ''}>${esc(r.name)}</option>`).join('');
    return `<div class="line" data-line>
      <label>Item<select data-f="rid"><option value="">${db.recipes.length ? '— Custom item (type below) —' : 'Custom item'}</option>${opts}</select>
        <input data-f="name" maxlength="60" placeholder="e.g. Rasmalai cake 1 kg" value="${esc(l.rid ? '' : l.name || '')}" ${l.rid ? 'hidden' : ''} aria-label="Custom item name"></label>
      <label>Qty<input data-f="qty" type="number" inputmode="decimal" min="0.01" step="any" value="${esc(l.qty ?? 1)}"></label>
      <label>Price each ₹<input data-f="price" type="number" inputmode="decimal" min="0" step="any" value="${esc(l.price ?? '')}" placeholder="0"></label>
      <button type="button" class="rm" data-rm aria-label="Remove item">×</button>
      <span class="lmsg ok" data-msg></span></div>`;
  }
  function openOrder(o) {
    editingOrder = o ? o.id : null;
    $('#dlgOrderTitle').textContent = o ? 'Edit order' : 'New order';
    $('#oCustomer').value = o?.customer || '';
    $('#oPhone').value = o?.phone || '';
    $('#oDate').value = o?.due || addDays(today(), 1);
    $('#oTime').value = o?.time || '';
    $('#oDelivery').value = o?.delivery || '';
    $('#oDiscount').value = o?.discount || '';
    $('#oPaid').value = o?.paid || '';
    $('#oStatus').value = o?.status || 'confirmed';
    $('#oPayMode').value = o?.payMode || 'UPI';
    $('#oNotes').value = o?.notes || '';
    $('#oLines').innerHTML = (o?.lines?.length ? o.lines : [{}]).map(lineRow).join('');
    $('#oDelete').hidden = !o;
    $('#oErr').textContent = '';
    $$('#orderForm [aria-invalid]').forEach(e => e.removeAttribute('aria-invalid'));
    updateOrderLive();
    openDlg($('#dlgOrder'));
    setTimeout(() => (o ? null : $('#oCustomer').focus()), 30);
  }
  function readLines() {
    return $$('#oLines [data-line]').map(row => {
      const rid = $('[data-f=rid]', row).value;
      const r = rid && recById(rid);
      return { rid: r ? rid : '', name: r ? r.name : $('[data-f=name]', row).value.trim(), qty: num($('[data-f=qty]', row).value), price: num($('[data-f=price]', row).value), _row: row };
    });
  }
  function updateOrderLive() {
    const lines = readLines();
    lines.forEach(l => {
      const msg = $('[data-msg]', l._row);
      if (l.rid) {
        const c = costRecipe(recById(l.rid));
        if (l.price > 0 && c.cost > 0) {
          const pr = l.price - c.cost;
          msg.className = 'lmsg ' + (pr < 0 ? 'warn' : 'ok');
          msg.textContent = pr < 0 ? `Below your cost of ${inr(c.cost)} — you lose ${inr(-pr)} on each.` : `Your cost ${inr(c.cost)} each · you keep ${inr(pr)} each`;
        } else if (c.cost > 0) { msg.className = 'lmsg ok'; msg.textContent = `Suggested price ${inr(c.price)} · cost ${inr(c.cost)}`; }
        else msg.textContent = '';
      } else msg.textContent = '';
    });
    const sub = r2(lines.reduce((s, l) => s + l.qty * l.price, 0));
    const del = num($('#oDelivery').value), dis = num($('#oDiscount').value), paid = num($('#oPaid').value);
    const tot = r2(sub + del - dis), bal = r2(tot - paid);
    const ph = phoneStatus($('#oPhone').value);
    $('#oPhoneHint').textContent = ph.msg; $('#oPhoneHint').style.color = ph.ok ? '' : 'var(--bad)';
    $('#oTotals').innerHTML = `
      <div><span>Items</span><span>${inr(sub)}</span></div>
      ${del ? `<div><span>+ Delivery</span><span>${inr(del)}</span></div>` : ''}
      ${dis ? `<div><span>− Discount</span><span>${inr(dis)}</span></div>` : ''}
      <div class="big"><span>Order total</span><span>${inr(tot)}</span></div>
      <div><span>− Advance received</span><span>${inr(paid)}</span></div>
      <div class="big"><span>${bal < -0.009 ? 'Overpaid — refund' : 'Balance to collect'}</span><span class="${bal < -0.009 ? 'bad' : ''}">${inr(Math.abs(bal))}</span></div>
      ${dis > sub + del ? `<div class="bad">The discount is more than the order value.</div>` : ''}`;
  }
  $('#oLines').addEventListener('input', updateOrderLive);
  $('#oLines').addEventListener('change', e => {
    const sel = e.target.closest('[data-f=rid]');
    if (sel) {
      const row = sel.closest('[data-line]'); const r = recById(sel.value);
      $('[data-f=name]', row).hidden = !!r;
      if (r) { const c = costRecipe(r); $('[data-f=price]', row).value = c.my ?? (c.price || ''); }
      else $('[data-f=name]', row).focus();
    }
    updateOrderLive();
  });
  $('#oLines').addEventListener('click', e => {
    if (e.target.closest('[data-rm]')) {
      const rows = $$('#oLines [data-line]');
      if (rows.length > 1) e.target.closest('[data-line]').remove();
      else { $('#oLines').innerHTML = lineRow({}); }
      updateOrderLive();
    }
  });
  $('#oAddLine').addEventListener('click', () => { $('#oLines').insertAdjacentHTML('beforeend', lineRow({})); updateOrderLive(); $$('#oLines [data-f=rid]').pop().focus(); });
  ['#oDelivery', '#oDiscount', '#oPaid', '#oPhone'].forEach(s => $(s).addEventListener('input', updateOrderLive));
  $('#orderForm').addEventListener('submit', e => {
    e.preventDefault();
    const err = m => { $('#oErr').textContent = m; return false; };
    $$('#orderForm [aria-invalid]').forEach(x => x.removeAttribute('aria-invalid'));
    const customer = $('#oCustomer').value.trim();
    if (!customer) { $('#oCustomer').setAttribute('aria-invalid', 'true'); $('#oCustomer').focus(); return err('Add the customer’s name.'); }
    if (!$('#oDate').value) { $('#oDate').setAttribute('aria-invalid', 'true'); return err('Pick the date they need it.'); }
    if (!phoneStatus($('#oPhone').value).ok) { $('#oPhone').setAttribute('aria-invalid', 'true'); return err('Check the WhatsApp number, or leave it empty.'); }
    const lines = readLines().filter(l => l.rid || l.name || l.price);
    for (const l of lines) {
      if (!l.rid && !l.name) { $('[data-f=name]', l._row).setAttribute('aria-invalid', 'true'); return err('Give each custom item a name.'); }
      if (!(l.qty > 0)) { $('[data-f=qty]', l._row).setAttribute('aria-invalid', 'true'); return err('Quantity must be more than 0.'); }
      if (l.price < 0) return err('Prices can’t be negative.');
    }
    if (!lines.length) return err('Add at least one item.');
    const sub = lines.reduce((s, l) => s + l.qty * l.price, 0);
    if (num($('#oDiscount').value) > sub + num($('#oDelivery').value)) return err('The discount is more than the order value. Enter it in rupees, not %.');
    if (num($('#oPaid').value) < 0 || num($('#oDelivery').value) < 0 || num($('#oDiscount').value) < 0) return err('Amounts can’t be negative.');
    const data = {
      customer, phone: $('#oPhone').value.trim(), due: $('#oDate').value, time: $('#oTime').value,
      lines: lines.map(({ rid, name, qty, price }) => ({ rid, name, qty: r2(qty), price: r2(price) })),
      delivery: r2(num($('#oDelivery').value)), discount: r2(num($('#oDiscount').value)), paid: r2(num($('#oPaid').value)),
      status: $('#oStatus').value, payMode: $('#oPayMode').value, notes: $('#oNotes').value.trim(),
    };
    if (editingOrder) Object.assign(db.orders.find(o => o.id === editingOrder), data);
    else db.orders.push({ id: uid(), created: new Date().toISOString(), ...data });
    save(); $('#dlgOrder').close();
    const wasNew = !editingOrder;
    if (orderFilter === 'delivered' && data.status !== 'delivered') orderFilter = 'upcoming';
    render(); toast(wasNew ? 'Order saved' : 'Order updated');
  });
  $('#oDelete').addEventListener('click', () => {
    const o = db.orders.find(x => x.id === editingOrder); if (!o) return;
    confirmBox('Delete this order?', `${o.customer}’s order for ${prettyDate(o.due)} will be removed for good. To keep it in your records, mark it “Cancelled” instead.`, 'Yes, delete', () => {
      db.orders = db.orders.filter(x => x.id !== o.id); save(); $('#dlgOrder').close(); render(); toast('Order deleted');
    });
  });

  // ---------- SHARE / WHATSAPP ----------
  function upiLink(amount, note) {
    const S = db.settings; if (!S.upi.trim() || !(amount > 0)) return '';
    const enc = v => encodeURIComponent(v).replace(/%40/g, '@');
    return `upi://pay?pa=${enc(S.upi.trim())}&pn=${enc(S.biz.trim() || 'Home bakery')}&am=${r2(amount).toFixed(2)}&cu=INR&tn=${enc(note.slice(0, 50))}`;
  }
  function qrSvg(text) {
    if (typeof qrcode !== 'function' || !text) return '';
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }
  let shareKind = 'confirm';
  function orderMessage(o, kind) {
    const S = db.settings; const biz = S.biz.trim();
    const tot = orderTotal(o), bal = orderBal(o), first = o.customer.split(' ')[0];
    const when = `${parseYmd(o.due).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}${o.time ? ', ' + prettyTime(o.time) : ''}`;
    const items = o.lines.map(l => `• ${fmtQty(num(l.qty))} × ${l.name} — ${inr(num(l.qty) * num(l.price))}`).join('\n');
    const money = [
      num(o.delivery) ? `Delivery: ${inr(o.delivery)}` : '', num(o.discount) ? `Discount: −${inr(o.discount)}` : '',
      `*Total: ${inr(tot)}*`, num(o.paid) ? `Advance received: ${inr(o.paid)} ✅` : '',
      bal > 0.009 ? `*Balance: ${inr(bal)}*` : 'Fully paid — thank you! 🙏',
    ].filter(Boolean).join('\n');
    const pay = bal > 0.009 && S.upi.trim() ? `\nPay by UPI to: ${S.upi.trim()}` : '';
    if (kind === 'ready') return `Hi ${first}! Your order is ready 🎂\n\n${items}\n\n${bal > 0.009 ? `Balance due: *${inr(bal)}*${pay}` : 'Already paid in full — thank you!'}\n\nSee you ${relDay(o.due) === 'Today' ? 'today' : 'on ' + prettyDate(o.due)}${o.time ? ' at ' + prettyTime(o.time) : ''}.${biz ? `\n— ${biz}` : ''}`;
    if (kind === 'thanks') return `Hi ${first}, thank you for ordering${biz ? ' from ' + biz : ''}! 💛 Hope everyone loved it. A quick review or a photo would make my day. See you again soon!`;
    if (kind === 'remind') return `Hi ${first}, a gentle reminder about the balance of *${inr(bal)}* for your order on ${prettyDate(o.due)}.${pay}\n\nThank you! 🙏${biz ? `\n— ${biz}` : ''}`;
    return `Hi ${first}! Your order is confirmed ✅\n\n📅 ${when}\n${items}${o.notes ? `\n📝 ${o.notes}` : ''}\n\n${money}${pay}\n\nThank you for ordering${biz ? ' from ' + biz : ''}! 🎂`;
  }
  function openShare(o, kind) {
    const bal = orderBal(o);
    shareKind = kind || (o.status === 'delivered' ? (bal > 0.009 ? 'remind' : 'thanks') : o.status === 'ready' ? 'ready' : 'confirm');
    const msg = orderMessage(o, shareKind);
    const link = bal > 0.009 ? upiLink(bal, `${o.customer.split(' ')[0]} order ${o.due}`) : '';
    const kinds = [['confirm', 'Confirmation'], ['ready', 'Ready'], ['remind', 'Payment reminder'], ['thanks', 'Thank you']];
    $('#dlgShareTitle').textContent = `Message ${o.customer.split(' ')[0]}`;
    $('#shareBody').innerHTML = `
      <div class="seg" role="group" aria-label="Message type">${kinds.map(([k, l]) => `<button type="button" data-kind="${k}" aria-pressed="${k === shareKind}">${l}</button>`).join('')}</div>
      <div class="msg" id="shareMsg">${esc(msg)}</div>
      ${bal > 0.009 ? (link ? `<div class="qrwrap"><div class="qr" role="img" aria-label="UPI QR code for ${inr(bal)}">${qrSvg(link)}</div><p><b>Scan to pay ${inr(bal)}</b><br>Show this at pickup — any UPI app works.<br><span class="opt">${esc(db.settings.upi)}</span></p></div>`
        : `<p class="notice">Add your UPI ID under <b>Money → Your bakery</b> to put it in messages and show a pay QR.</p>`) : ''}`;
    const ph = phoneDigits(o.phone);
    const wa = `https://wa.me/${ph.length >= 11 ? ph : ''}?text=${encodeURIComponent(msg)}`;
    $('#shareFoot').innerHTML = `<button type="button" class="btn ghost" id="copyMsg">Copy text</button><span class="grow"></span>
      <a class="btn wa" href="${wa}" target="_blank" rel="noopener">Open WhatsApp${ph.length >= 11 ? '' : ' (pick chat)'}</a>`;
    $('#copyMsg').onclick = () => copy(msg);
    $$('#shareBody [data-kind]').forEach(b => b.onclick = () => openShare(o, b.dataset.kind));
    openDlg($('#dlgShare'));
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copied'); }
    catch {
      const ta = document.createElement('textarea'); ta.value = text; document.body.append(ta); ta.select();
      try { document.execCommand('copy'); toast('Copied'); } catch { toast('Copy failed — select the text and copy it'); }
      ta.remove();
    }
  }

  // ---------- SHOPPING VIEW ----------
  function shopData() {
    const t = today(), end = addDays(t, shopRange - 1);
    const orders = db.orders.filter(o => (o.status === 'confirmed' || (shopEnquiries && o.status === 'enquiry')) && o.due >= t && o.due <= end);
    const need = new Map(); const custom = []; const issues = new Set();
    for (const o of orders) for (const l of o.lines) {
      const r = l.rid && recById(l.rid);
      if (!r) { custom.push(`${fmtQty(num(l.qty))} × ${l.name} (${o.customer})`); continue; }
      const batches = num(l.qty) / (num(r.yieldQty) || 1);
      for (const it of r.items) {
        const c = lineCost(it);
        if (!c.ok) { if (it.ingId) issues.add(r.name); continue; }
        const cur = need.get(c.ing.id) || { ing: c.ing, base: 0, kind: c.kind };
        cur.base += c.base * batches; need.set(c.ing.id, cur);
      }
    }
    const rows = [...need.values()].map(n => {
      const packBase = num(n.ing.packQty) * UNITS[n.ing.packUnit].f;
      const packs = packBase > 0 ? Math.ceil(n.base / packBase - 1e-9) : 0;
      return { ...n, packBase, packs, useCost: r2(n.base * perBase(n.ing)), buyCost: r2(packs * num(n.ing.packPrice)) };
    }).sort((a, b) => a.ing.name.localeCompare(b.ing.name));
    return { orders, rows, custom, issues: [...issues], end };
  }
  function renderShop() {
    const v = $('#view-shop');
    const t = today();
    const d = shopData();
    const head = `<div class="vh"><div><h2 id="h-shop">Shopping list</h2><p>Everything you need for confirmed orders, added up from your recipes.</p></div></div>
      <div class="chips" role="group" aria-label="Orders due">${[[1, 'Today'], [2, 'Today + tomorrow'], [3, 'Next 3 days'], [7, 'Next 7 days']]
        .map(([k, l]) => `<button type="button" class="chip" data-range="${k}" aria-pressed="${shopRange === k}">${l}</button>`).join('')}
        <button type="button" class="chip" data-enq aria-pressed="${shopEnquiries}">${shopEnquiries ? '✓ ' : ''}Include enquiries</button></div>`;
    const span = shopRange === 1 ? prettyDate(t) : `${prettyDate(t)} – ${prettyDate(d.end)}`;
    if (!d.orders.length) {
      v.innerHTML = head + `<div class="empty">${ICON_CAKE}<h3>Nothing to buy for ${esc(span)}</h3>
        <p>${db.orders.length ? 'No confirmed orders are due in this range. Orders already marked “Ready” are left out, because they’re made.' : 'Add orders that use your priced items, and Ovenbook adds up every gram of maida, butter and cream you need.'}</p>
        <div class="btnrow">${db.orders.length ? '<button type="button" class="btn" data-range="7">Look at the next 7 days</button>' : '<button type="button" class="btn primary" data-act="new-order">+ New order</button>'}</div></div>`;
      return;
    }
    const totalUse = d.rows.reduce((s, r) => s + r.useCost, 0), totalBuy = d.rows.reduce((s, r) => s + r.buyCost, 0);
    v.innerHTML = head + `<p class="lede">For <b>${d.orders.length} order${d.orders.length === 1 ? '' : 's'}</b> due ${esc(span)}: ${esc([...new Set(d.orders.map(o => o.customer))].slice(0, 6).join(', '))}${d.orders.length > 6 ? '…' : ''}. Tick items as you buy or find them at home.</p>
      ${d.rows.length ? `<div class="card" style="padding:4px 10px 8px"><table class="tbl"><thead><tr><th scope="col"><span class="sr">Got it</span></th><th scope="col">Ingredient</th><th class="r" scope="col">You need</th><th class="r" scope="col">≈ Cost</th></tr></thead>
      <tbody>${d.rows.map(r => {
        const done = shopTicks.has(r.ing.id);
        return `<tr class="${done ? 'done' : ''}"><td><input type="checkbox" data-tick="${r.ing.id}" ${done ? 'checked' : ''} aria-label="Got ${esc(r.ing.name)}"></td>
        <td>${esc(r.ing.name)}</td><td class="r">${niceAmount(r.base, r.kind)}<br><span class="opt">buy ${r.packs} × ${fmtQty(num(r.ing.packQty))} ${UNITS[r.ing.packUnit].label}</span></td><td class="r">${inr(r.buyCost)}</td></tr>`;
      }).join('')}</tbody>
      <tfoot><tr><td></td><td colspan="2">If you buy every pack listed</td><td class="r">${inr(totalBuy)}</td></tr>
      <tr><td></td><td colspan="2" style="font-weight:400;color:var(--muted)">Value of what these orders actually use</td><td class="r" style="font-weight:400;color:var(--muted)">${inr(totalUse)}</td></tr></tfoot></table></div>` : ''}
      ${d.custom.length ? `<div class="card" style="margin-top:12px"><h3>Not in your recipes</h3><p>These custom items have no recipe, so their ingredients aren’t counted above:</p><ul>${d.custom.map(c => `<li>${esc(c)}</li>`).join('')}</ul></div>` : ''}
      ${d.issues.length ? `<p class="status warn" style="margin-top:10px">Some ingredients in ${esc(d.issues.join(', '))} have a unit mismatch and were skipped. Open the item in “Price it” to fix.</p>` : ''}
      <div class="btnrow" style="margin-top:14px"><a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(shopText(d))}">Send list on WhatsApp</a>
      <button type="button" class="btn" data-act="copy-shop">Copy list</button><button type="button" class="btn ghost" data-act="print">Print</button></div>`;
  }
  function shopText(d) {
    const lines = d.rows.filter(r => !shopTicks.has(r.ing.id)).map(r => `☐ ${r.ing.name} — ${niceAmount(r.base, r.kind)} (${r.packs} × ${fmtQty(num(r.ing.packQty))} ${UNITS[r.ing.packUnit].label})`);
    return `🛒 Shopping list${db.settings.biz.trim() ? ' · ' + db.settings.biz.trim() : ''}\n${lines.join('\n') || 'All ticked ✓'}${d.custom.length ? `\n\nAlso for: ${d.custom.join('; ')}` : ''}`;
  }

  // ---------- RECIPES ("Price it") VIEW ----------
  function renderRecipes() {
    const v = $('#view-recipes');
    const head = `<div class="vh"><div><h2 id="h-recipes">Price it</h2><p>What each item really costs you, and a fair price that pays you for your time.</p></div>
      <button type="button" class="btn primary" data-act="new-recipe">+ New item</button></div>`;
    if (!db.recipes.length) {
      v.innerHTML = head + `<div class="empty">${ICON_CAKE}<h3>Price your first cake</h3>
        <p>List the ingredients for one batch, plus the box, the gas and your time. Ovenbook works out the cost of each piece and the price to charge, so you stop guessing.</p>
        <div class="btnrow"><button type="button" class="btn primary" data-act="new-recipe">+ New item</button><button type="button" class="btn" data-act="sample">Try with a sample bakery</button></div>
        ${db.ingredients.length ? '' : '<p class="hint" style="margin-top:12px">Tip: it’s quickest to add your ingredients to the <b>Pantry</b> first.</p>'}</div>`;
      return;
    }
    v.innerHTML = head + `<div class="list">${db.recipes.slice().sort((a, b) => a.name.localeCompare(b.name)).map(r => {
      const c = costRecipe(r); const yu = r.yieldUnit || 'item';
      const parts = [['c-ing', c.ing], ['c-pack', c.pack], ['c-over', c.over], ['c-lab', c.lab], ['c-pro', c.profit]];
      const tot = c.price || 1;
      let warn = '';
      if (c.problems) warn = `⚠ ${c.problems} ingredient${c.problems > 1 ? 's' : ''} not costed (unit mismatch)`;
      else if (c.my != null && c.my < c.cost) warn = `⚠ You charge ${inr(c.my)}: that's ${inr(c.cost - c.my)} below your cost`;
      else if (c.my != null && c.my < c.price) warn = `You charge ${inr(c.my)}, so you keep ${inr(c.my - c.cost)} (${Math.round((c.my - c.cost) / c.my * 100)}% of the price)`;
      return `<button type="button" class="item" data-act="edit-recipe" data-id="${r.id}">
        <span class="i-top"><span class="i-name">${esc(r.name)}</span><span class="i-price">${inr(c.price)}</span></span>
        <span class="i-meta">per ${esc(singular(yu, 1))} · costs you ${inr(c.cost)} · ${c.p}% profit = ${inr(c.profit)}</span>
        <span class="bar" aria-hidden="true">${parts.map(([k, val]) => `<i class="${k}" style="width:${Math.max(0, val / tot * 100)}%"></i>`).join('')}</span>
        ${warn ? `<span class="i-warn"${warn.startsWith('⚠') ? '' : ' style="color:var(--muted)"'}>${esc(warn)}</span>` : ''}
      </button>`;
    }).join('')}</div>
    <div class="legend" style="margin-top:10px"><span style="--c:#c9874a">Ingredients</span><span style="--c:#8f6fd0">Packaging</span><span style="--c:#d9a520">Gas/electricity</span><span style="--c:#2f8ab0">Your time</span><span style="--c:var(--mint)">Profit</span></div>`;
  }
  const singular = (u, n) => (n === 1 && /s$/i.test(u) && !/ss$/i.test(u) ? u.replace(/s$/i, '') : u);

  let editingRecipe = null;
  function ingOptions(sel) {
    return db.ingredients.slice().sort((a, b) => a.name.localeCompare(b.name))
      .map(i => `<option value="${i.id}"${sel === i.id ? ' selected' : ''}>${esc(i.name)}</option>`).join('');
  }
  function unitOptions(kind, sel) {
    const list = kind ? unitsFor(kind) : Object.keys(UNITS);
    return list.map(u => `<option value="${u}"${sel === u ? ' selected' : ''}>${UNITS[u].label}</option>`).join('');
  }
  function rLineRow(it = {}) {
    const ing = it.ingId && ingById(it.ingId); const kind = ing ? UNITS[ing.packUnit].k : null;
    const unit = it.unit || (kind ? baseLabel(kind) : 'g');
    return `<div class="line ing" data-rline>
      <label>Ingredient<select data-f="ing"><option value="">${db.ingredients.length ? 'Choose…' : 'Pantry is empty'}</option>${ingOptions(it.ingId)}</select></label>
      <label>Amount<input data-f="qty" type="number" inputmode="decimal" min="0" step="any" value="${esc(it.qty ?? '')}" placeholder="250"></label>
      <label>Unit<select data-f="unit">${unitOptions(kind, unit)}</select></label>
      <button type="button" class="rm" data-rm aria-label="Remove ingredient">×</button>
      <span class="lmsg ok" data-msg></span></div>`;
  }
  function openRecipe(r, prefill) {
    editingRecipe = r ? r.id : null;
    const src = r || prefill || {};
    $('#dlgRecipeTitle').textContent = r ? 'Edit item' : 'New item';
    $('#rName').value = src.name || '';
    $('#rYield').value = src.yieldQty ?? 1;
    $('#rYieldUnit').value = src.yieldUnit ?? 'cake';
    $('#rPack').value = src.packaging ?? '';
    $('#rOver').value = src.overhead ?? '';
    $('#rMins').value = src.labourMins ?? '';
    $('#rProfit').value = src.profitPct ?? db.settings.profitPct;
    $('#rMyPrice').value = src.myPrice ?? '';
    $('#rLines').innerHTML = (src.items?.length ? src.items : [{}, {}]).map(rLineRow).join('');
    $('#rDelete').hidden = !r; $('#rDuplicate').hidden = !r;
    $('#rErr').textContent = '';
    updateRecipeLive();
    openDlg($('#dlgRecipe'));
    if (!r) setTimeout(() => $('#rName').focus(), 30);
  }
  function readRecipe() {
    const items = $$('#rLines [data-rline]').map(row => ({ ingId: $('[data-f=ing]', row).value, qty: numOrNull($('[data-f=qty]', row).value), unit: $('[data-f=unit]', row).value, _row: row }));
    return {
      name: $('#rName').value.trim(), yieldQty: num($('#rYield').value), yieldUnit: $('#rYieldUnit').value.trim() || 'item',
      packaging: num($('#rPack').value), overhead: num($('#rOver').value), labourMins: num($('#rMins').value),
      profitPct: numOrNull($('#rProfit').value), myPrice: numOrNull($('#rMyPrice').value), items,
    };
  }
  function updateRecipeLive() {
    const r = readRecipe();
    const yu = r.yieldUnit;
    $$('#dlgRecipe .yu').forEach(s => { s.textContent = singular(yu, 1); });
    r.items.forEach(it => {
      const msg = $('[data-msg]', it._row);
      if (!it.ingId) { msg.textContent = ''; return; }
      const c = lineCost({ ...it, qty: it.qty ?? 0 });
      if (!c.ok && c.why === 'kind') { msg.className = 'lmsg warn'; msg.textContent = `${c.ing.name} is priced by ${KIND_NAME[UNITS[c.ing.packUnit].k]}: pick a matching unit.`; }
      else if (c.ok) { msg.className = 'lmsg ok'; msg.textContent = it.qty ? `= ${inr(c.cost)}  (you pay ${inr(num(c.ing.packPrice))} for ${fmtQty(num(c.ing.packQty))} ${UNITS[c.ing.packUnit].label})` : ''; }
    });
    const S = db.settings;
    const mins = r.labourMins;
    $('#rLabourHint').innerHTML = mins ? `${fmtQty(mins / 60)} h at your rate of ${inr(S.labourRate)}/hour = <b>${inr(mins / 60 * num(S.labourRate))}</b> per batch. Change the rate under Money → Your bakery.`
      : `Include mixing, baking, cooling, decorating and packing. Your time is worth paying for (${inr(S.labourRate)}/hour now).`;
    const p = r.profitPct;
    const ph = $('#rProfitHint');
    if (p == null) { ph.textContent = `Blank uses your default of ${S.profitPct}%.`; ph.style.color = ''; }
    else if (p < 0 || p > 90) { ph.textContent = `Profit must be between 0% and 90% of the price. ${p > 90 ? 'Did you mean a markup? 100% markup on cost = 50% here.' : ''}`; ph.style.color = 'var(--bad)'; }
    else { ph.textContent = `${p}% of the price is profit, the same as a ${fmtQty(markupFromMargin(p))}% markup on your cost. E.g. a ₹1,000 cake leaves you ₹${fmtQty(p * 10)}.`; ph.style.color = ''; }
    $('#rYield').setAttribute('aria-invalid', r.yieldQty > 0 ? 'false' : 'true');

    const c = costRecipe({ ...r, items: r.items.filter(i => i.ingId && i.qty != null), profitPct: p != null && p >= 0 && p <= 90 ? p : null });
    const unit = singular(yu, 1);
    const rows = [['#c9874a', 'Ingredients', c.ing], ['#8f6fd0', 'Packaging', c.pack], ['#d9a520', 'Gas / electricity', c.over], ['#2f8ab0', 'Your time', c.lab]];
    let cmp = '';
    if (c.my != null && c.cost > 0) {
      const keep = r2(c.my - c.cost);
      cmp = `<div class="cmp ${keep < 0 ? 'low' : c.my >= c.price ? 'good' : ''}">You charge <b>${inr(c.my)}</b>: ${keep < 0 ? `you <b>lose ${inr(-keep)}</b> on every ${esc(unit)}.` : `you keep <b>${inr(keep)}</b> (${Math.round(keep / c.my * 100)}% of the price).`}${c.my < c.price && keep >= 0 ? ` Raising it to ${inr(c.price)} gets you your ${c.p}%.` : ''}</div>`;
    }
    $('#rMini').textContent = c.cost > 0 ? `${inr(c.price)} / ${unit}` : '';
    $('#rResult').innerHTML = c.cost > 0 ? `
      <h3>Charge at least</h3>
      <div><span class="bigprice">${inr(c.price)}</span> <span class="per">per ${esc(unit)}</span></div>
      <table><tbody>${rows.map(([col, l, val]) => `<tr><td><span class="dot" style="background:${col}"></span>${l}</td><td>${inr(val, 2)}</td></tr>`).join('')}
        <tr><td><b>Your cost</b></td><td><b>${inr(c.cost, 2)}</b></td></tr>
        <tr><td><span class="dot" style="background:var(--mint)"></span>Profit (${c.p}%${c.price !== c.raw ? ', rounded up' : ''})</td><td>${inr(c.profit, 2)}</td></tr>
        <tr class="sum"><td>Price</td><td>${inr(c.price, 2)}</td></tr></tbody></table>
      ${cmp}
      ${c.y !== 1 ? `<p class="note">One batch = ${fmtQty(c.y)} ${esc(yu)}: costs you ${inr(c.cost * c.y)}, sells for ${inr(c.price * c.y)}.</p>` : ''}
      ${c.price !== c.raw ? `<p class="note">Exact price ${inr(c.raw, 2)}, rounded up to the nearest ₹${db.settings.roundTo}.</p>` : ''}
      ${c.problems ? `<p class="note">⚠ ${c.problems} ingredient line has a unit mismatch and isn’t counted yet.</p>` : ''}`
      : `<h3>Your price appears here</h3><p class="note">Add ingredients with amounts, the box and your time. The cost and a fair price update as you type.</p>`;
  }
  $('#rLines').addEventListener('input', updateRecipeLive);
  $('#rLines').addEventListener('change', e => {
    const sel = e.target.closest('[data-f=ing]');
    if (sel) {
      const row = sel.closest('[data-rline]'); const ing = ingById(sel.value);
      if (ing) { const k = UNITS[ing.packUnit].k; const us = $('[data-f=unit]', row); const cur = us.value; us.innerHTML = unitOptions(k, UNITS[cur]?.k === k ? cur : (ing.packUnit === 'dozen' ? 'pc' : baseLabel(k))); }
    }
    updateRecipeLive();
  });
  $('#rLines').addEventListener('click', e => {
    if (e.target.closest('[data-rm]')) {
      if ($$('#rLines [data-rline]').length > 1) e.target.closest('[data-rline]').remove(); else $('#rLines').innerHTML = rLineRow({});
      updateRecipeLive();
    }
  });
  $('#rAddLine').addEventListener('click', () => { $('#rLines').insertAdjacentHTML('beforeend', rLineRow({})); $$('#rLines [data-f=ing]').pop().focus(); });
  ['#rName', '#rYield', '#rYieldUnit', '#rPack', '#rOver', '#rMins', '#rProfit', '#rMyPrice'].forEach(s => $(s).addEventListener('input', updateRecipeLive));
  $('#rNewIng').addEventListener('click', () => { ingReturnToRecipe = true; openIng(null); });
  $('#recipeForm').addEventListener('submit', e => {
    e.preventDefault();
    const err = m => { $('#rErr').textContent = m; };
    const r = readRecipe();
    if (!r.name) { $('#rName').focus(); return err('Give the item a name.'); }
    if (!(r.yieldQty > 0)) { $('#rYield').focus(); return err('“One batch makes” must be more than 0.'); }
    if (r.profitPct != null && (r.profitPct < 0 || r.profitPct > 90)) { $('#rProfit').focus(); return err('Profit must be between 0% and 90% of the selling price.'); }
    if ([r.packaging, r.overhead, r.labourMins].some(x => x < 0) || (r.myPrice != null && r.myPrice < 0)) return err('Amounts can’t be negative.');
    const items = r.items.filter(i => i.ingId).map(({ ingId, qty, unit }) => ({ ingId, qty: qty ?? 0, unit }));
    const bad = items.find(i => !lineCost(i).ok);
    if (bad) return err(`${ingById(bad.ingId)?.name || 'An ingredient'} has a unit that doesn’t match how it’s priced. Pick another unit.`);
    if (items.some(i => !(i.qty > 0))) return err('Each chosen ingredient needs an amount more than 0 (or remove the line).');
    const data = { name: r.name, yieldQty: r.yieldQty, yieldUnit: r.yieldUnit, packaging: r.packaging, overhead: r.overhead, labourMins: r.labourMins, profitPct: r.profitPct, myPrice: r.myPrice, items };
    if (editingRecipe) Object.assign(recById(editingRecipe), data); else db.recipes.push({ id: uid(), ...data });
    save(); $('#dlgRecipe').close(); render(); toast('Item saved');
  });
  $('#rDuplicate').addEventListener('click', () => {
    const r = recById(editingRecipe); if (!r) return;
    $('#dlgRecipe').close();
    openRecipe(null, { ...JSON.parse(JSON.stringify(r)), name: r.name + ' (copy)' });
  });
  $('#rDelete').addEventListener('click', () => {
    const r = recById(editingRecipe); if (!r) return;
    const used = db.orders.filter(o => o.lines.some(l => l.rid === r.id)).length;
    confirmBox('Delete this item?', `“${r.name}” will be removed.${used ? ` ${used} order${used > 1 ? 's' : ''} that use it will keep the name and price but won’t be on the shopping list.` : ''}`, 'Yes, delete', () => {
      db.orders.forEach(o => o.lines.forEach(l => { if (l.rid === r.id) { l.rid = ''; l.name = r.name; } }));
      db.recipes = db.recipes.filter(x => x.id !== r.id); save(); $('#dlgRecipe').close(); render(); toast('Item deleted');
    });
  });

  // ---------- PANTRY ----------
  function renderPantry() {
    const v = $('#view-pantry');
    const head = `<div class="vh"><div><h2 id="h-pantry">Pantry prices</h2><p>What you pay for each ingredient and packing item. Update a price once, and every item that uses it reprices.</p></div>
      <button type="button" class="btn primary" data-act="new-ing">+ Add ingredient</button></div>`;
    if (!db.ingredients.length) {
      v.innerHTML = head + `<div class="empty">${ICON_CAKE}<h3>Your pantry is empty</h3><p>Add what you buy, as you buy it: “Butter, 500 g, ₹285” or “Eggs, 30 pieces, ₹210”. Ovenbook works out the cost per gram, ml or egg for you.</p>
        <div class="btnrow"><button type="button" class="btn primary" data-act="new-ing">+ Add ingredient</button><button type="button" class="btn" data-act="sample">Try with a sample bakery</button></div></div>`;
      return;
    }
    const usedIn = id => db.recipes.filter(r => r.items.some(i => i.ingId === id)).length;
    v.innerHTML = head + `<div class="card" style="padding:4px 10px 8px"><table class="tbl"><thead><tr><th scope="col">Ingredient</th><th scope="col" class="r">Pack</th><th scope="col" class="r">Price</th><th scope="col" class="r">Works out to</th><th scope="col"><span class="sr">Edit</span></th></tr></thead><tbody>
      ${db.ingredients.slice().sort((a, b) => a.name.localeCompare(b.name)).map(i => {
        const k = UNITS[i.packUnit].k, pb = perBase(i);
        const per = k === 'count' ? `${inr(pb, 2)} / pc` : `${inr(pb * 1000, 2)} / ${k === 'mass' ? 'kg' : 'L'}`;
        const n = usedIn(i.id);
        return `<tr><td>${esc(i.name)}${n ? `<br><span class="opt">in ${n} item${n > 1 ? 's' : ''}</span>` : ''}</td><td class="r">${fmtQty(num(i.packQty))} ${UNITS[i.packUnit].label}</td><td class="r">${inr(num(i.packPrice))}</td><td class="r">${per}</td>
        <td class="r"><button type="button" class="btn sm ghost" data-act="edit-ing" data-id="${i.id}" aria-label="Edit ${esc(i.name)}">Edit</button></td></tr>`;
      }).join('')}</tbody></table></div>`;
  }
  let editingIng = null, ingReturnToRecipe = false;
  function openIng(i) {
    editingIng = i ? i.id : null;
    $('#dlgIngTitle').textContent = i ? 'Edit ingredient' : 'Add to pantry';
    $('#iName').value = i?.name || ''; $('#iQty').value = i?.packQty ?? ''; $('#iUnit').value = i?.packUnit || 'g'; $('#iPrice').value = i?.packPrice ?? '';
    $('#iDelete').hidden = !i; $('#iErr').textContent = '';
    updateIngLive(); openDlg($('#dlgIng')); setTimeout(() => $('#iName').focus(), 30);
  }
  function updateIngLive() {
    const q = num($('#iQty').value), u = $('#iUnit').value, p = num($('#iPrice').value), h = $('#iHint');
    if (!(q > 0) || !(p >= 0) || $('#iPrice').value === '') { h.className = 'status'; h.textContent = 'Enter the pack size and price to see the cost per kg, litre or piece.'; return; }
    const pb = p / (q * UNITS[u].f), k = UNITS[u].k;
    h.className = 'status ok';
    h.textContent = k === 'count' ? `= ${inr(pb, 2)} per piece` : `= ${inr(pb * 1000, 2)} per ${k === 'mass' ? 'kg' : 'litre'} · ${inr(pb * (k === 'mass' ? 100 : 100), 2)} per 100 ${k === 'mass' ? 'g' : 'ml'}`;
    if (k === 'mass' && u === 'kg' && q >= 50) { h.className = 'status warn'; h.textContent += ` — is that really ${fmtQty(q)} kg? Did you mean grams?`; }
    if (k === 'mass' && u === 'g' && q < 5) { h.className = 'status warn'; h.textContent += ` — only ${fmtQty(q)} g? Did you mean kg?`; }
  }
  ['#iQty', '#iUnit', '#iPrice'].forEach(s => $(s).addEventListener('input', updateIngLive));
  $('#iUnit').addEventListener('change', updateIngLive);
  $('#ingForm').addEventListener('submit', e => {
    e.preventDefault();
    const err = m => { $('#iErr').textContent = m; };
    const name = $('#iName').value.trim(), q = num($('#iQty').value), u = $('#iUnit').value, p = num($('#iPrice').value);
    if (!name) { $('#iName').focus(); return err('Name the ingredient.'); }
    if (!(q > 0)) { $('#iQty').focus(); return err('Pack size must be more than 0.'); }
    if ($('#iPrice').value === '' || p < 0) { $('#iPrice').focus(); return err('Enter what you paid for the pack (₹).'); }
    if (!editingIng && db.ingredients.some(i => i.name.toLowerCase() === name.toLowerCase())) return err(`“${name}” is already in your pantry. Edit that one instead.`);
    if (editingIng) {
      const ing = ingById(editingIng); const oldK = UNITS[ing.packUnit].k;
      if (oldK !== UNITS[u].k && db.recipes.some(r => r.items.some(i => i.ingId === ing.id))) return err(`Recipes use ${ing.name} by ${KIND_NAME[oldK]}. Keep the same kind of unit, or add it as a new ingredient.`);
      Object.assign(ing, { name, packQty: q, packUnit: u, packPrice: p });
    } else db.ingredients.push({ id: uid(), name, packQty: q, packUnit: u, packPrice: p });
    save(); $('#dlgIng').close(); toast(editingIng ? 'Price updated — items repriced' : `${name} added`);
    if (ingReturnToRecipe && $('#dlgRecipe').open) {
      const id = editingIng || db.ingredients[db.ingredients.length - 1].id;
      const rows = $$('#rLines [data-rline]');
      // refresh options in every ingredient picker, and put the new one in the first empty row
      rows.forEach(row => { const s = $('[data-f=ing]', row); const v = s.value; s.innerHTML = `<option value="">Choose…</option>${ingOptions(v)}`; });
      const empty = rows.find(row => !$('[data-f=ing]', row).value);
      if (empty) { const s = $('[data-f=ing]', empty); s.value = id; s.dispatchEvent(new Event('change', { bubbles: true })); $('[data-f=qty]', empty).focus(); }
      else { $('#rLines').insertAdjacentHTML('beforeend', rLineRow({ ingId: id })); updateRecipeLive(); }
    }
    ingReturnToRecipe = false;
    render();
  });
  $('#dlgIng').addEventListener('close', () => { setTimeout(() => { ingReturnToRecipe = false; }, 0); });
  $('#iDelete').addEventListener('click', () => {
    const ing = ingById(editingIng); if (!ing) return;
    const n = db.recipes.filter(r => r.items.some(i => i.ingId === ing.id));
    confirmBox('Delete this ingredient?', n.length ? `${ing.name} is used in ${n.map(r => r.name).join(', ')}. It will be removed from those items too, and their prices will drop.` : `${ing.name} will be removed from your pantry.`, 'Yes, delete', () => {
      db.recipes.forEach(r => { r.items = r.items.filter(i => i.ingId !== ing.id); });
      db.ingredients = db.ingredients.filter(i => i.id !== ing.id); save(); $('#dlgIng').close(); render(); toast('Ingredient deleted');
    });
  });

  // ---------- MONEY / SETTINGS ----------
  function monthStats(m) {
    const os = db.orders.filter(o => o.due.startsWith(m) && o.status !== 'cancelled' && o.status !== 'enquiry');
    let sales = 0, known = 0, unknownSales = 0, cost = 0; const byItem = new Map();
    for (const o of os) {
      sales += orderTotal(o);
      for (const l of o.lines) {
        const v = num(l.qty) * num(l.price); const uc = lineUnitCost(l);
        if (uc != null) { cost += uc * num(l.qty); known += v; } else unknownSales += v;
        const k = l.name || 'Item'; const cur = byItem.get(k) || { qty: 0, value: 0 }; cur.qty += num(l.qty); cur.value += v; byItem.set(k, cur);
      }
    }
    const collected = os.reduce((s, o) => s + Math.min(num(o.paid), orderTotal(o)), 0);
    return { os, sales: r2(sales), cost: r2(cost), known: r2(known), unknownSales: r2(unknownSales), collected: r2(collected), due: r2(sales - collected), byItem: [...byItem.entries()].sort((a, b) => b[1].value - a[1].value) };
  }
  function renderMore() {
    const v = $('#view-more'); const S = db.settings;
    const m = monthStats(reportMonth);
    const mLabel = parseYmd(reportMonth + '-01').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const extras = r2(m.sales - m.known - m.unknownSales);
    const profit = r2(m.known - m.cost);
    v.innerHTML = `<div class="vh"><div><h2 id="h-more">Money</h2><p>How the month is going, and your bakery details.</p></div></div>
    <div class="grid2">
      <div class="card">
        <h3><label for="repMonth" style="display:inline">Month</label></h3>
        <input type="month" id="repMonth" value="${reportMonth}" style="max-width:220px;margin-bottom:10px">
        ${m.os.length ? `<table class="tbl"><tbody>
          <tr><td>Orders (confirmed, ready or delivered)</td><td class="r">${m.os.length}</td></tr>
          <tr><td>Items sold</td><td class="r">${inr(m.known + m.unknownSales)}</td></tr>
          ${extras ? `<tr><td>+ Delivery − discounts</td><td class="r">${inr(extras)}</td></tr>` : ''}
          <tr><td><b>Total sales</b></td><td class="r"><b>${inr(m.sales)}</b></td></tr>
          <tr><td>Collected so far</td><td class="r">${inr(m.collected)}</td></tr>
          <tr><td>Still to collect</td><td class="r" style="color:var(--berry);font-weight:700">${inr(m.due)}</td></tr>
          </tbody></table>
          <h3 style="margin-top:14px">Estimated profit</h3>
          <table class="tbl"><tbody>
          <tr><td>Sales of priced items</td><td class="r">${inr(m.known)}</td></tr>
          <tr><td>− Their cost (ingredients, box, gas, your time)</td><td class="r">${inr(m.cost)}</td></tr>
          <tr><td><b>= Profit on top of paying yourself</b></td><td class="r"><b style="color:${profit < 0 ? 'var(--bad)' : 'var(--mint)'}">${inr(profit)}</b></td></tr></tbody></table>
          <p class="hint" style="margin-top:6px">Uses today’s pantry prices. ${m.unknownSales ? `${inr(m.unknownSales)} of custom items has no recipe, so it isn’t included. ` : ''}Your time is already counted as a cost, so this is extra on top of your wages.</p>
          ${m.byItem.length ? `<h3 style="margin-top:14px">Best sellers</h3><table class="tbl"><tbody>${m.byItem.slice(0, 5).map(([k, x]) => `<tr><td>${esc(k)}</td><td class="r">${fmtQty(x.qty)} sold</td><td class="r">${inr(x.value)}</td></tr>`).join('')}</tbody></table>` : ''}`
        : `<p>No confirmed orders dated in ${esc(mLabel)} yet.</p>`}
      </div>
      <div class="card">
        <h3>Your bakery</h3>
        <form id="setForm">
          <label>Bakery name <span class="opt">shown in messages</span><input id="sBiz" maxlength="50" value="${esc(S.biz)}" placeholder="e.g. Butter & Bloom Bakes"></label>
          <label>Your UPI ID <span class="opt">for payment QR & messages</span><input id="sUpi" maxlength="80" value="${esc(S.upi)}" placeholder="yourname@okaxis" autocapitalize="off" spellcheck="false"></label>
          <p class="hint" id="sUpiHint"></p>
          <div class="row3">
            <label>Your time ₹ <span class="opt">per hour</span><input id="sRate" type="number" inputmode="decimal" min="0" step="any" value="${esc(S.labourRate)}"></label>
            <label>Default profit <span class="opt">% of price</span><input id="sProfit" type="number" inputmode="decimal" min="0" max="90" step="any" value="${esc(S.profitPct)}"></label>
            <label>Round prices up to <select id="sRound">${[1, 5, 10, 50, 100].map(n => `<option value="${n}"${num(S.roundTo) === n ? ' selected' : ''}>nearest ₹${n}</option>`).join('')}</select></label>
          </div>
          <p class="hint" id="sHint">₹${esc(S.labourRate)}/hour ≈ ₹${fmtQty(num(S.labourRate) * 8 * 26)} a month for 8-hour days, 26 days a month. Pick what your skill is worth.</p>
        </form>
      </div>
      <div class="card">
        <h3>Your data</h3>
        <p>Everything stays on this device, with no account and no server. Back it up now and then, or move it to a new phone.</p>
        <div class="btnrow">
          <button type="button" class="btn" data-act="export">Download backup (.json)</button>
          <label class="btn" style="display:inline-flex">Restore backup<input type="file" id="importFile" accept="application/json,.json" hidden></label>
          <button type="button" class="btn" data-act="csv">Orders as spreadsheet (.csv)</button>
        </div>
        <p class="hint" style="margin-top:10px">${db.orders.length} orders · ${db.recipes.length} items · ${db.ingredients.length} ingredients</p>
      </div>
      <div class="card">
        <h3>Start over</h3>
        <p>Load a sample home bakery to explore, or wipe everything on this device.</p>
        <div class="btnrow"><button type="button" class="btn" data-act="sample">Load sample bakery</button><button type="button" class="btn danger ghost" data-act="wipe">Erase all data</button></div>
      </div>
    </div>`;
    const upiHint = () => {
      const u = $('#sUpi').value.trim(), h = $('#sUpiHint');
      if (!u) { h.textContent = 'Optional. Looks like name@bank, e.g. 98765@ybl or priya@okicici.'; h.style.color = ''; }
      else if (!/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(u)) { h.textContent = 'That doesn’t look like a UPI ID. It should look like name@bank (no spaces).'; h.style.color = 'var(--bad)'; }
      else { h.textContent = '✓ Looks right. Messages and QR codes will use it.'; h.style.color = 'var(--mint)'; }
    };
    upiHint();
    $('#repMonth').addEventListener('change', e => { if (e.target.value) { reportMonth = e.target.value; renderMore(); } });
    $('#setForm').addEventListener('input', e => {
      S.biz = $('#sBiz').value; S.upi = $('#sUpi').value.trim();
      const rate = num($('#sRate').value), pr = num($('#sProfit').value);
      if (rate >= 0) S.labourRate = rate;
      if ($('#sProfit').value !== '' && pr >= 0 && pr <= 90) { S.profitPct = pr; $('#sProfit').removeAttribute('aria-invalid'); } else $('#sProfit').setAttribute('aria-invalid', 'true');
      S.roundTo = num($('#sRound').value) || 1;
      $('#sHint').textContent = $('#sProfit').getAttribute('aria-invalid') === 'true' ? 'Default profit must be between 0% and 90% of the price.' : `₹${fmtQty(S.labourRate)}/hour ≈ ₹${fmtQty(S.labourRate * 8 * 26)} a month for 8-hour days, 26 days a month. Pick what your skill is worth.`;
      upiHint(); save(); renderHeader();
    });
    $('#sRound').addEventListener('change', () => $('#setForm').dispatchEvent(new Event('input')));
    $('#setForm').addEventListener('submit', e => e.preventDefault());
    $('#importFile').addEventListener('change', importFile);
  }
  function download(name, text, type) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function exportCsv() {
    const q = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const head = ['Date', 'Time', 'Customer', 'Phone', 'Items', 'Items value', 'Delivery', 'Discount', 'Total', 'Advance/paid', 'Balance', 'Status', 'Paid by', 'Notes'];
    const rows = db.orders.slice().sort((a, b) => a.due.localeCompare(b.due)).map(o => [o.due, o.time, o.customer, o.phone, o.lines.map(l => `${fmtQty(num(l.qty))} x ${l.name}`).join('; '),
      orderSub(o), num(o.delivery), num(o.discount), orderTotal(o), num(o.paid), orderBal(o), STATUS[o.status]?.label || o.status, o.payMode, o.notes]);
    download(`ovenbook-orders-${today()}.csv`, '\ufeff' + [head, ...rows].map(r => r.map(q).join(',')).join('\n'), 'text/csv');
  }
  function importFile(e) {
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const raw = JSON.parse(rd.result);
        if (!raw || (!Array.isArray(raw.orders) && !Array.isArray(raw.recipes) && !Array.isArray(raw.ingredients))) throw new Error('shape');
        const next = normalise(raw);
        confirmBox('Replace with this backup?', `The backup has ${next.orders.length} orders, ${next.recipes.length} items and ${next.ingredients.length} ingredients. What's on this device now will be replaced.`, 'Yes, restore', () => {
          db = next; save(); render(); toast('Backup restored');
        });
      } catch { toast('That file isn’t an Ovenbook backup.'); }
      e.target.value = '';
    };
    rd.readAsText(f);
  }

  // ---------- sample data ----------
  function sample() {
    const I = (name, packQty, packUnit, packPrice) => ({ id: uid(), name, packQty, packUnit, packPrice });
    const ing = {
      maida: I('Maida (all-purpose flour)', 1, 'kg', 62), sugar: I('Sugar, powdered', 1, 'kg', 70), butter: I('Butter, unsalted', 500, 'g', 285),
      eggs: I('Eggs', 30, 'pc', 210), cocoa: I('Cocoa powder', 150, 'g', 190), choc: I('Dark compound chocolate', 400, 'g', 230),
      cream: I('Whipping cream', 1, 'L', 260), milk: I('Milk', 1, 'L', 68), bp: I('Baking powder', 100, 'g', 45), van: I('Vanilla essence', 20, 'ml', 40),
      curd: I('Curd (dahi)', 400, 'g', 50), oil: I('Sunflower oil', 1, 'L', 165), saffron: I('Kesar (saffron)', 1, 'g', 280), cardamom: I('Elaichi powder', 50, 'g', 120),
    };
    const it = (k, qty, unit) => ({ ingId: ing[k].id, qty, unit });
    const R = (name, yieldQty, yieldUnit, items, packaging, overhead, labourMins, profitPct, myPrice = null) => ({ id: uid(), name, yieldQty, yieldUnit, items, packaging, overhead, labourMins, profitPct, myPrice });
    const cake = R('Chocolate truffle cake (1 kg)', 1, 'cake', [it('maida', 220, 'g'), it('sugar', 220, 'g'), it('butter', 120, 'g'), it('eggs', 4, 'pc'), it('cocoa', 45, 'g'), it('choc', 200, 'g'), it('cream', 300, 'ml'), it('bp', 8, 'g'), it('van', 5, 'ml')], 45, 40, 120, 35, 900);
    const brownie = R('Fudgy brownies', 12, 'pieces', [it('choc', 200, 'g'), it('butter', 150, 'g'), it('sugar', 200, 'g'), it('eggs', 3, 'pc'), it('maida', 100, 'g'), it('cocoa', 30, 'g')], 6, 25, 60, 35);
    const rasmalai = R('Eggless rasmalai cake (1 kg)', 1, 'cake', [it('maida', 250, 'g'), it('sugar', 180, 'g'), it('curd', 200, 'g'), it('oil', 120, 'ml'), it('milk', 250, 'ml'), it('cream', 350, 'ml'), it('saffron', 0.2, 'g'), it('cardamom', 2, 'g'), it('bp', 6, 'g')], 45, 40, 180, 35, 1100);
    const cupcake = R('Vanilla cupcakes (box of 6)', 2, 'boxes', [it('maida', 180, 'g'), it('sugar', 160, 'g'), it('butter', 120, 'g'), it('eggs', 3, 'pc'), it('milk', 120, 'ml'), it('van', 2, 'tsp'), it('cream', 200, 'ml'), it('bp', 6, 'g')], 30, 20, 75, 35);
    const recipes = [cake, brownie, rasmalai, cupcake];
    db.ingredients = Object.values(ing); db.recipes = recipes;
    const price = r => { const c = costRecipe(r); return c.my ?? c.price; };
    const t = today();
    const O = (dd, time, customer, phone, lines, extra) => ({ id: uid(), created: new Date().toISOString(), due: addDays(t, dd), time, customer, phone, lines, delivery: 0, discount: 0, paid: 0, status: 'confirmed', payMode: 'UPI', notes: '', ...extra });
    const L = (r, qty) => ({ rid: r.id, name: r.name, qty, price: price(r) });
    db.orders = [
      O(0, '17:00', 'Priya Sharma', '9876543210', [L(cake, 1)], { paid: 500, notes: 'Happy 5th Birthday Aarav · blue theme', status: 'ready' }),
      O(0, '19:30', 'Rohit Mehta', '', [L(brownie, 12)], { paid: 0, delivery: 60 }),
      O(1, '11:00', 'Ananya Iyer', '9123456780', [L(rasmalai, 1), L(cupcake, 1)], { paid: 1000, notes: 'Eggless · write “Happy Anniversary Amma Appa”' }),
      O(2, '', 'Farah Khan', '9988776655', [L(cupcake, 2)], { paid: 400 }),
      O(4, '16:00', 'Neha (office order)', '', [L(brownie, 24), { rid: '', name: 'Custom name toppers', qty: 2, price: 150 }], { status: 'enquiry', notes: 'Waiting for headcount' }),
      O(-2, '18:00', 'Karan Singh', '9000011111', [L(cake, 1)], { paid: price(cake), status: 'delivered' }),
      O(-5, '12:00', 'Meera Joshi', '9811122233', [L(rasmalai, 1)], { paid: 500, status: 'delivered', discount: 100 }),
    ];
    if (!db.settings.biz) db.settings.biz = 'Sugar & Saffron';
    save(); orderFilter = 'upcoming'; render(); toast('Sample bakery loaded — have a look around');
  }

  // ---------- global click handling ----------
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act],[data-filter],[data-range],[data-enq]');
    if (!b) return;
    if (b.dataset.filter) { orderFilter = b.dataset.filter; renderOrders(); return; }
    if (b.dataset.range) { shopRange = +b.dataset.range; renderShop(); return; }
    if (b.hasAttribute('data-enq')) { shopEnquiries = !shopEnquiries; renderShop(); return; }
    const id = b.dataset.id; const o = id && db.orders.find(x => x.id === id);
    switch (b.dataset.act) {
      case 'new-order': openOrder(null); break;
      case 'edit-order': o && openOrder(o); break;
      case 'share': o && openShare(o); break;
      case 'advance': if (o) { const nx = STATUS[o.status].next; o.status = nx; save(); renderOrders(); toast(`${o.customer.split(' ')[0]}: ${STATUS[nx].label.toLowerCase()}`); if (nx === 'ready' || nx === 'delivered') setTimeout(() => openShare(o), 150); } break;
      case 'paid': if (o) { const bal = orderBal(o); o.paid = r2(num(o.paid) + bal); save(); renderOrders(); toast(`${inr(bal)} received from ${o.customer.split(' ')[0]} — fully paid`); } break;
      case 'new-recipe': if (!db.ingredients.length) { toast('Add a few ingredients to your pantry first'); setTab('pantry'); openIng(null); } else openRecipe(null); break;
      case 'edit-recipe': { const r = recById(id); r && openRecipe(r); break; }
      case 'new-ing': openIng(null); break;
      case 'edit-ing': { const i = ingById(id); i && openIng(i); break; }
      case 'copy-shop': copy(shopText(shopData())); break;
      case 'print': window.print(); break;
      case 'export': download(`ovenbook-backup-${today()}.json`, JSON.stringify(db, null, 2), 'application/json'); toast('Backup downloaded'); break;
      case 'csv': if (!db.orders.length) toast('No orders to export yet'); else exportCsv(); break;
      case 'sample':
        if (db.orders.length || db.recipes.length || db.ingredients.length) confirmBox('Replace your data with the sample?', 'Your current orders, items and pantry will be replaced by a sample bakery. Download a backup first if you want to keep them.', 'Yes, load sample', sample);
        else sample();
        break;
      case 'wipe': confirmBox('Erase everything?', 'All orders, items, pantry prices and settings on this device will be deleted. This can’t be undone.', 'Yes, erase all', () => { db = blank(); save(); render(); toast('All data erased'); }); break;
    }
  });
  document.addEventListener('change', e => {
    const t = e.target.closest('[data-tick]'); if (!t) return;
    if (t.checked) shopTicks.add(t.dataset.tick); else shopTicks.delete(t.dataset.tick);
    t.closest('tr').classList.toggle('done', t.checked);
  });
  // keyboard: "n" for new order on the orders tab
  document.addEventListener('keydown', e => {
    if (e.key === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector('dialog[open]') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) {
      e.preventDefault(); if (tab === 'recipes') $('[data-act=new-recipe]').click(); else if (tab === 'pantry') openIng(null); else openOrder(null);
    }
  });
  window.addEventListener('storage', e => { if (e.key === KEY) { db = load(); render(); } });

  // ---------- boot ----------
  const start = (location.hash || '').slice(1);
  setTab(['orders', 'shop', 'recipes', 'pantry', 'more'].includes(start) ? start : 'orders');
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
