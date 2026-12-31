/* Kirayabook — rent book for small landlords. All data stays in localStorage. */
(() => {
  'use strict';
  const KEY = 'kirayabook.v1';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const num = v => { const n = parseFloat(String(v).replace(/,/g, '')); return Number.isFinite(n) ? n : NaN; };
  const val = (id, d = 0) => { const n = num($('#' + id).value); return Number.isFinite(n) ? n : d; };
  const fmtN = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
  const inr = n => (n < 0 ? '−₹' : '₹') + fmtN.format(Math.abs(r2(n)));
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => iso(new Date());
  const monthOf = d => d.slice(0, 7);
  const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
  const addMonths = (mk, k) => { const [y, m] = mk.split('-').map(Number); const d = new Date(y, m - 1 + k, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  const monthLabel = (mk, short) => parseD(mk + '-01').toLocaleString('en-IN', { month: short ? 'short' : 'long', year: 'numeric' });
  const dateLabel = s => s ? parseD(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 86400000);
  const lastDay = mk => { const [y, m] = mk.split('-').map(Number); return new Date(y, m, 0).getDate(); };
  const dueDate = (mk, day) => `${mk}-${pad(Math.min(day || 5, lastDay(mk)))}`;

  // ---------- storage ----------
  const blank = () => ({ v: 1, settings: { name: '', phone: '', address: '', upi: '', pan: '' }, tenants: [], bills: [], payments: [] });
  let db;
  try { db = JSON.parse(localStorage.getItem(KEY)) || blank(); } catch { db = blank(); }
  db = Object.assign(blank(), db); db.settings = Object.assign(blank().settings, db.settings);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast('Could not save: storage is full or blocked.'); } };

  let curMonth = monthOf(today());
  const tenantById = id => db.tenants.find(t => t.id === id);

  // ---------- money maths ----------
  function billTotal(b) {
    const parts = [b.rent, b.elecAmount, b.water, b.maint, b.other].map(x => Math.round((Number(x) || 0) * 100));
    return parts.reduce((a, c) => a + c, 0) / 100;
  }
  /** FIFO-allocate a tenant's payments to bills (oldest month first). */
  function ledgerFor(tid) {
    const bills = db.bills.filter(b => b.tenantId === tid).sort((a, b) => a.month.localeCompare(b.month));
    const pays = db.payments.filter(p => p.tenantId === tid).sort((a, b) => a.date.localeCompare(b.date));
    let pool = Math.round(pays.reduce((a, p) => a + (Number(p.amount) || 0), 0) * 100);
    const alloc = {};
    let lastPayDate = pays.length ? pays[pays.length - 1].date : '';
    // track which payment dates covered which bill (approximate: walk payments in order)
    let pi = 0, pLeft = pays.length ? Math.round(pays[0].amount * 100) : 0;
    for (const b of bills) {
      const tot = Math.round(billTotal(b) * 100);
      const take = Math.max(0, Math.min(tot, pool));
      pool -= take;
      let need = take, covered = [];
      while (need > 0 && pi < pays.length) {
        const use = Math.min(need, pLeft); need -= use; pLeft -= use;
        if (use > 0) covered.push(pays[pi]);
        if (pLeft <= 0) { pi++; pLeft = pi < pays.length ? Math.round(pays[pi].amount * 100) : 0; }
      }
      alloc[b.id] = { total: tot / 100, paid: take / 100, due: (tot - take) / 100, paidWith: covered };
    }
    const billed = bills.reduce((a, b) => a + Math.round(billTotal(b) * 100), 0) / 100;
    const paid = pays.reduce((a, p) => a + Math.round((Number(p.amount) || 0) * 100), 0) / 100;
    return { bills, pays, alloc, billed, paid, balance: r2(billed - paid), lastPayDate };
  }
  function billStatus(b, a, t) {
    if (!a) return 'nobill';
    if (a.due <= 0.004) return 'paid';
    if (a.paid > 0) return today() > dueDate(b.month, t.dueDay) ? 'overdue' : 'partial';
    return today() > dueDate(b.month, t.dueDay) ? 'overdue' : 'due';
  }
  const STATUS_TEXT = { paid: 'Paid', partial: 'Part paid', due: 'Due', overdue: 'Overdue', nobill: 'No bill yet', advance: 'Advance' };

  function lastReading(t, beforeMonth) {
    const prev = db.bills.filter(b => b.tenantId === t.id && b.elecMode === 'meter' && b.month < beforeMonth && Number.isFinite(b.curr))
      .sort((a, b) => b.month.localeCompare(a.month))[0];
    return prev ? prev.curr : (Number.isFinite(t.startReading) ? t.startReading : NaN);
  }
  const activeIn = (t, mk) => monthOf(t.start || today()) <= mk && (!t.movedOut || monthOf(t.movedOut) >= mk);

  // ---------- toast ----------
  let toastT;
  function toast(msg) { const el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, 2800); }

  // ---------- tabs ----------
  function showTab(name) {
    $$('.tabs button').forEach(b => { if (b.dataset.tab === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    $$('.tab').forEach(s => s.hidden = s.id !== 'tab-' + name);
    if (name === 'receipts') prepReceipts();
    if (name === 'settings') loadSettings();
    render();
    window.scrollTo({ top: 0 });
  }
  $$('.tabs button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));

  // ---------- render: month ----------
  function render() {
    renderMonth(); renderTenants();
  }
  function renderMonth() {
    $('#monthTitle').textContent = monthLabel(curMonth);
    const none = db.tenants.length === 0;
    $('#monthEmpty').hidden = !none; $('#monthBody').hidden = none;
    if (none) return;
    const tenants = db.tenants.filter(t => activeIn(t, curMonth));
    let billed = 0, collected = 0, unbilled = [], olderDue = 0;
    const items = tenants.map(t => {
      const L = ledgerFor(t.id);
      const b = L.bills.find(x => x.month === curMonth);
      const a = b ? L.alloc[b.id] : null;
      if (b) { billed += a.total; collected += a.paid; } else unbilled.push(t);
      const older = L.bills.filter(x => x.month < curMonth).reduce((s, x) => s + L.alloc[x.id].due, 0);
      olderDue += older;
      return { t, L, b, a, older };
    });
    const pending = r2(billed - collected);
    const pct = billed > 0 ? Math.round(collected / billed * 100) : 0;
    $('#totals').innerHTML = `
      <div class="tot"><div class="k">Billed</div><div class="v money">${inr(billed)}</div></div>
      <div class="tot ok"><div class="k">Collected</div><div class="v money">${inr(collected)}</div></div>
      <div class="tot due"><div class="k">Pending</div><div class="v money">${inr(pending)}</div></div>
      <div class="bar" role="img" aria-label="${pct}% collected"><i style="width:${pct}%"></i></div>
      <p class="sumline">${billed > 0 ? `Collected <span class="money">${inr(collected)}</span> + pending <span class="money">${inr(pending)}</span> = billed <span class="money">${inr(billed)}</span> (${pct}% in)` : 'No bills made for this month yet.'}
      ${unbilled.length ? `<br>${unbilled.length} not billed yet (rent alone would be <span class="money">${inr(unbilled.reduce((s, t) => s + (t.rent || 0), 0))}</span>).` : ''}
      ${olderDue > 0.004 ? `<br>Plus <span class="money">${inr(olderDue)}</span> still due from earlier months.` : ''}</p>`;

    // alerts
    const alerts = [];
    const now = today();
    db.tenants.filter(t => !t.movedOut && t.end).forEach(t => {
      const d = daysBetween(now, t.end);
      if (d < 0) alerts.push({ bad: true, html: `Agreement for <b>${esc(t.unit)}</b> (${esc(t.name)}) <b>ended ${dateLabel(t.end)}</b>. Renew it or update the end date.`, id: t.id });
      else if (d <= 60) alerts.push({ html: `Agreement for <b>${esc(t.unit)}</b> (${esc(t.name)}) ends <b>${dateLabel(t.end)}</b>, in ${d} day${d === 1 ? '' : 's'}.`, id: t.id });
    });
    const withPan = db.tenants.filter(t => !t.movedOut && (t.rent || 0) * 12 > 100000);
    if (withPan.length && !db.settings.pan) alerts.push({ html: `${withPan.length === 1 ? esc(withPan[0].name) + "'s" : withPan.length + " tenants'"} rent is over ₹1 lakh a year, so their employer will need <b>your PAN</b> on HRA receipts. <button type="button" class="btn sm ghost" data-goto="settings">Add PAN</button>` });
    $('#alerts').innerHTML = alerts.map(a => `<div class="alert${a.bad ? ' bad' : ''}"><span aria-hidden="true">${a.bad ? '⚠' : '⏰'}</span><span>${a.html}</span>${a.id ? `<button type="button" class="btn sm ghost" data-edit-tenant="${a.id}">Edit</button>` : ''}</div>`).join('');

    const quick = unbilled.filter(t => t.elecMode !== 'meter');
    const bab = $('#billAllBtn');
    bab.hidden = quick.length < 2;
    bab.textContent = `Bill ${quick.length} without a meter in one go`;

    $('#monthList').innerHTML = items.length ? items.map(({ t, L, b, a, older }) => {
      const st = b ? billStatus(b, a, t) : 'nobill';
      const dueOn = dueDate(curMonth, t.dueDay);
      let meta = '';
      if (b) {
        meta = `Rent ${inr(b.rent)}${b.elecAmount ? ` · Bijli ${inr(b.elecAmount)}${b.elecMode === 'meter' ? ` (${fmtN.format(b.units)} units)` : ''}` : ''}${(b.water || 0) + (b.maint || 0) + (b.other || 0) ? ` · Other ${inr((b.water || 0) + (b.maint || 0) + (b.other || 0))}` : ''}`;
        if (a.paid > 0 && a.due > 0) meta += `<br>Paid ${inr(a.paid)}, <b>${inr(a.due)} left</b>`;
        if (st !== 'paid') meta += `<br>Due by ${dateLabel(dueOn)}`;
      } else meta = `Monthly rent ${inr(t.rent || 0)} · due by ${dateLabel(dueOn)}${t.elecMode === 'meter' ? ' · needs meter reading' : ''}`;
      if (older > 0.004) meta += `<br><span style="color:var(--bad)">Earlier dues ${inr(older)}</span>`;
      if (L.balance < -0.004) meta += `<br><span style="color:var(--ok)">Advance with you: ${inr(-L.balance)}</span>`;
      const owe = Math.max(0, L.balance);
      return `<li class="tcard">
        <div class="head"><div class="who"><p class="unit">${esc(t.unit)}</p><p class="name">${esc(t.name)}</p></div>
          <div class="amt">${b ? `<span class="money">${inr(a.total)}</span>` : ''}<span class="stamp ${st}">${STATUS_TEXT[st]}</span></div></div>
        <p class="meta">${meta}</p>
        <div class="actions">
          ${b ? `<button type="button" class="btn sm ghost" data-view-bill="${b.id}">View &amp; share</button>
                 <button type="button" class="btn sm ghost" data-edit-bill="${b.id}">Edit bill</button>`
              : `<button type="button" class="btn sm" data-new-bill="${t.id}">Make ${monthLabel(curMonth, true)} bill</button>`}
          ${owe > 0.004 || b ? `<button type="button" class="btn sm ${b && st !== 'paid' ? '' : 'ghost'}" data-pay="${t.id}">Record payment</button>` : ''}
          <button type="button" class="btn sm ghost" data-ledger="${t.id}">Ledger</button>
        </div></li>`;
    }).join('') : `<li class="empty"><p>No tenants were living here in ${monthLabel(curMonth)}.</p></li>`;
  }

  // ---------- render: tenants ----------
  function renderTenants() {
    const act = db.tenants.filter(t => !t.movedOut), past = db.tenants.filter(t => t.movedOut);
    $('#tenantsEmpty').hidden = db.tenants.length > 0;
    $('#tenantList').innerHTML = act.map(tenantCard).join('');
    $('#pastTenants').hidden = past.length === 0;
    $('#pastList').innerHTML = past.map(tenantCard).join('');
  }
  function tenantCard(t) {
    const L = ledgerFor(t.id);
    const bal = L.balance;
    const st = t.movedOut ? 'nobill' : bal > 0.004 ? 'overdue' : bal < -0.004 ? 'advance' : 'paid';
    const label = t.movedOut ? 'Moved out' : bal > 0.004 ? `Owes ${inr(bal)}` : bal < -0.004 ? `Advance ${inr(-bal)}` : 'All clear';
    const elec = t.elecMode === 'meter' ? `Meter @ ₹${fmtN.format(t.rate || 0)}/unit` : t.elecMode === 'fixed' ? `Bijli fixed ${inr(t.elecFixed || 0)}` : 'Bijli included';
    return `<li class="tcard"><div class="head"><div class="who"><p class="unit">${esc(t.unit)}</p><p class="name">${esc(t.name)}${t.phone ? ' · ' + esc(t.phone) : ''}</p></div>
      <div class="amt"><span class="money">${inr(t.rent || 0)}</span><span class="stamp ${st}">${label}</span></div></div>
      <p class="meta">Due by the ${ordinal(t.dueDay || 5)} · ${elec} · Deposit ${inr(t.deposit || 0)}<br>Agreement ${dateLabel(t.start)} → ${t.end ? dateLabel(t.end) : 'no end date'}${t.movedOut ? ` · left ${dateLabel(t.movedOut)}` : ''}</p>
      <div class="actions"><button type="button" class="btn sm ghost" data-ledger="${t.id}">Ledger</button>
      <button type="button" class="btn sm ghost" data-edit-tenant="${t.id}">Edit</button>
      ${t.movedOut ? '' : `<button type="button" class="btn sm ghost" data-pay="${t.id}">Record payment</button>`}</div></li>`;
  }
  const ordinal = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');

  // ---------- dialogs ----------
  function openDlg(d) { if (!d.open) d.showModal(); }
  $$('dialog').forEach(d => {
    d.addEventListener('click', e => { if (e.target.closest('[data-close]')) d.close(); if (e.target === d) d.close(); });
  });

  // ---------- tenant form ----------
  let editingTenant = null;
  function elecMode() { return $('input[name=tElec]:checked').value; }
  function syncElec() { const m = elecMode(); $('#tElecMeter').hidden = m !== 'meter'; $('#tElecFixed').hidden = m !== 'fixed'; }
  $$('input[name=tElec]').forEach(r => r.addEventListener('change', syncElec));
  function end11(start) { const d = parseD(start); const e = new Date(d.getFullYear(), d.getMonth() + 11, d.getDate() - 1); return iso(e); }
  $('#tEnd11').addEventListener('click', () => { const s = $('#tStart').value; if (!s) { $('#tStatus').textContent = 'Pick the start date first.'; $('#tStatus').className = 'status warn'; return; } $('#tEnd').value = end11(s); tenantLive(); });

  function openTenant(t) {
    editingTenant = t || null;
    $('#tenantDlgTitle').textContent = t ? `Edit ${t.unit}` : 'Add tenant';
    $('#tName').value = t?.name || ''; $('#tUnit').value = t?.unit || ''; $('#tPhone').value = t?.phone || ''; $('#tAddress').value = t?.address || '';
    $('#tRent').value = t?.rent ?? ''; $('#tDue').value = t?.dueDay ?? 5; $('#tDeposit').value = t?.deposit ?? '';
    const s = t?.start || today(); $('#tStart').value = s; $('#tEnd').value = t ? (t.end || '') : end11(s);
    const m = t?.elecMode || 'meter'; $$('input[name=tElec]').forEach(r => r.checked = r.value === m); syncElec();
    $('#tRate').value = t?.rate ?? 8; $('#tStartReading').value = Number.isFinite(t?.startReading) ? t.startReading : '';
    $('#tElecFixedAmt').value = t?.elecFixed ?? ''; $('#tWater').value = t?.water || ''; $('#tMaint').value = t?.maint || ''; $('#tNotes').value = t?.notes || '';
    $('#tDelete').hidden = !t;
    $('#tDelete').textContent = t && !t.movedOut ? 'Mark moved out…' : 'Delete';
    $$('#tenantForm [aria-invalid]').forEach(i => i.removeAttribute('aria-invalid'));
    $('#tStatus').textContent = ''; tenantLive();
    openDlg($('#tenantDlg')); $('#tName').focus();
  }
  function tenantLive() {
    const rent = num($('#tRent').value), dep = num($('#tDeposit').value), el = $('#tRentStatus');
    const s = $('#tStart').value, e = $('#tEnd').value;
    const bits = [];
    let cls = 'status';
    if (Number.isFinite(rent) && rent > 0) {
      bits.push(`${inr(rent * 12)} a year`);
      if (Number.isFinite(dep) && dep > 0) bits.push(`deposit = ${fmtN.format(r2(dep / rent))} months' rent`);
      if (rent * 12 > 100000) bits.push('over ₹1 lakh/yr, so your PAN is needed on HRA receipts');
      if (rent < 100) { bits.unshift(`₹${rent} a month looks too low. Enter the full monthly rent in rupees, e.g. 12000.`); cls = 'status warn'; }
    }
    if (s && e && e < s) { bits.push('Agreement end is before the start date.'); cls = 'status bad'; }
    el.textContent = bits.join(' · '); el.className = cls;
  }
  ['tRent', 'tDeposit', 'tStart', 'tEnd'].forEach(id => $('#' + id).addEventListener('input', tenantLive));

  $('#tenantForm').addEventListener('submit', e => {
    e.preventDefault();
    const st = $('#tStatus'); const bad = [];
    const need = [['tName', 'tenant name'], ['tUnit', 'room / flat'], ['tStart', 'start date']];
    need.forEach(([id]) => $('#' + id).removeAttribute('aria-invalid'));
    need.forEach(([id, l]) => { if (!$('#' + id).value.trim()) { bad.push(l); $('#' + id).setAttribute('aria-invalid', 'true'); } });
    const rent = num($('#tRent').value);
    $('#tRent').removeAttribute('aria-invalid');
    if (!(rent >= 0) || $('#tRent').value === '') { bad.push('monthly rent'); $('#tRent').setAttribute('aria-invalid', 'true'); }
    const due = Math.round(val('tDue', 5));
    if (due < 1 || due > 28) { st.textContent = 'Due day must be between 1 and 28, so it exists in every month.'; st.className = 'status bad'; return; }
    if (bad.length) { st.textContent = 'Please fill in: ' + bad.join(', ') + '.'; st.className = 'status bad'; $('#tenantForm [aria-invalid="true"]').focus(); return; }
    if ($('#tEnd').value && $('#tEnd').value < $('#tStart').value) { st.textContent = 'Agreement end is before the start date.'; st.className = 'status bad'; return; }
    const phone = $('#tPhone').value.replace(/[^\d+]/g, '');
    if (phone && phone.replace(/\D/g, '').length < 10) { st.textContent = 'WhatsApp number looks short: enter all 10 digits.'; st.className = 'status bad'; return; }
    const mode = elecMode();
    const sr = num($('#tStartReading').value);
    const t = editingTenant || { id: uid(), created: Date.now() };
    Object.assign(t, {
      name: $('#tName').value.trim(), unit: $('#tUnit').value.trim(), phone, address: $('#tAddress').value.trim(),
      rent: r2(rent), dueDay: due, deposit: r2(val('tDeposit')), start: $('#tStart').value, end: $('#tEnd').value,
      elecMode: mode, rate: r2(val('tRate', 8)), startReading: Number.isFinite(sr) ? sr : null, elecFixed: r2(val('tElecFixedAmt')),
      water: r2(val('tWater')), maint: r2(val('tMaint')), notes: $('#tNotes').value.trim()
    });
    if (!editingTenant) db.tenants.push(t);
    save(); $('#tenantDlg').close(); render(); toast(editingTenant ? 'Tenant updated' : `${t.unit} added. Make the first bill from "This month".`);
  });
  $('#tDelete').addEventListener('click', () => {
    const t = editingTenant; if (!t) return;
    if (!t.movedOut) {
      const L = ledgerFor(t.id);
      const refund = r2((t.deposit || 0) - Math.max(0, L.balance) + Math.max(0, -L.balance));
      const msg = `Mark ${t.unit} (${t.name}) as moved out today?\n\nDeposit ${inr(t.deposit || 0)} − dues ${inr(Math.max(0, L.balance))}${L.balance < 0 ? ` + advance ${inr(-L.balance)}` : ''} = refund ${inr(refund)}.\n\nTheir ledger and receipts are kept.`;
      if (!confirm(msg)) return;
      t.movedOut = today(); save(); $('#tenantDlg').close(); render(); toast(`${t.unit} marked moved out. Refund ${inr(refund)}.`);
    } else {
      if (!confirm(`Delete ${t.unit} (${t.name}) and all their bills and payments for good?`)) return;
      db.tenants = db.tenants.filter(x => x.id !== t.id); db.bills = db.bills.filter(b => b.tenantId !== t.id); db.payments = db.payments.filter(p => p.tenantId !== t.id);
      save(); $('#tenantDlg').close(); render(); toast('Deleted');
    }
  });

  // ---------- bill form ----------
  let billCtx = null; // {tenant, bill|null, month}
  function openBill(tenant, bill, month) {
    billCtx = { tenant, bill, month: bill ? bill.month : month };
    const t = tenant, mk = billCtx.month;
    $('#billDlgTitle').textContent = `${monthLabel(mk)} bill`;
    $('#bWho').textContent = `${t.unit} · ${t.name}. Due by ${dateLabel(dueDate(mk, t.dueDay))}.`;
    const mode = bill ? bill.elecMode : t.elecMode;
    billCtx.mode = mode;
    $('#bRent').value = bill ? bill.rent : (t.rent || 0);
    $('#bMeterSet').hidden = mode !== 'meter'; $('#bFixedWrap').hidden = mode !== 'fixed';
    const lr = lastReading(t, mk);
    $('#bPrev').value = bill && Number.isFinite(bill.prev) ? bill.prev : (Number.isFinite(lr) ? lr : '');
    $('#bCurr').value = bill && Number.isFinite(bill.curr) ? bill.curr : '';
    $('#bRate').value = bill ? (bill.rate ?? t.rate) : (t.rate ?? 8);
    $('#bElecFixed').value = bill ? (mode === 'fixed' ? bill.elecAmount : '') : (t.elecFixed || '');
    $('#bWater').value = bill ? (bill.water || '') : (t.water || '');
    $('#bMaint').value = bill ? (bill.maint || '') : (t.maint || '');
    $('#bOtherLabel').value = bill?.otherLabel || ''; $('#bOther').value = bill?.other || '';
    $('#bDelete').hidden = !bill;
    billLive();
    openDlg($('#billDlg'));
    (mode === 'meter' && !bill ? $('#bCurr') : $('#bRent')).focus();
  }
  function readBill() {
    const mode = billCtx.mode;
    const out = { rent: r2(val('bRent')), water: r2(val('bWater')), maint: r2(val('bMaint')), other: r2(val('bOther')), otherLabel: $('#bOtherLabel').value.trim(), elecMode: mode, elecAmount: 0 };
    let err = '', warn = '';
    if (mode === 'meter') {
      const prev = num($('#bPrev').value), curr = num($('#bCurr').value), rate = num($('#bRate').value);
      out.prev = prev; out.curr = curr; out.rate = Number.isFinite(rate) ? rate : 0;
      if (!Number.isFinite(curr)) err = "Enter today's meter reading (the number shown on the sub-meter).";
      else if (!Number.isFinite(prev)) err = 'Enter the last reading. It is on last month\'s bill, or the reading when they moved in.';
      else if (curr < prev) err = `Today's reading (${fmtN.format(curr)}) is lower than the last one (${fmtN.format(prev)}). Check the meter. A reading never goes down.`;
      else {
        out.units = r2(curr - prev); out.elecAmount = r2(out.units * out.rate);
        if (out.units > 1500) warn = `${fmtN.format(out.units)} units is very high for one month. Check for a typing mistake.`;
        if (!(out.rate > 0)) warn = 'Rate per unit is 0, so electricity will be free.';
      }
    } else if (mode === 'fixed') out.elecAmount = r2(val('bElecFixed'));
    if (!(out.rent >= 0)) err = 'Rent cannot be negative.';
    if (out.other && !out.otherLabel) warn = (warn ? warn + ' ' : '') + 'Say what the other charge is for, so the tenant understands it.';
    return { out, err, warn };
  }
  function billLive() {
    if (!billCtx) return;
    const { out, err, warn } = readBill();
    const ms = $('#bMeterStatus');
    if (billCtx.mode === 'meter') {
      ms.textContent = err || (warn ? warn : `${fmtN.format(out.units)} units × ₹${fmtN.format(out.rate)} = ${inr(out.elecAmount)}`);
      ms.className = 'status ' + (err ? 'bad' : warn ? 'warn' : 'ok');
    }
    const L = ledgerFor(billCtx.tenant.id);
    const prevDue = r2(L.balance - (billCtx.bill ? (L.alloc[billCtx.bill.id]?.total || 0) : 0));
    const tot = billTotal(out);
    $('#bBreakdown').innerHTML = breakdownHtml(out, prevDue, err);
  }
  function breakdownHtml(b, prevDue, err) {
    const rows = [[`Rent`, b.rent]];
    if (b.elecMode === 'meter') rows.push([`Electricity${Number.isFinite(b.units) ? `<br><span class="muted small">${fmtN.format(b.prev)} → ${fmtN.format(b.curr)} = ${fmtN.format(b.units)} units × ₹${fmtN.format(b.rate)}</span>` : ''}`, b.elecAmount]);
    else if (b.elecMode === 'fixed') rows.push(['Electricity (fixed)', b.elecAmount]);
    if (b.water) rows.push(['Water', b.water]);
    if (b.maint) rows.push(['Maintenance', b.maint]);
    if (b.other) rows.push([esc(b.otherLabel || 'Other'), b.other]);
    const tot = billTotal(b);
    let h = `<table>${rows.map(([l, v]) => `<tr><td>${l}</td><td>${inr(v)}</td></tr>`).join('')}
      <tr class="total"><td>This month's bill</td><td>${err ? '—' : inr(tot)}</td></tr>`;
    if (Math.abs(prevDue) > 0.004) {
      h += `<tr class="prev"><td>${prevDue > 0 ? 'Earlier dues' : 'Advance already paid'}</td><td>${prevDue > 0 ? '+ ' + inr(prevDue) : '− ' + inr(-prevDue)}</td></tr>
        <tr class="pay"><td>Total to pay now</td><td>${err ? '—' : inr(Math.max(0, r2(tot + prevDue)))}</td></tr>`;
    }
    return h + '</table>';
  }
  ['bRent', 'bPrev', 'bCurr', 'bRate', 'bElecFixed', 'bWater', 'bMaint', 'bOther', 'bOtherLabel'].forEach(id => $('#' + id).addEventListener('input', billLive));
  $('#billForm').addEventListener('submit', e => {
    e.preventDefault();
    const { out, err } = readBill();
    if (err) { billLive(); toast(err); (billCtx.mode === 'meter' ? $('#bCurr') : $('#bRent')).focus(); return; }
    const t = billCtx.tenant;
    if (!billCtx.bill && db.bills.some(b => b.tenantId === t.id && b.month === billCtx.month)) { toast('This month already has a bill. Edit it instead.'); return; }
    const b = billCtx.bill || { id: uid(), tenantId: t.id, month: billCtx.month, created: Date.now() };
    Object.assign(b, out);
    if (b.elecMode !== 'meter') { delete b.prev; delete b.curr; delete b.units; }
    if (!billCtx.bill) db.bills.push(b);
    if (b.elecMode === 'meter' && Number.isFinite(out.rate) && out.rate !== t.rate) t.rate = out.rate;
    save(); $('#billDlg').close(); render();
    viewBill(b.id);
  });
  $('#bDelete').addEventListener('click', () => {
    const b = billCtx?.bill; if (!b) return;
    if (!confirm(`Delete the ${monthLabel(b.month)} bill for ${billCtx.tenant.unit}? Payments stay recorded.`)) return;
    db.bills = db.bills.filter(x => x.id !== b.id); save(); $('#billDlg').close(); render(); toast('Bill deleted');
  });
  $('#billAllBtn').addEventListener('click', () => {
    const list = db.tenants.filter(t => activeIn(t, curMonth) && t.elecMode !== 'meter' && !db.bills.some(b => b.tenantId === t.id && b.month === curMonth));
    if (!list.length) return;
    if (!confirm(`Make ${monthLabel(curMonth)} bills for ${list.length} tenants with their usual rent and fixed charges?\n\n${list.map(t => `• ${t.unit}: ${inr(r2((t.rent || 0) + (t.elecMode === 'fixed' ? t.elecFixed || 0 : 0) + (t.water || 0) + (t.maint || 0)))}`).join('\n')}`)) return;
    list.forEach(t => db.bills.push({ id: uid(), tenantId: t.id, month: curMonth, created: Date.now(), rent: t.rent || 0, elecMode: t.elecMode, elecAmount: t.elecMode === 'fixed' ? (t.elecFixed || 0) : 0, water: t.water || 0, maint: t.maint || 0, other: 0, otherLabel: '' }));
    save(); render(); toast(`${list.length} bills made`);
  });

  // ---------- UPI + WhatsApp ----------
  function upiLink(amount, note) {
    const s = db.settings; if (!s.upi || !/^[\w.\-]{2,}@[\w.\-]{2,}$/.test(s.upi)) return '';
    const p = new URLSearchParams({ pa: s.upi, pn: s.name || 'Landlord', cu: 'INR' });
    if (amount > 0) p.set('am', r2(amount).toFixed(2));
    if (note) p.set('tn', note.slice(0, 50));
    return 'upi://pay?' + p.toString().replace(/\+/g, '%20');
  }
  function qrSvg(text) {
    if (typeof qrcode !== 'function' || !text) return '';
    try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch { return ''; }
  }
  function waLink(phone, text) {
    let p = (phone || '').replace(/\D/g, '');
    if (p.length === 10) p = '91' + p; else if (p.length === 11 && p.startsWith('0')) p = '91' + p.slice(1);
    return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
  }
  function billMessage(b, t, L) {
    const a = L.alloc[b.id];
    const prevDue = r2(L.balance - a.due);
    const lines = [`Namaste ${t.name.split(' ')[0]} ji,`, ``, `${monthLabel(b.month)} bill for ${t.unit}:`, `• Rent: ${inr(b.rent)}`];
    if (b.elecMode === 'meter') lines.push(`• Electricity: ${inr(b.elecAmount)} (${fmtN.format(b.prev)} → ${fmtN.format(b.curr)} = ${fmtN.format(b.units)} units × ₹${fmtN.format(b.rate)})`);
    else if (b.elecMode === 'fixed' && b.elecAmount) lines.push(`• Electricity: ${inr(b.elecAmount)}`);
    if (b.water) lines.push(`• Water: ${inr(b.water)}`);
    if (b.maint) lines.push(`• Maintenance: ${inr(b.maint)}`);
    if (b.other) lines.push(`• ${b.otherLabel || 'Other'}: ${inr(b.other)}`);
    lines.push(`Total: ${inr(a.total)}`);
    if (a.paid > 0) lines.push(`Received so far: ${inr(a.paid)}`);
    const owe = Math.max(0, L.balance);
    if (prevDue > 0.004) lines.push(`Earlier dues: ${inr(prevDue)}`);
    if (owe > 0.004) {
      lines.push(``, `*Please pay ${inr(owe)} by ${dateLabel(dueDate(b.month, t.dueDay))}.*`);
      const link = upiLink(owe, `Rent ${monthLabel(b.month, true)} ${t.unit}`);
      if (db.settings.upi) lines.push(`UPI: ${db.settings.upi}`);
      if (link) lines.push(`Tap to pay: ${link}`);
    } else lines.push(``, `Fully paid. Thank you! 🙏`);
    lines.push(``, `Thanks,`, db.settings.name || 'Your landlord');
    return lines.join('\n');
  }
  function viewBill(id) {
    const b = db.bills.find(x => x.id === id); if (!b) return;
    const t = tenantById(b.tenantId), L = ledgerFor(t.id), a = L.alloc[b.id];
    const owe = Math.max(0, L.balance);
    const prevDue = r2(L.balance - a.due);
    const st = billStatus(b, a, t);
    $('#viewDlgTitle').textContent = `${t.unit}: ${monthLabel(b.month)}`;
    const link = upiLink(owe, `Rent ${monthLabel(b.month, true)} ${t.unit}`);
    const msg = billMessage(b, t, L);
    $('#viewBody').innerHTML = `<div class="row between"><p class="muted">${esc(t.name)} · due by ${dateLabel(dueDate(b.month, t.dueDay))}</p><span class="stamp ${st}">${STATUS_TEXT[st]}</span></div>
      <div class="breakdown">${breakdownHtml(b, 0, '').replace('</table>', '')}
        ${a.paid > 0 ? `<tr class="sub"><td>Received for this bill</td><td>− ${inr(a.paid)}</td></tr>` : ''}
        ${prevDue > 0.004 ? `<tr class="prev"><td>Earlier dues</td><td>+ ${inr(prevDue)}</td></tr>` : ''}
        ${L.balance < -0.004 ? `<tr class="sub"><td>Extra paid (advance)</td><td>${inr(-L.balance)}</td></tr>` : ''}
        <tr class="pay"><td>Left to pay</td><td>${inr(owe)}</td></tr></table></div>
      ${owe > 0.004 ? (link ? `<div class="qrwrap"><div class="qr" role="img" aria-label="UPI QR code for ${inr(owe)}">${qrSvg(link)}</div><p><b>Scan with any UPI app to pay ${inr(owe)}</b><br><span class="muted small">${esc(db.settings.upi)}</span></p></div>`
        : `<p class="alert">Add your UPI ID in Settings to put a pay link and QR code on bills. <button type="button" class="btn sm ghost" data-goto="settings">Settings</button></p>`) : ''}
      <details><summary class="small">Message preview</summary><pre class="msg">${esc(msg)}</pre></details>`;
    $('#viewFoot').innerHTML = `${t.phone ? `<a class="btn wa" href="${esc(waLink(t.phone, msg))}" target="_blank" rel="noopener">Send on WhatsApp</a>` : `<span class="muted small">Add the tenant's WhatsApp number to send directly.</span>`}
      <button type="button" class="btn ghost" data-copy-msg>Copy message</button><span class="grow"></span>
      ${owe > 0.004 ? `<button type="button" class="btn" data-pay="${t.id}">Record payment</button>` : `<button type="button" class="btn ghost" data-close>Done</button>`}`;
    $('#viewFoot [data-copy-msg]').onclick = () => copy(msg);
    openDlg($('#viewDlg'));
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copied'); }
    catch { const ta = document.createElement('textarea'); ta.value = text; document.body.append(ta); ta.select(); try { document.execCommand('copy'); toast('Copied'); } catch { toast('Copy failed'); } ta.remove(); }
  }

  // ---------- payments ----------
  let payCtx = null;
  function openPay(t, p) {
    payCtx = { tenant: t, pay: p || null };
    const L = ledgerFor(t.id);
    const owe = Math.max(0, r2(L.balance + (p ? p.amount : 0)));
    $('#payDlgTitle').textContent = p ? 'Edit payment' : 'Record payment';
    $('#pWho').innerHTML = `${esc(t.unit)} · ${esc(t.name)}. ${owe > 0 ? `Owes <b class="money">${inr(owe)}</b> in total.` : 'Nothing due right now: this will be kept as an advance.'}`;
    $('#pAmount').value = p ? p.amount : (owe > 0 ? owe : (t.rent || ''));
    $('#pDate').value = p ? p.date : today(); $('#pMode').value = p ? p.mode : 'UPI'; $('#pNote').value = p?.note || '';
    $('#pDelete').hidden = !p;
    payCtx.owe = owe; payLive();
    $$('dialog[open]').forEach(d => d !== $('#payDlg') && d.close());
    openDlg($('#payDlg')); $('#pAmount').focus(); $('#pAmount').select();
  }
  function payLive() {
    const amt = num($('#pAmount').value), el = $('#pStatus'), owe = payCtx.owe;
    if (!Number.isFinite(amt) || amt <= 0) { el.textContent = 'Enter the amount you received, in rupees.'; el.className = 'status warn'; return; }
    const left = r2(owe - amt);
    if (Math.abs(left) < 0.005) { el.textContent = 'Clears all dues ✓'; el.className = 'status ok'; }
    else if (left > 0) { el.textContent = `Part payment: ${inr(left)} will still be due.`; el.className = 'status warn'; }
    else { el.textContent = `${inr(-left)} more than due. It will be kept as an advance for next month.`; el.className = 'status ok'; }
    if (amt > 5000 && $('#pMode').value === 'Cash') el.textContent += ' Cash over ₹5,000: put a ₹1 revenue stamp on the receipt.';
  }
  ['pAmount', 'pMode'].forEach(id => $('#' + id).addEventListener('input', payLive));
  $('#payForm').addEventListener('submit', e => {
    e.preventDefault();
    const amt = num($('#pAmount').value), d = $('#pDate').value;
    if (!(amt > 0)) { payLive(); $('#pAmount').setAttribute('aria-invalid', 'true'); $('#pAmount').focus(); return; }
    if (!d) { $('#pStatus').textContent = 'Pick the date you received it.'; $('#pStatus').className = 'status bad'; return; }
    $('#pAmount').removeAttribute('aria-invalid');
    const p = payCtx.pay || { id: uid(), tenantId: payCtx.tenant.id, created: Date.now() };
    Object.assign(p, { amount: r2(amt), date: d, mode: $('#pMode').value, note: $('#pNote').value.trim() });
    if (!payCtx.pay) db.payments.push(p);
    save(); $('#payDlg').close(); render();
    const bal = ledgerFor(payCtx.tenant.id).balance;
    toast(`${inr(amt)} recorded. ${bal > 0.004 ? inr(bal) + ' still due.' : bal < -0.004 ? 'Advance ' + inr(-bal) + '.' : 'All clear ✓'}`);
    if ($('#ledgerDlg').open || payCtx.fromLedger) openLedger(payCtx.tenant);
  });
  $('#pDelete').addEventListener('click', () => {
    const p = payCtx?.pay; if (!p) return;
    if (!confirm(`Delete the ${inr(p.amount)} payment of ${dateLabel(p.date)}?`)) return;
    db.payments = db.payments.filter(x => x.id !== p.id); save(); $('#payDlg').close(); render(); openLedger(payCtx.tenant); toast('Payment deleted');
  });

  // ---------- ledger ----------
  function openLedger(t) {
    const L = ledgerFor(t.id);
    const rows = [];
    L.bills.forEach(b => rows.push({ k: b.month + '-' + pad(Math.min(t.dueDay || 5, 28)) + 'a', type: 'bill', b }));
    L.pays.forEach(p => rows.push({ k: p.date + 'b', type: 'pay', p }));
    rows.sort((a, b) => a.k.localeCompare(b.k));
    let run = 0;
    const tr = rows.map(r => {
      if (r.type === 'bill') {
        const tot = L.alloc[r.b.id].total; run = r2(run + tot);
        const st = billStatus(r.b, L.alloc[r.b.id], t);
        return `<tr><td>${monthLabel(r.b.month, true)}</td><td>Bill${r.b.elecMode === 'meter' ? ` <span class="muted small">(${fmtN.format(r.b.units)} units)</span>` : ''} <span class="stamp ${st}">${STATUS_TEXT[st]}</span></td><td class="r">${inr(tot)}</td><td class="r"></td><td class="r">${inr(run)}</td>
          <td><button type="button" class="btn sm ghost" data-view-bill="${r.b.id}">View</button></td></tr>`;
      }
      run = r2(run - r.p.amount);
      return `<tr class="payrow"><td>${dateLabel(r.p.date)}</td><td>Paid · ${esc(r.p.mode)}${r.p.note ? ` <span class="muted small">${esc(r.p.note)}</span>` : ''}</td><td class="r"></td><td class="r">${inr(r.p.amount)}</td><td class="r">${inr(run)}</td>
        <td><button type="button" class="btn sm ghost" data-edit-pay="${r.p.id}">Edit</button></td></tr>`;
    }).join('');
    const owe = L.balance;
    const refund = r2((t.deposit || 0) - owe);
    $('#ledgerDlgTitle').textContent = `${t.unit} · ${t.name}`;
    $('#ledgerBody').innerHTML = `<dl class="facts">
        <div><dt>Monthly rent</dt><dd class="money">${inr(t.rent || 0)}</dd></div>
        <div><dt>${owe < -0.004 ? 'Advance' : 'Balance due'}</dt><dd class="money" style="color:${owe > 0.004 ? 'var(--bad)' : 'var(--ok)'}">${inr(Math.abs(owe))}</dd></div>
        <div><dt>Deposit held</dt><dd class="money">${inr(t.deposit || 0)}</dd></div>
        <div><dt>Agreement</dt><dd>${t.end ? 'till ' + dateLabel(t.end) : 'no end date'}</dd></div>
        ${t.phone ? `<div><dt>WhatsApp</dt><dd>${esc(t.phone)}</dd></div>` : ''}
      </dl>
      ${rows.length ? `<div class="tablewrap"><table class="ledger"><thead><tr><th>When</th><th>What</th><th class="r">Billed</th><th class="r">Paid</th><th class="r">Balance</th><th></th></tr></thead><tbody>${tr}</tbody>
        <tfoot><tr><td></td><td><b>Totals</b></td><td class="r"><b>${inr(L.billed)}</b></td><td class="r"><b>${inr(L.paid)}</b></td><td class="r"><b>${inr(owe)}</b></td><td></td></tr></tfoot></table></div>
        <p class="muted small">Billed ${inr(L.billed)} − paid ${inr(L.paid)} = ${owe >= 0 ? 'due' : 'advance'} ${inr(Math.abs(owe))}. Payments clear the oldest bill first.</p>`
        : `<p class="empty">No bills or payments yet. Make the first bill from "This month".</p>`}
      <div class="settle"><b>If they move out today:</b> deposit ${inr(t.deposit || 0)} ${owe >= 0 ? `− dues ${inr(owe)}` : `+ advance ${inr(-owe)}`} = <b>${refund >= 0 ? 'refund ' + inr(refund) : 'they still owe ' + inr(-refund)}</b></div>
      ${t.notes ? `<p class="muted small">Notes: ${esc(t.notes)}</p>` : ''}`;
    $('#ledgerFoot').innerHTML = `<button type="button" class="btn ghost" data-edit-tenant="${t.id}">Edit tenant</button>
      <button type="button" class="btn ghost" data-receipts="${t.id}">Receipts</button><span class="grow"></span>
      ${t.movedOut ? '' : `<button type="button" class="btn" data-pay="${t.id}">Record payment</button>`}`;
    openDlg($('#ledgerDlg'));
  }

  // ---------- receipts ----------
  function fyStart(d = today()) { const [y, m] = d.split('-').map(Number); return m >= 4 ? y : y - 1; }
  function prepReceipts() {
    const ts = db.tenants;
    $('#receiptsEmpty').hidden = ts.length > 0; $('#receiptForm').hidden = ts.length === 0;
    if (!ts.length) { $('#receiptPreview').hidden = true; return; }
    const sel = $('#rTenant'), cur = sel.value;
    sel.innerHTML = ts.map(t => `<option value="${t.id}">${esc(t.unit)} · ${esc(t.name)}${t.movedOut ? ' (moved out)' : ''}</option>`).join('');
    if (ts.some(t => t.id === cur)) sel.value = cur;
    if (!$('#rFrom').value) setRange('fy');
    receiptLive();
  }
  function setRange(r) {
    const nowM = monthOf(today()), fy = fyStart();
    let from, to;
    if (r === 'fy') { from = `${fy}-04`; to = nowM; }
    else if (r === 'fyprev') { from = `${fy - 1}-04`; to = `${fy}-03`; }
    else if (r === '3') { from = addMonths(nowM, -2); to = nowM; }
    else { from = to = nowM; }
    const t = tenantById($('#rTenant').value);
    if (t?.start && monthOf(t.start) > from) from = monthOf(t.start);
    if (from > to) from = to;
    $('#rFrom').value = from; $('#rTo').value = to; receiptLive();
  }
  $$('[data-range]').forEach(b => b.addEventListener('click', () => setRange(b.dataset.range)));
  function receiptMonths() {
    const from = $('#rFrom').value, to = $('#rTo').value; const out = [];
    if (!from || !to || from > to) return out;
    for (let m = from; m <= to && out.length < 36; m = addMonths(m, 1)) out.push(m);
    return out;
  }
  function buildReceipts() {
    const t = tenantById($('#rTenant').value); if (!t) return { t, list: [] };
    const kind = $('#rKind').value, inc = $('#rUnrecorded').checked;
    const L = ledgerFor(t.id); const list = []; const skipped = [];
    for (const m of receiptMonths()) {
      const b = L.bills.find(x => x.month === m);
      if (b) {
        const a = L.alloc[b.id];
        if (a.paid <= 0) { skipped.push(m); continue; }
        const amount = kind === 'rent' ? Math.min(b.rent, a.paid) : a.paid;
        const last = a.paidWith[a.paidWith.length - 1];
        const modes = [...new Set(a.paidWith.map(p => p.mode))].join(' + ');
        list.push({ m, amount: r2(amount), date: last?.date || '', mode: modes, partial: a.due > 0.004, recorded: true, b });
      } else if (inc && (!t.start || monthOf(t.start) <= m) && (!t.movedOut || monthOf(t.movedOut) >= m)) {
        list.push({ m, amount: r2(t.rent || 0), date: '', mode: '', recorded: false });
      } else skipped.push(m);
    }
    return { t, list, skipped, kind };
  }
  function receiptLive() {
    const el = $('#rStatus'); const ms = receiptMonths();
    if ($('#rFrom').value && $('#rTo').value && $('#rFrom').value > $('#rTo').value) { el.textContent = '"From" month is after "To" month.'; el.className = 'status bad'; return; }
    const { t, list, skipped } = buildReceipts(); if (!t) return;
    const total = list.reduce((s, x) => s + x.amount, 0);
    let msg = `${list.length} receipt${list.length === 1 ? '' : 's'}, total ${inr(total)}`;
    const unrec = list.filter(x => !x.recorded).length;
    if (unrec) msg += ` (${unrec} month${unrec === 1 ? '' : 's'} at monthly rent ${inr(t.rent || 0)}, not recorded here)`;
    if (skipped.length) msg += `. Skipped ${skipped.length} unpaid or unrecorded month${skipped.length === 1 ? '' : 's'}: ${skipped.map(m => monthLabel(m, true)).join(', ')}`;
    const yearly = (t.rent || 0) * 12;
    let cls = 'status ok';
    if (yearly > 100000 && !db.settings.pan) { msg += `. Rent is ${inr(yearly)}/yr, over ₹1 lakh, so add your PAN in Settings or the employer may reject these.`; cls = 'status warn'; }
    if (!db.settings.name) { msg += '. Add your name in Settings: it is printed as the landlord.'; cls = 'status warn'; }
    if (ms.length >= 36) msg += ' (max 36 months at a time)';
    el.textContent = /[.)]$/.test(msg) && msg.endsWith('.') ? msg : msg + '.'; el.className = cls;
  }
  ['rTenant', 'rKind', 'rFrom', 'rTo', 'rUnrecorded'].forEach(id => $('#' + id).addEventListener('input', () => { $('#receiptPreview').hidden = true; receiptLive(); }));
  $('#rTenant').addEventListener('change', () => setRange('fy'));
  function words(n) {
    n = Math.round(n);
    if (n === 0) return 'Zero';
    const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const two = x => x < 20 ? a[x] : tens[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : '');
    const three = x => (x >= 100 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : '') + (x % 100 ? two(x % 100) : '');
    const parts = []; const cr = Math.floor(n / 1e7); n %= 1e7; const l = Math.floor(n / 1e5); n %= 1e5; const th = Math.floor(n / 1000); n %= 1000;
    if (cr) parts.push(three(cr) + ' Crore'); if (l) parts.push(two(l) + ' Lakh'); if (th) parts.push(two(th) + ' Thousand'); if (n) parts.push(three(n));
    return parts.join(' ');
  }
  $('#receiptForm').addEventListener('submit', e => {
    e.preventDefault();
    const { t, list, kind } = buildReceipts();
    if (!t) return;
    if (!list.length) { $('#rStatus').textContent = 'No paid months in this range. Record payments first, or tick "Include months not recorded".'; $('#rStatus').className = 'status bad'; return; }
    const s = db.settings, addr = t.address || s.address;
    const total = list.reduce((a, x) => a + x.amount, 0);
    $('#rpTitle').textContent = `${list.length} receipt${list.length === 1 ? '' : 's'} · ${inr(total)}`;
    $('#receiptSheets').innerHTML = list.map((x, i) => {
      const [y, m] = x.m.split('-').map(Number);
      const from = `1 ${monthLabel(x.m)}`, to = `${lastDay(x.m)} ${monthLabel(x.m)}`;
      const needStamp = x.amount > 5000 && (!x.mode || /Cash/.test(x.mode));
      const no = `${(t.unit || 'R').replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase()}-${y}${pad(m)}`;
      return `<article class="receipt"><h4>Rent Receipt</h4>
        <div class="rno"><span>No. ${esc(no)}</span><span>Date: ${x.date ? dateLabel(x.date) : '____________'}</span></div>
        <p>Received with thanks from <span class="fill">${esc(t.name)}</span> a sum of <span class="fill">₹${fmtN.format(x.amount)}</span>
          (<i>Rupees ${words(x.amount)} only</i>) towards ${kind === 'rent' ? 'rent' : 'rent and charges'} for the period
          <span class="fill">${from}</span> to <span class="fill">${to}</span> for the premises at
          <span class="fill">${esc(t.unit)}${addr ? ', ' + esc(addr) : ''}</span>.</p>
        <p>Paid by: <span class="fill">${esc(x.mode || '__________')}</span>${x.partial ? ' <span class="note">(part payment)</span>' : ''}</p>
        <div class="amtbox">₹ ${fmtN.format(x.amount)}</div>
        <div class="sig">
          ${needStamp ? '<div class="rstamp">Affix ₹1 revenue stamp</div>' : '<span></span>'}
          <div class="line">${esc(s.name || 'Landlord')}${s.pan ? `<br>PAN: ${esc(s.pan.toUpperCase())}` : ''}<br>(Landlord's signature)</div>
        </div></article>`;
    }).join('');
    $('#receiptPreview').hidden = false;
    $('#receiptPreview').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#shareReceiptBtn').onclick = () => {
      const txt = `Rent receipts for ${t.name} (${t.unit})\n${list.map(x => `• ${monthLabel(x.m)}: ${inr(x.amount)}${x.date ? ' paid ' + dateLabel(x.date) : ''}`).join('\n')}\nTotal: ${inr(total)}\n${s.name ? '— ' + s.name : ''}${s.pan ? ' (PAN ' + s.pan.toUpperCase() + ')' : ''}`;
      if (t.phone) window.open(waLink(t.phone, txt), '_blank', 'noopener'); else copy(txt);
    };
  });
  $('#printBtn').addEventListener('click', () => window.print());

  // ---------- settings ----------
  function loadSettings() {
    const s = db.settings; $('#sName').value = s.name; $('#sPhone').value = s.phone; $('#sAddress').value = s.address; $('#sUpi').value = s.upi; $('#sPan').value = s.pan;
    $('#sStatus').textContent = '';
  }
  $('#settingsForm').addEventListener('submit', e => {
    e.preventDefault();
    const upi = $('#sUpi').value.trim(), pan = $('#sPan').value.trim().toUpperCase(), st = $('#sStatus');
    if (upi && !/^[\w.\-]{2,}@[\w.\-]{2,}$/.test(upi)) { st.textContent = 'UPI ID looks wrong. It should look like name@okhdfcbank or 98xxxxxxxx@ybl.'; st.className = 'status bad'; $('#sUpi').focus(); return; }
    if (pan && !/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) { st.textContent = 'PAN should be 10 characters: 5 letters, 4 numbers, 1 letter (e.g. ABCDE1234F).'; st.className = 'status bad'; $('#sPan').focus(); return; }
    Object.assign(db.settings, { name: $('#sName').value.trim(), phone: $('#sPhone').value.trim(), address: $('#sAddress').value.trim(), upi, pan });
    save(); st.textContent = 'Saved ✓'; st.className = 'status ok'; render();
  });
  $('#sPan').addEventListener('input', e => e.target.value = e.target.value.toUpperCase());

  // backup
  function download(name, text, type) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  $('#exportJson').addEventListener('click', () => { download(`kirayabook-backup-${today()}.json`, JSON.stringify(db, null, 2), 'application/json'); $('#bStatus').textContent = 'Backup downloaded.'; $('#bStatus').className = 'status ok'; });
  $('#importJson').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return; const st = $('#bStatus');
    try {
      const d = JSON.parse(await f.text());
      if (!d || !Array.isArray(d.tenants) || !Array.isArray(d.bills) || !Array.isArray(d.payments)) throw new Error('shape');
      if (!confirm(`Replace everything here with this backup? It has ${d.tenants.length} tenants, ${d.bills.length} bills and ${d.payments.length} payments.`)) return;
      db = Object.assign(blank(), d); db.settings = Object.assign(blank().settings, d.settings); save(); render(); loadSettings();
      st.textContent = 'Backup restored ✓'; st.className = 'status ok';
    } catch { st.textContent = 'That file is not a Kirayabook backup.'; st.className = 'status bad'; }
    e.target.value = '';
  });
  $('#exportCsv').addEventListener('click', () => {
    const q = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const rows = [['Tenant', 'Unit', 'Type', 'Month / Date', 'Rent', 'Electricity', 'Units', 'Water', 'Maintenance', 'Other', 'Other for', 'Bill total', 'Paid', 'Mode', 'Note']];
    db.tenants.forEach(t => {
      db.bills.filter(b => b.tenantId === t.id).sort((a, b) => a.month.localeCompare(b.month)).forEach(b => rows.push([t.name, t.unit, 'Bill', b.month, b.rent, b.elecAmount, b.units ?? '', b.water, b.maint, b.other, b.otherLabel, billTotal(b), '', '', '']));
      db.payments.filter(p => p.tenantId === t.id).sort((a, b) => a.date.localeCompare(b.date)).forEach(p => rows.push([t.name, t.unit, 'Payment', p.date, '', '', '', '', '', '', '', '', p.amount, p.mode, p.note]));
    });
    if (rows.length === 1) { $('#bStatus').textContent = 'Nothing to export yet.'; $('#bStatus').className = 'status warn'; return; }
    download(`kirayabook-ledger-${today()}.csv`, '\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n'), 'text/csv');
    $('#bStatus').textContent = 'CSV downloaded. Opens in Excel or Google Sheets.'; $('#bStatus').className = 'status ok';
  });
  $('#wipeBtn').addEventListener('click', () => {
    if (!confirm('Erase all tenants, bills, payments and settings from this device? Download a backup first if unsure.')) return;
    db = blank(); save(); render(); loadSettings(); toast('Everything erased'); showTab('month');
  });

  // sample data
  function loadSample() {
    if (db.tenants.length && !confirm('Replace your current data with sample data?')) return;
    const nowM = monthOf(today());
    const m = k => addMonths(nowM, k);
    const t1 = { id: uid(), name: 'Rahul Verma', unit: 'Room 1 (ground floor)', phone: '9876543210', address: '', rent: 9000, dueDay: 5, deposit: 18000, start: `${m(-7)}-01`, end: '', elecMode: 'meter', rate: 8, startReading: 10450, elecFixed: 0, water: 200, maint: 0, notes: 'Aadhaar copy and police verification done.' };
    t1.end = end11(t1.start);
    const t2 = { id: uid(), name: 'Priya Nair', unit: 'Flat 2B', phone: '9123456780', address: '', rent: 15000, dueDay: 7, deposit: 45000, start: `${m(-14)}-10`, end: `${m(1)}-09`, elecMode: 'meter', rate: 7.5, startReading: 3120, elecFixed: 0, water: 0, maint: 750, notes: '' };
    const t3 = { id: uid(), name: 'Sharma Kirana Store', unit: 'Shop (front)', phone: '', address: '', rent: 12000, dueDay: 10, deposit: 36000, start: `${m(-20)}-01`, end: `${m(4)}-30`, elecMode: 'none', rate: 0, startReading: null, elecFixed: 0, water: 0, maint: 0, notes: 'Pays own electricity board bill.' };
    t3.end = `${m(4)}-${pad(lastDay(m(4)))}`;
    db = blank();
    db.settings = { name: 'Sunita Sharma', phone: '9811122233', address: '14, Gali No. 3, Sector 9, Rohini, Delhi 110085', upi: 'sunita.sample@okaxis', pan: '' };
    db.tenants = [t1, t2, t3];
    let r1 = 10450, r2v = 3120 + 1800;
    const used1 = [118, 96, 104, 131, 152, 140], used2 = [210, 185, 172, 198, 240, 226];
    for (let k = -5; k <= 0; k++) {
      const i = k + 5;
      const b1 = { id: uid(), tenantId: t1.id, month: m(k), rent: 9000, elecMode: 'meter', prev: r1, curr: r1 + used1[i], rate: 8, water: 200, maint: 0, other: 0, otherLabel: '' };
      b1.units = used1[i]; b1.elecAmount = r2(b1.units * 8); r1 = b1.curr;
      const b2 = { id: uid(), tenantId: t2.id, month: m(k), rent: 15000, elecMode: 'meter', prev: r2v, curr: r2v + used2[i], rate: 7.5, water: 0, maint: 750, other: 0, otherLabel: '' };
      b2.units = used2[i]; b2.elecAmount = r2(b2.units * 7.5); r2v = b2.curr;
      const b3 = { id: uid(), tenantId: t3.id, month: m(k), rent: 12000, elecMode: 'none', elecAmount: 0, water: 0, maint: 0, other: 0, otherLabel: '' };
      db.bills.push(b1, b2, b3);
      if (k < 0) {
        db.payments.push({ id: uid(), tenantId: t1.id, date: `${m(k)}-04`, amount: billTotal(b1), mode: 'UPI', note: '' });
        db.payments.push({ id: uid(), tenantId: t2.id, date: `${m(k)}-06`, amount: billTotal(b2), mode: 'Bank transfer', note: '' });
        db.payments.push({ id: uid(), tenantId: t3.id, date: `${m(k)}-09`, amount: 12000, mode: 'Cash', note: '' });
      }
    }
    // Current month: Priya has paid part, the shop paid in full, Rahul not yet
    t1.startReading = 10450;
    db.payments.push({ id: uid(), tenantId: t2.id, date: `${m(0)}-02`, amount: 10000, mode: 'UPI', note: 'Rest after salary' });
    db.payments.push({ id: uid(), tenantId: t3.id, date: `${m(0)}-01`, amount: 12000, mode: 'Cash', note: '' });
    // Rahul's latest bill: remove so the user can try the meter flow
    db.bills = db.bills.filter(b => !(b.tenantId === t1.id && b.month === m(0)));
    save(); curMonth = nowM; showTab('month'); toast('Sample data loaded. Try "Make bill" for Room 1.');
  }

  // ---------- global click delegation ----------
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-action],[data-new-bill],[data-edit-bill],[data-view-bill],[data-pay],[data-ledger],[data-edit-tenant],[data-edit-pay],[data-goto],[data-receipts]');
    if (!el) return;
    const d = el.dataset;
    if (d.action === 'add-tenant') openTenant(null);
    else if (d.action === 'sample') loadSample();
    else if (d.newBill) { const t = tenantById(d.newBill); if (t) openBill(t, null, curMonth); }
    else if (d.editBill) { const b = db.bills.find(x => x.id === d.editBill); if (b) { closeAll(); openBill(tenantById(b.tenantId), b); } }
    else if (d.viewBill) { const b = db.bills.find(x => x.id === d.viewBill); if (b) { closeAll(); viewBill(b.id); } }
    else if (d.pay) { const t = tenantById(d.pay); if (t) { const fromLedger = !!el.closest('#ledgerDlg'); openPay(t); payCtx.fromLedger = fromLedger; } }
    else if (d.ledger) { const t = tenantById(d.ledger); if (t) openLedger(t); }
    else if (d.editTenant) { const t = tenantById(d.editTenant); if (t) { closeAll(); openTenant(t); } }
    else if (d.editPay) { const p = db.payments.find(x => x.id === d.editPay); if (p) { const t = tenantById(p.tenantId); openPay(t, p); payCtx.fromLedger = true; } }
    else if (d.goto) { closeAll(); showTab(d.goto); }
    else if (d.receipts) { closeAll(); showTab('receipts'); $('#rTenant').value = d.receipts; setRange('fy'); }
  });
  const closeAll = () => $$('dialog[open]').forEach(d => d.close());

  $('#prevMonth').addEventListener('click', () => { curMonth = addMonths(curMonth, -1); renderMonth(); });
  $('#nextMonth').addEventListener('click', () => { curMonth = addMonths(curMonth, 1); renderMonth(); });

  render();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
