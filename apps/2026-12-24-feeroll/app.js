/* Feeroll — tuition fee & attendance book. All data stays in this browser (localStorage). */
(() => {
  'use strict';

  const KEY = 'feeroll.v1';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const round2 = n => Math.round(n * 100) / 100;
  const inr = n => '₹' + round2(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const pad = n => String(n).padStart(2, '0');
  const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const thisMonth = () => todayISO().slice(0, 7);
  const addMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  const monthLabel = (m, long = false) => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleDateString('en-IN', { month: long ? 'long' : 'short', year: 'numeric' }); };
  const dateLabel = d => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); };
  const monthsBetween = (a, b) => { const out = []; if (!a || !b || a > b) return out; let m = a; while (m <= b && out.length < 600) { out.push(m); m = addMonth(m, 1); } return out; };
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const isMonth = s => /^\d{4}-(0[1-9]|1[0-2])$/.test(s || '');
  const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

  const TPL_EN = 'Namaste {guardian}, a gentle reminder that {student}\'s tuition fee of {amount} for {month} is pending.\nYou can pay by UPI to {upi}.\nThank you! — {tutor}';
  const TPL_HI = 'नमस्ते {guardian} जी, {student} की {month} की ट्यूशन फीस {amount} बाकी है।\nUPI से भुगतान करें: {upi}\nधन्यवाद! — {tutor}';

  // ---------- parsing (what normal people type) ----------
  // Accepts "1500", "1,500", "₹1500", "Rs. 1500", "1.5k"
  function parseAmount(raw) {
    let s = String(raw ?? '').trim().toLowerCase().replace(/₹|rs\.?|inr|\/-|,|\s/g, '');
    if (!s) return { ok: false, empty: true, msg: 'Enter an amount in rupees, e.g. 1500' };
    let mult = 1;
    if (/k$/.test(s)) { mult = 1000; s = s.slice(0, -1); }
    if (!/^\d*\.?\d+$/.test(s)) return { ok: false, msg: 'Use numbers only, e.g. 1500 (no % or letters)' };
    const n = round2(parseFloat(s) * mult);
    if (!(n > 0)) return { ok: false, msg: 'Amount must be more than ₹0' };
    if (n > 10000000) return { ok: false, msg: 'That looks too large — check the amount' };
    return { ok: true, n };
  }
  // Indian mobiles: 10 digits starting 6–9; adds country code for WhatsApp
  function normPhone(raw) {
    let d = String(raw || '').replace(/\D/g, '');
    if (!d) return { ok: true, empty: true, wa: '' };
    const cc = (db.settings.cc || '91').replace(/\D/g, '') || '91';
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    if (d.length === 10) return { ok: true, wa: cc + d, pretty: `+${cc} ${d.slice(0, 5)} ${d.slice(5)}`, warn: cc === '91' && !/^[6-9]/.test(d) };
    if (d.length > 10 && d.length <= 15) return { ok: true, wa: d, pretty: '+' + d };
    return { ok: false, msg: `That's ${d.length} digits — enter a 10-digit mobile number (we add +${cc} for WhatsApp)` };
  }
  const validUpi = s => /^[a-z0-9.\-_]{2,256}@[a-z][a-z0-9.\-]{1,64}$/i.test((s || '').trim());

  // ---------- storage ----------
  function blank() {
    return { v: 1, settings: { tutor: '', upi: '', cc: '91', template: TPL_EN }, batches: [], students: [], payments: [], attendance: {}, receiptSeq: 1 };
  }
  function sanitize(d) {
    const b = blank();
    if (!d || typeof d !== 'object') return b;
    b.settings = Object.assign(b.settings, d.settings || {});
    b.batches = Array.isArray(d.batches) ? d.batches.filter(x => x && x.id && x.name) : [];
    b.students = Array.isArray(d.students) ? d.students.filter(x => x && x.id && x.name && isMonth(x.start)).map(x => ({ ...x, fee: Number(x.fee) || 0 })) : [];
    b.payments = Array.isArray(d.payments) ? d.payments.filter(x => x && x.id && x.studentId && isMonth(x.month) && Number(x.amount) > 0).map(x => ({ ...x, amount: Number(x.amount) })) : [];
    b.attendance = d.attendance && typeof d.attendance === 'object' ? d.attendance : {};
    b.receiptSeq = Math.max(1, Number(d.receiptSeq) || 1, ...b.payments.map(p => (Number(p.receiptNo) || 0) + 1));
    return b;
  }
  function load() { try { return sanitize(JSON.parse(localStorage.getItem(KEY))); } catch { return blank(); } }
  let db = load();
  let saveFailed = false;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); saveFailed = false; }
    catch { if (!saveFailed) toast('Could not save — browser storage is full or blocked. Export a backup.'); saveFailed = true; }
  }

  // ---------- money logic ----------
  const student = id => db.students.find(s => s.id === id);
  const batch = id => db.batches.find(b => b.id === id);
  function classesIn(s, m) {
    const dates = new Set(); // one class per day, even if marked in two batches
    for (const [k, ids] of Object.entries(db.attendance)) {
      const date = k.split('|')[1] || '';
      if (date.startsWith(m + '-') && Array.isArray(ids) && ids.includes(s.id)) dates.add(date);
    }
    return dates.size;
  }
  function billed(s, m) { return m >= s.start && !(s.status === 'stopped' && s.leftFrom && m >= s.leftFrom); }
  function feeFor(s, m) {
    if (!billed(s, m)) return 0;
    return s.feeType === 'perclass' ? round2(s.fee * classesIn(s, m)) : s.fee;
  }
  function monthInfo(s, m) {
    const due = feeFor(s, m);
    let cash = 0, waived = 0;
    for (const p of db.payments) if (p.studentId === s.id && p.month === m) { if (p.method === 'Waived') waived += p.amount; else cash += p.amount; }
    const collected = Math.min(cash, due);
    const waivedPart = Math.min(waived, due - collected);
    const pending = round2(due - collected - waivedPart);
    const extra = round2(Math.max(0, cash + waived - due));
    let state = 'off';
    if (!billed(s, m)) state = (cash + waived) > 0 ? 'paid' : 'off';
    else if (due === 0) state = (cash + waived) > 0 ? 'paid' : 'zero';
    else if (pending <= 0) state = 'paid';
    else if (cash + waived > 0) state = 'part';
    else state = 'due';
    return { due, cash: round2(cash), waived: round2(waived), collected: round2(collected), waivedPart: round2(waivedPart), pending, extra, state };
  }
  // Running balance up to (and including) month `upto`: dues billed minus everything paid for those months.
  // Payments tagged to future months count as advance.
  function balance(s, upto = thisMonth()) {
    let due = 0, paid = 0;
    for (const m of monthsBetween(s.start, upto)) due += feeFor(s, m);
    for (const p of db.payments) if (p.studentId === s.id) paid += p.amount;
    return round2(due - paid);
  }
  function olderPending(s, m) { // pending from months before m
    let t = 0;
    for (const mm of monthsBetween(s.start, addMonth(m, -1))) t += monthInfo(s, mm).pending;
    return round2(t);
  }
  function feeText(s) { return s.feeType === 'perclass' ? `${inr(s.fee)} per class` : `${inr(s.fee)}/month`; }

  // ---------- UI state ----------
  let view = 'fees';
  let month = thisMonth();
  let feeFilter = 'all';
  let query = '';
  let attBatch = null;
  let attDate = todayISO();

  // ---------- toast ----------
  let toastTimer;
  function toast(msg, undoFn) {
    const t = $('#toast');
    t.innerHTML = `<span>${esc(msg)}</span>` + (undoFn ? '<button type="button">Undo</button>' : '');
    t.hidden = false;
    if (undoFn) t.querySelector('button').onclick = () => { undoFn(); t.hidden = true; };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, undoFn ? 6000 : 3000);
  }

  // ---------- routing ----------
  function setView(v) {
    view = v;
    $$('.tabs button').forEach(b => { if (b.dataset.view === v) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (location.hash !== '#' + v) history.replaceState(null, '', '#' + v);
    const main = $('#main');
    main.classList.add('anim');
    render();
    setTimeout(() => main.classList.remove('anim'), 400);
    window.scrollTo(0, 0);
  }
  $$('.tabs button').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));

  function render() {
    $('#tutorName').textContent = db.settings.tutor || 'Fee & attendance book';
    const main = $('#main');
    if (view === 'fees') main.innerHTML = viewFees();
    else if (view === 'students') main.innerHTML = viewStudents();
    else if (view === 'attendance') main.innerHTML = viewAttendance();
    else main.innerHTML = viewSettings();
    bindView();
  }

  // ---------- empty state ----------
  function emptyStart() {
    return `<div class="empty">
      <svg viewBox="0 0 64 64" aria-hidden="true"><rect x="10" y="6" width="40" height="52" rx="5" fill="var(--ink)"/><path d="M19 6v52" stroke="var(--margin)" stroke-width="3"/><path d="M25 22h17M25 31h17M25 40h10" stroke="var(--paper)" stroke-width="3" stroke-linecap="round"/><circle cx="48" cy="48" r="11" fill="var(--marigold)"/><path d="M43.5 48l3 3 6-6.5" stroke="#1f2b5c" stroke-width="3" fill="none" stroke-linecap="round"/></svg>
      <h2>Your fee register, minus the register</h2>
      <p>Know who has paid this month, remind parents on WhatsApp with your UPI ID, and hand out receipts — all from your phone. Nothing is uploaded.</p>
      <ol class="steps"><li>Add your students and their monthly fee</li><li>Tap <b>+ Payment</b> when a parent pays</li><li>Tap <b>Remind</b> for anyone still pending</li></ol>
      <div class="btnrow"><button type="button" class="btn primary" data-act="add-student">+ Add first student</button><button type="button" class="btn" data-act="sample">Try with sample data</button></div>
    </div>`;
  }

  // ---------- FEES view ----------
  function viewFees() {
    if (!db.students.length) return emptyStart();
    const rows = db.students.map(s => ({ s, i: monthInfo(s, month), older: olderPending(s, month) }));
    const billedRows = rows.filter(r => billed(r.s, month));
    const exp = round2(billedRows.reduce((a, r) => a + r.i.due, 0));
    const col = round2(billedRows.reduce((a, r) => a + r.i.collected, 0));
    const wv = round2(billedRows.reduce((a, r) => a + r.i.waivedPart, 0));
    const pen = round2(billedRows.reduce((a, r) => a + r.i.pending, 0));
    const extra = round2(rows.reduce((a, r) => a + r.i.extra, 0));
    const receivedInMonth = round2(db.payments.filter(p => p.method !== 'Waived' && (p.date || '').startsWith(month)).reduce((a, p) => a + p.amount, 0));
    const pct = x => exp > 0 ? (x / exp * 100).toFixed(2) : 0;
    const paidCount = billedRows.filter(r => r.i.state === 'paid').length;
    const perClassZero = billedRows.filter(r => r.s.feeType === 'perclass' && r.i.due === 0).length;

    let list = rows.filter(r => billed(r.s, month) || r.i.cash + r.i.waived > 0);
    if (feeFilter === 'pending') list = list.filter(r => r.i.pending > 0);
    if (feeFilter === 'paid') list = list.filter(r => r.i.state === 'paid');
    if (query) list = list.filter(r => r.s.name.toLowerCase().includes(query) || (r.s.guardian || '').toLowerCase().includes(query));
    const order = { due: 0, part: 1, zero: 2, paid: 3, off: 4 };
    list.sort((a, b) => order[a.i.state] - order[b.i.state] || a.s.name.localeCompare(b.s.name));
    const notBilled = rows.length - billedRows.length;
    const isNow = month === thisMonth();

    return `
    <div class="monthbar">
      <button type="button" class="nav" data-act="prev" aria-label="Previous month">‹</button>
      <h1 aria-live="polite">${monthLabel(month, true)}</h1>
      <button type="button" class="nav" data-act="next" aria-label="Next month">›</button>
    </div>
    ${isNow ? '' : '<p class="sub" style="text-align:center;margin:-8px 0 12px"><button type="button" class="btn sm ghost" data-act="today">Back to this month</button></p>'}
    <section class="summary" aria-label="Fee summary for ${monthLabel(month, true)}">
      <div class="stats">
        <div class="stat"><small>Expected</small><b>${inr(exp)}</b></div>
        <div class="stat collected"><small>Collected</small><b>${inr(col)}</b></div>
        <div class="stat pending"><small>Pending</small><b>${inr(pen)}</b></div>
      </div>
      <div class="bar" role="img" aria-label="${exp > 0 ? Math.round((col + wv) / exp * 100) : 0}% of this month's fees settled"><i class="c" style="width:${pct(col)}%"></i><i class="w" style="width:${pct(wv)}%"></i></div>
      <p class="eq">Collected <b>${inr(col)}</b>${wv > 0 ? ` + waived <b>${inr(wv)}</b>` : ''} + pending <b>${inr(pen)}</b> = expected <b>${inr(exp)}</b> · ${paidCount} of ${billedRows.length} paid</p>
      ${extra > 0 ? `<p class="extra">+ ${inr(extra)} paid above this month's fee (kept as advance on their balance).</p>` : ''}
      ${perClassZero ? `<p class="extra">${perClassZero} per-class student${perClassZero > 1 ? 's have' : ' has'} no classes marked yet this month — mark attendance to bill them.</p>` : ''}
      <p class="extra">Money received during ${monthLabel(month)} (for any month): <b>${inr(receivedInMonth)}</b></p>
    </section>
    <div class="toolbar">
      <div class="chips" role="group" aria-label="Filter">
        ${[['all', 'All'], ['pending', 'Pending'], ['paid', 'Paid']].map(([k, l]) => `<button type="button" class="chip" data-filter="${k}" aria-pressed="${feeFilter === k}">${l}</button>`).join('')}
      </div>
      <input class="search" type="search" placeholder="Search student or parent" aria-label="Search students" value="${esc(query)}">
      <button type="button" class="btn sm gold" data-act="pay" ${db.students.length ? '' : 'disabled'}>+ Payment</button>
    </div>
    ${list.length ? `<ul class="list two">${list.map(r => feeRow(r)).join('')}</ul>` :
      `<div class="empty"><h2>${feeFilter === 'pending' && !query ? 'Everyone has paid 🎉' : 'Nobody here'}</h2><p>${query ? 'No student matches that search.' : feeFilter === 'pending' ? `All fees for ${monthLabel(month)} are settled.` : feeFilter === 'paid' ? 'No one has paid for this month yet.' : `No one is billed for ${monthLabel(month)}. Fees start from each student's start month.`}</p></div>`}
    ${notBilled ? `<p class="fine" style="margin-top:12px">${notBilled} student${notBilled > 1 ? 's are' : ' is'} not billed for ${monthLabel(month)} (not started yet or stopped coming).</p>` : ''}`;
  }
  function pillFor(i) {
    if (i.state === 'paid') return `<span class="pill paid">✓ Paid${i.extra > 0 ? ` +${inr(i.extra)}` : ''}</span>`;
    if (i.state === 'part') return `<span class="pill part">${inr(i.pending)} left</span>`;
    if (i.state === 'due') return `<span class="pill due">${inr(i.pending)} due</span>`;
    if (i.state === 'zero') return '<span class="pill off">No classes yet</span>';
    return '<span class="pill off">Not billed</span>';
  }
  function feeRow({ s, i, older }) {
    const b = batch(s.batchId);
    const bal = balance(s, month);
    const remind = i.pending > 0 || older > 0;
    return `<li class="item">
      <div class="who"><button type="button" class="name" data-open="${s.id}">${esc(s.name)}</button>
        <div class="meta">${b ? esc(b.name) + ' · ' : ''}${s.feeType === 'perclass' ? `${classesIn(s, month)} class${classesIn(s, month) === 1 ? '' : 'es'} × ${inr(s.fee)}` : inr(s.fee) + '/month'}</div></div>
      ${pillFor(i)}
      ${older > 0 ? `<p class="older">+ ${inr(older)} pending from earlier months</p>` : bal < 0 ? `<p class="older adv">${inr(-bal)} paid in advance</p>` : ''}
      <div class="acts">
        <button type="button" class="btn sm" data-pay="${s.id}">+ Payment</button>
        ${remind ? `<button type="button" class="btn sm" data-remind="${s.id}">Remind</button>` : ''}
      </div></li>`;
  }

  // ---------- STUDENTS view ----------
  function viewStudents() {
    const head = `<div class="view-head"><div><h1>Students</h1><p class="sub">${db.students.filter(s => s.status !== 'stopped').length} studying · ${db.students.filter(s => s.status === 'stopped').length} stopped</p></div>
      <button type="button" class="btn primary" data-act="add-student">+ Add student</button></div>`;
    if (!db.students.length) return head + emptyStart();
    let list = [...db.students];
    if (query) list = list.filter(s => s.name.toLowerCase().includes(query) || (s.guardian || '').toLowerCase().includes(query));
    list.sort((a, b) => (a.status === 'stopped') - (b.status === 'stopped') || a.name.localeCompare(b.name));
    return head + `<div class="toolbar"><input class="search" type="search" placeholder="Search student or parent" aria-label="Search students" value="${esc(query)}"></div>
      ${list.length ? `<ul class="list two">${list.map(s => {
        const bal = balance(s); const b = batch(s.batchId);
        return `<li class="item"><div class="who"><button type="button" class="name" data-open="${s.id}">${esc(s.name)}${s.status === 'stopped' ? '<span class="tag">stopped</span>' : ''}</button>
          <div class="meta">${b ? esc(b.name) + ' · ' : ''}${feeText(s)}${s.guardian ? ' · ' + esc(s.guardian) : ''}</div></div>
          ${bal > 0 ? `<span class="pill due">${inr(bal)} due</span>` : bal < 0 ? `<span class="pill paid">${inr(-bal)} advance</span>` : '<span class="pill paid">✓ Clear</span>'}
          <div class="acts"><button type="button" class="btn sm" data-open="${s.id}">Open</button><button type="button" class="btn sm" data-edit="${s.id}">Edit</button></div></li>`;
      }).join('')}</ul>` : '<div class="empty"><p>No student matches that search.</p></div>'}`;
  }

  // ---------- ATTENDANCE view ----------
  function attKey() { return `${attBatch || 'all'}|${attDate}`; }
  function viewAttendance() {
    const head = `<div class="view-head"><div><h1>Attendance</h1><p class="sub">Tick who came. Per-class students are billed from this.</p></div></div>`;
    const active = db.students.filter(s => s.status !== 'stopped' && attDate.slice(0, 7) >= s.start);
    if (!db.students.length) return head + emptyStart();
    if (attBatch && !batch(attBatch)) attBatch = null;
    const inBatch = attBatch ? active.filter(s => s.batchId === attBatch) : active;
    const present = db.attendance[attKey()] || [];
    const b = batch(attBatch);
    const dow = new Date(attDate + 'T00:00').getDay();
    const offDay = b && Array.isArray(b.days) && b.days.length && !b.days.includes(dow);
    const m = attDate.slice(0, 7);
    return head + `
      <div class="att-head">
        <label>Batch<select id="attBatch"><option value="">All students</option>${db.batches.map(x => `<option value="${x.id}" ${x.id === attBatch ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        <label>Date<input type="date" id="attDate" value="${attDate}" max="${todayISO()}"></label>
      </div>
      ${offDay ? `<p class="notice">${esc(b.name)} doesn't usually meet on ${['Sundays','Mondays','Tuesdays','Wednesdays','Thursdays','Fridays','Saturdays'][dow]} (${b.days.map(d => DAYS[d]).join(', ')}). You can still mark attendance for an extra class.</p>` : ''}
      ${inBatch.length ? `
      <div class="toolbar"><span class="counter" aria-live="polite"><b>${present.filter(id => inBatch.some(s => s.id === id)).length}</b> of ${inBatch.length} present</span>
        <span style="flex:1"></span><button type="button" class="btn sm" data-act="att-all">All present</button><button type="button" class="btn sm ghost" data-act="att-none">Clear</button></div>
      <ul class="list att-list">${inBatch.sort((a, b2) => a.name.localeCompare(b2.name)).map(s => {
        const on = present.includes(s.id);
        const n = classesIn(s, m);
        return `<li class="item"><input type="checkbox" class="check" id="att-${s.id}" data-att="${s.id}" ${on ? 'checked' : ''}>
          <label for="att-${s.id}" style="cursor:pointer;color:var(--ink)"><span style="font-weight:650;font-size:1rem">${esc(s.name)}</span>
          <span class="meta" style="font-weight:400">${n} class${n === 1 ? '' : 'es'} in ${monthLabel(m)}${s.feeType === 'perclass' ? ` · ${inr(n * s.fee)} so far` : ''}</span></label>
          <span class="pill ${on ? 'paid' : 'off'}">${on ? 'Present' : 'Absent'}</span></li>`;
      }).join('')}</ul>` : `<div class="empty"><p>${attBatch ? 'No active students in this batch yet. Choose a batch when adding or editing a student.' : 'No students are active on this date.'}</p></div>`}`;
  }

  // ---------- SETTINGS view ----------
  function viewSettings() {
    const st = db.settings;
    const sampleStudent = db.students[0];
    return `<div class="view-head"><div><h1>Settings</h1><p class="sub">Saved on this device only.</p></div></div>
    <section class="card" aria-labelledby="s1"><h2 id="s1">You</h2>
      <label>Your name or class name <span class="opt">shown on reminders and receipts</span><input id="setTutor" maxlength="60" value="${esc(st.tutor)}" placeholder="e.g. Priya Ma'am's Maths Classes"></label>
      <div class="row2">
        <label>Your UPI ID <span class="opt">for payment links & QR</span><input id="setUpi" maxlength="80" value="${esc(st.upi)}" placeholder="yourname@okaxis" autocapitalize="off" spellcheck="false"></label>
        <label>Country code for WhatsApp<input id="setCc" inputmode="numeric" maxlength="4" value="${esc(st.cc)}" placeholder="91"></label>
      </div>
      <p class="hint" id="upiHint"></p>
    </section>
    <section class="card" aria-labelledby="s2"><h2 id="s2">Reminder message</h2>
      <p class="sub">Words in {curly brackets} are filled in for each student: <span class="placeholders"><code>{guardian}</code> <code>{student}</code> <code>{month}</code> <code>{amount}</code> <code>{upi}</code> <code>{tutor}</code></span></p>
      <textarea id="setTpl" rows="5">${esc(st.template)}</textarea>
      <div class="btnrow"><button type="button" class="btn sm" data-act="tpl-en">Use English</button><button type="button" class="btn sm" data-act="tpl-hi">हिंदी में</button></div>
      <div><p class="fine">Preview${sampleStudent ? ` for ${esc(sampleStudent.name)}` : ''}:</p><div class="preview" id="tplPreview"></div></div>
    </section>
    <section class="card" aria-labelledby="s3"><h2 id="s3">Batches</h2>
      <p class="sub">Group students by timing, e.g. "Class 10 · 5 pm". Optional.</p>
      ${db.batches.length ? db.batches.map(b => `<div class="batchrow"><div><b>${esc(b.name)}</b><div class="meta" style="color:var(--muted);font-size:.84rem">${b.days && b.days.length ? b.days.map(d => DAYS[d]).join(', ') : 'Any day'}${b.time ? ' · ' + esc(b.time) : ''} · ${db.students.filter(s => s.batchId === b.id).length} students</div></div>
        <div class="btnrow"><button type="button" class="btn sm" data-batch="${b.id}">Edit</button></div></div>`).join('') : '<p class="fine">No batches yet.</p>'}
      <div><button type="button" class="btn sm primary" data-act="add-batch">+ Add batch</button></div>
    </section>
    <section class="card" aria-labelledby="s4"><h2 id="s4">Backup &amp; data</h2>
      <p class="sub">Your data lives only in this browser. Export a backup now and then — clearing browser data deletes it.</p>
      <div class="btnrow">
        <button type="button" class="btn sm" data-act="export">Export backup (.json)</button>
        <label class="btn sm" style="flex-direction:row">Import backup<input type="file" id="importFile" accept=".json,application/json" hidden></label>
        <button type="button" class="btn sm" data-act="csv-pay">Payments (.csv)</button>
        <button type="button" class="btn sm" data-act="csv-month">This month's dues (.csv)</button>
      </div>
      <div class="btnrow">
        ${db.students.length ? '' : '<button type="button" class="btn sm" data-act="sample">Load sample data</button>'}
        <button type="button" class="btn sm danger" data-act="wipe">Erase everything</button>
      </div>
      <p class="fine">${db.students.length} students · ${db.payments.length} payments · ${Object.keys(db.attendance).length} attendance days</p>
    </section>
    <p class="fine" style="text-align:center">Feeroll · works offline · <a href="launch.html">About &amp; plans</a></p>`;
  }

  // ---------- message ----------
  function fillTemplate(s, amount, m) {
    const st = db.settings;
    const map = {
      guardian: s.guardian || (st.template.includes('नमस्ते') ? 'अभिभावक' : 'Parent'),
      student: s.name, month: monthLabel(m, true), amount: inr(amount),
      upi: st.upi || (st.template.includes('नमस्ते') ? '(UPI ID के लिए पूछें)' : '(ask me for UPI details)'), tutor: st.tutor || 'Your tutor'
    };
    return (st.template || TPL_EN).replace(/\{(guardian|student|month|amount|upi|tutor)\}/g, (_, k) => map[k]);
  }
  function upiLink(amount, note) {
    const st = db.settings;
    if (!validUpi(st.upi)) return '';
    const enc = v => encodeURIComponent(v).replace(/%40/g, '@');
    return `upi://pay?pa=${enc(st.upi.trim())}&pn=${enc(st.tutor || 'Tuition')}&am=${round2(amount).toFixed(2)}&cu=INR&tn=${enc(note.slice(0, 50))}`;
  }
  function qrSvg(text) {
    if (typeof qrcode !== 'function' || !text) return '';
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }

  // ---------- dialogs ----------
  function openDlg(d) { if (!d.open) d.showModal(); }
  $$('dialog').forEach(d => {
    d.addEventListener('click', e => { if (e.target === d) d.close(); if (e.target.closest('[data-close]')) d.close(); });
  });
  function sheet(title, body, foot = '') {
    $('#sheetTitle').textContent = title;
    $('#sheetBody').innerHTML = body;
    $('#sheetFoot').innerHTML = foot;
    openDlg($('#dlgSheet'));
    $('#sheetBody').scrollTop = 0;
  }

  // Student form
  let editingId = null;
  function openStudent(id = null) {
    editingId = id;
    const s = id ? student(id) : null;
    const f = $('#formStudent');
    f.reset();
    $('#dlgStudentTitle').textContent = s ? 'Edit student' : 'Add student';
    $('#studentSave').textContent = s ? 'Save changes' : 'Add student';
    f.batchId.innerHTML = `<option value="">${db.batches.length ? 'No batch' : 'No batches yet (add in Settings)'}</option>` + db.batches.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join('');
    f.name.value = s?.name || '';
    f.guardian.value = s?.guardian || '';
    f.phone.value = s?.phone || '';
    f.batchId.value = s?.batchId || (attBatch && view === 'attendance' ? attBatch : '');
    f.feeType.value = s?.feeType || 'monthly';
    f.fee.value = s ? String(s.fee) : '';
    f.start.value = s?.start || thisMonth();
    f.status.value = s?.status || 'active';
    f.leftFrom.value = s?.leftFrom || thisMonth();
    f.notes.value = s?.notes || '';
    $('#studentErr').textContent = '';
    $$('input', f).forEach(i => i.removeAttribute('aria-invalid'));
    syncStudentForm();
    openDlg($('#dlgStudent'));
    setTimeout(() => f.name.focus(), 30);
  }
  function syncStudentForm() {
    const f = $('#formStudent');
    const per = f.feeType.value === 'perclass';
    $('#feeLabel').textContent = per ? 'Fee per class (₹ for one class)' : 'Monthly fee (₹ per month)';
    f.fee.placeholder = per ? 'e.g. 300' : 'e.g. 1500';
    $('#leftWrap').hidden = f.status.value !== 'stopped';
    const a = parseAmount(f.fee.value);
    const hint = $('#feeHint');
    if (!f.fee.value.trim()) { hint.textContent = per ? 'They are billed for each class you mark present in Attendance.' : ''; hint.className = 'hint'; }
    else if (!a.ok) { hint.textContent = a.msg; hint.className = 'hint warn'; }
    else { hint.textContent = per ? `${inr(a.n)} × classes attended, e.g. 12 classes = ${inr(a.n * 12)} a month` : `${inr(a.n)} every month from ${isMonth(f.start.value) ? monthLabel(f.start.value, true) : 'the start month'} (${inr(a.n * 12)} a year)`; hint.className = 'hint ok'; }
    const p = normPhone(f.phone.value);
    const ph = $('#phoneHint');
    if (!f.phone.value.trim()) { ph.textContent = 'Add a WhatsApp number to send fee reminders in one tap.'; ph.className = 'hint'; }
    else if (!p.ok) { ph.textContent = p.msg; ph.className = 'hint warn'; }
    else { ph.textContent = `WhatsApp: ${p.pretty}${p.warn ? ' — Indian mobiles usually start with 6, 7, 8 or 9' : ''}`; ph.className = p.warn ? 'hint warn' : 'hint ok'; }
  }
  $('#formStudent').addEventListener('input', syncStudentForm);
  $('#formStudent').addEventListener('change', syncStudentForm);
  $('#formStudent').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    const err = $('#studentErr');
    const name = f.name.value.trim();
    const a = parseAmount(f.fee.value);
    const p = normPhone(f.phone.value);
    $$('input', f).forEach(i => i.removeAttribute('aria-invalid'));
    const fail = (el, msg) => { err.textContent = msg; el.setAttribute('aria-invalid', 'true'); el.focus(); };
    if (!name) return fail(f.name, 'Enter the student\'s name.');
    if (!a.ok) return fail(f.fee, (f.feeType.value === 'perclass' ? 'Fee per class: ' : 'Monthly fee: ') + a.msg);
    if (!p.ok) return fail(f.phone, p.msg);
    if (!isMonth(f.start.value)) return fail(f.start, 'Choose the month fees start from.');
    const stopped = f.status.value === 'stopped';
    if (stopped && !isMonth(f.leftFrom.value)) return fail(f.leftFrom, 'Choose the first month with no fees.');
    if (stopped && f.leftFrom.value <= f.start.value) return fail(f.leftFrom, '"No fees from" must be after the start month.');
    const dup = db.students.find(s => s.id !== editingId && s.name.toLowerCase() === name.toLowerCase());
    if (dup && !f.dataset.dupOk) { f.dataset.dupOk = '1'; err.textContent = `You already have a student called ${dup.name}. Press save again to add another with the same name.`; return; }
    delete f.dataset.dupOk;
    const data = {
      name, guardian: f.guardian.value.trim(), phone: f.phone.value.trim(), batchId: f.batchId.value || null,
      feeType: f.feeType.value, fee: a.n, start: f.start.value, status: stopped ? 'stopped' : 'active',
      leftFrom: stopped ? f.leftFrom.value : null, notes: f.notes.value.trim()
    };
    if (editingId) Object.assign(student(editingId), data);
    else db.students.push({ id: uid(), created: Date.now(), ...data });
    save();
    $('#dlgStudent').close();
    toast(editingId ? 'Saved' : `${name} added`);
    render();
    if (editingId && $('#dlgSheet').open) openDetail(editingId);
  });

  // Payment form
  function openPay(sid = null, m = null) {
    const f = $('#formPay');
    f.reset();
    const list = [...db.students].sort((a, b) => (a.status === 'stopped') - (b.status === 'stopped') || a.name.localeCompare(b.name));
    f.studentId.innerHTML = list.map(s => `<option value="${s.id}">${esc(s.name)}${s.status === 'stopped' ? ' (stopped)' : ''}</option>`).join('');
    f.studentId.value = sid || list[0]?.id || '';
    f.date.value = todayISO();
    f.dataset.month = m || (view === 'fees' ? month : '');
    fillPayMonths(true);
    $('#payErr').textContent = '';
    openDlg($('#dlgPay'));
    setTimeout(() => f.amount.focus(), 30);
  }
  function fillPayMonths(prefill) {
    const f = $('#formPay');
    const s = student(f.studentId.value);
    if (!s) return;
    const now = thisMonth();
    const first = s.start < addMonth(now, -24) ? addMonth(now, -24) : s.start;
    const last = addMonth(now > s.start ? now : s.start, 3);
    const months = monthsBetween(first, last);
    // default: requested month, else oldest pending, else current month
    let def = f.dataset.month && months.includes(f.dataset.month) ? f.dataset.month : null;
    if (!def) def = months.find(m => m <= now && monthInfo(s, m).pending > 0) || (months.includes(now) ? now : months[0]);
    f.month.innerHTML = months.slice().reverse().map(m => {
      const i = monthInfo(s, m);
      const tag = !billed(s, m) ? 'not billed' : i.state === 'paid' ? 'paid' : i.pending > 0 ? `${inr(i.pending)} due` : '';
      return `<option value="${m}">${monthLabel(m)}${tag ? ' — ' + tag : ''}</option>`;
    }).join('');
    f.month.value = def;
    if (prefill) { const i = monthInfo(s, def); f.amount.value = i.pending > 0 ? String(i.pending) : ''; }
    syncPay();
  }
  function syncPay() {
    const f = $('#formPay');
    const s = student(f.studentId.value);
    const box = $('#payStatus');
    if (!s) { box.textContent = ''; return; }
    const m = f.month.value;
    const i = monthInfo(s, m);
    const a = parseAmount(f.amount.value);
    const waive = f.method.value === 'Waived';
    const base = `${monthLabel(m, true)} fee: ${inr(i.due)}${s.feeType === 'perclass' ? ` (${classesIn(s, m)} classes × ${inr(s.fee)})` : ''}` + (i.cash + i.waived > 0 ? ` · already paid ${inr(i.cash + i.waived)}` : '');
    if (!f.amount.value.trim()) { box.className = 'paystatus'; box.textContent = base + (i.pending > 0 ? ` · ${inr(i.pending)} left` : ''); return; }
    if (!a.ok) { box.className = 'paystatus warn'; box.textContent = a.msg; return; }
    if (waive && a.n > i.pending) { box.className = 'paystatus warn'; box.textContent = i.pending > 0 ? `${base}. You can waive at most ${inr(i.pending)} (what's left for this month).` : `${base}. Nothing is left to waive for this month.`; return; }
    const left = round2(i.pending - a.n);
    const verb = waive ? 'waiving' : 'this payment';
    if (i.due === 0) { box.className = 'paystatus part'; box.textContent = `${base}. Nothing is billed yet for this month, so ${inr(a.n)} will be kept as advance.`; return; }
    if (left > 0) { box.className = 'paystatus part'; box.textContent = `${base} · ${verb} ${inr(a.n)} → ${inr(left)} still left`; return; }
    if (left === 0) { box.className = 'paystatus ok'; box.textContent = `${base} · ${verb} ${inr(a.n)} → fully paid ✓`; return; }
    box.className = 'paystatus ok'; box.textContent = `${base} · ${verb} ${inr(a.n)} → fully paid, ${inr(-left)} extra kept as advance`;
  }
  $('#formPay').addEventListener('change', e => { if (e.target.name === 'studentId') { $('#formPay').dataset.month = ''; fillPayMonths(true); } else if (e.target.name === 'month') { const f = $('#formPay'); const i = monthInfo(student(f.studentId.value), f.month.value); if (!f.amount.dataset.touched) f.amount.value = i.pending > 0 ? String(i.pending) : ''; syncPay(); } else syncPay(); });
  $('#formPay').addEventListener('input', e => { if (e.target.name === 'amount') e.target.dataset.touched = '1'; syncPay(); });
  $('#formPay').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    const a = parseAmount(f.amount.value);
    const err = $('#payErr');
    if (!student(f.studentId.value)) { err.textContent = 'Choose a student.'; return; }
    if (!a.ok) { err.textContent = a.msg; f.amount.focus(); return; }
    if (!isDate(f.date.value)) { err.textContent = 'Choose the date you received it.'; f.date.focus(); return; }
    if (f.method.value === 'Waived') { const left = monthInfo(student(f.studentId.value), f.month.value).pending; if (a.n > left) { err.textContent = left > 0 ? `You can waive at most ${inr(left)} for this month.` : 'Nothing is left to waive for this month.'; f.amount.focus(); return; } }
    const p = { id: uid(), studentId: f.studentId.value, amount: a.n, month: f.month.value, date: f.date.value, method: f.method.value, note: f.note.value.trim(), receiptNo: db.receiptSeq++ };
    db.payments.push(p);
    save();
    delete f.amount.dataset.touched;
    $('#dlgPay').close();
    render();
    const s = student(p.studentId);
    toast(`${inr(p.amount)} ${p.method === 'Waived' ? 'waived' : 'recorded'} for ${s.name}`, () => { db.payments = db.payments.filter(x => x.id !== p.id); save(); render(); });
    if (p.method !== 'Waived') openReceipt(p.id);
  });

  // Detail sheet
  function openDetail(id) {
    const s = student(id);
    if (!s) return;
    const b = batch(s.batchId);
    const ph = normPhone(s.phone);
    const now = thisMonth();
    const lastPayM = db.payments.filter(p => p.studentId === id).map(p => p.month).sort().pop();
    const end = [now, lastPayM || now].sort().pop();
    const months = monthsBetween(s.start, end).reverse().slice(0, 24);
    const bal = balance(s);
    let tDue = 0, tPaid = 0;
    const rows = months.map(m => { const i = monthInfo(s, m); tDue += m <= now ? i.due : 0; tPaid += i.cash + i.waived; return `<tr><td>${monthLabel(m)}${m > now ? ' <span class="tag">ahead</span>' : ''}</td><td class="n">${billed(s, m) ? inr(i.due) : '—'}</td><td class="n">${i.cash + i.waived ? inr(i.cash + i.waived) : '—'}</td><td>${pillFor(i)}</td></tr>`; }).join('');
    const pays = db.payments.filter(p => p.studentId === id).sort((a, b2) => b2.date.localeCompare(a.date) || b2.receiptNo - a.receiptNo);
    const body = `
      <div class="balance ${bal > 0 ? 'due' : 'ok'}">${bal > 0 ? `${inr(bal)} pending till ${monthLabel(now)}` : bal < 0 ? `All clear · ${inr(-bal)} paid in advance` : 'All clear — nothing pending'}</div>
      <dl class="kv">
        <dt>Fee</dt><dd>${feeText(s)} · from ${monthLabel(s.start)}${s.status === 'stopped' ? ` · stopped from ${monthLabel(s.leftFrom)}` : ''}</dd>
        ${b ? `<dt>Batch</dt><dd>${esc(b.name)}</dd>` : ''}
        ${s.guardian ? `<dt>Parent</dt><dd>${esc(s.guardian)}</dd>` : ''}
        ${ph.wa ? `<dt>WhatsApp</dt><dd>${esc(ph.pretty || s.phone)}</dd>` : ''}
        ${s.notes ? `<dt>Notes</dt><dd>${esc(s.notes)}</dd>` : ''}
        <dt>This month</dt><dd>${classesIn(s, now)} classes attended</dd>
      </dl>
      <h3 class="sec">Month by month</h3>
      ${months.length ? `<table class="ledger"><thead><tr><th>Month</th><th class="n">Fee</th><th class="n">Paid</th><th>Status</th></tr></thead><tbody>${rows}</tbody>
        ${months.length < monthsBetween(s.start, end).length ? '' : `<tfoot><tr><td>Total till ${monthLabel(now)}</td><td class="n">${inr(tDue)}</td><td class="n">${inr(tPaid)}</td><td>${bal > 0 ? inr(bal) + ' due' : bal < 0 ? inr(-bal) + ' adv.' : '✓'}</td></tr></tfoot>`}</table>
        ${months.length < monthsBetween(s.start, end).length ? '<p class="fine">Showing the latest 24 months.</p>' : ''}` : `<p class="fine">Fees start in ${monthLabel(s.start)}.</p>`}
      <h3 class="sec">Payments</h3>
      ${pays.length ? `<ul class="paylist">${pays.map(p => `<li><div><span class="amt">${inr(p.amount)}</span> · ${esc(p.method === 'Waived' ? 'Waived' : p.method)} · for ${monthLabel(p.month)}<div class="fine">${dateLabel(p.date)}${p.note ? ' · ' + esc(p.note) : ''}</div></div>
        <div class="btnrow">${p.method !== 'Waived' ? `<button type="button" class="btn sm" data-receipt="${p.id}">Receipt</button>` : ''}<button type="button" class="btn sm danger" data-delpay="${p.id}" aria-label="Delete payment of ${inr(p.amount)}">Delete</button></div></li>`).join('')}</ul>` : '<p class="fine">No payments recorded yet.</p>'}
      <div class="btnrow" style="margin-top:6px"><button type="button" class="btn sm danger" data-delstudent="${s.id}">Delete student</button></div>`;
    sheet(s.name, body, `<button type="button" class="btn" data-edit="${s.id}">Edit</button>${bal > 0 ? `<button type="button" class="btn" data-remind="${s.id}">Remind</button>` : ''}<button type="button" class="btn primary" data-pay="${s.id}">+ Payment</button>`);
  }

  // Reminder sheet
  function openRemind(id) {
    const s = student(id);
    const m = view === 'fees' ? month : thisMonth();
    const i = monthInfo(s, m);
    const older = olderPending(s, m);
    const total = round2(i.pending + older);
    const amount = total > 0 ? total : Math.max(0, balance(s));
    const label = older > 0 && i.pending > 0 ? `${monthLabel(m, true)} + earlier months` : older > 0 ? 'earlier months' : monthLabel(m, true);
    let msg = fillTemplate(s, amount, m);
    if (older > 0) msg = msg.replace(monthLabel(m, true), label);
    const ph = normPhone(s.phone);
    const link = upiLink(amount, `Tuition ${s.name} ${monthLabel(m)}`);
    const body = `
      <p class="sub" style="margin:0">Pending: <b>${inr(amount)}</b>${older > 0 ? ` (${i.pending > 0 ? inr(i.pending) + ' for ' + monthLabel(m) + ' + ' : ''}${inr(older)} from earlier months)` : ''}</p>
      <label>Message <span class="opt">edit before sending</span><textarea class="msgbox" id="remMsg">${esc(msg)}</textarea></label>
      ${!ph.wa ? `<p class="notice">No WhatsApp number saved for ${esc(s.name)}. Copy the message, or <button type="button" class="btn sm" data-edit="${s.id}">add a number</button></p>` : ''}
      ${link ? `<div class="qrwrap"><div class="qr" role="img" aria-label="UPI QR code for ${inr(amount)}">${qrSvg(link)}</div><p><b>Scan to pay ${inr(amount)}</b><br>Show this to the parent in person — any UPI app works.<br><span style="opacity:.75">${esc(db.settings.upi)}</span></p></div>`
        : `<p class="notice">Add your UPI ID in <b>Settings</b> to include it in reminders and show a pay QR.</p>`}`;
    const foot = `<button type="button" class="btn" data-act="copy-msg">Copy message</button>${ph.wa ? `<a class="btn wa" id="waLink" target="_blank" rel="noopener" href="https://wa.me/${ph.wa}?text=${encodeURIComponent(msg)}">Open WhatsApp</a>` : ''}`;
    sheet(`Remind ${s.guardian || s.name}`, body, foot);
    const ta = $('#remMsg');
    ta.addEventListener('input', () => { const a = $('#waLink'); if (a) a.href = `https://wa.me/${ph.wa}?text=${encodeURIComponent(ta.value)}`; });
  }

  // Receipt
  function receiptHtml(p) {
    const s = student(p.studentId);
    const i = monthInfo(s, p.month);
    return `<div class="receipt">
      <h3>${esc(db.settings.tutor || 'Tuition fee receipt')}</h3>
      <div class="no">Receipt #${String(p.receiptNo).padStart(4, '0')} · ${dateLabel(p.date)}</div>
      <div class="big">${inr(p.amount)}</div>
      <dl><dt>Received from</dt><dd>${esc(s.guardian ? `${s.guardian} (for ${s.name})` : s.name)}</dd>
        <dt>Towards</dt><dd>Tuition fee, ${monthLabel(p.month, true)}</dd>
        <dt>Paid by</dt><dd>${esc(p.method)}${p.note ? ' · ' + esc(p.note) : ''}</dd>
        <dt>Month status</dt><dd>${i.pending > 0 ? `${inr(i.pending)} still due` : 'Fully paid'}</dd></dl>
      <span class="stamp">${i.pending > 0 ? 'PART PAID' : 'PAID'}</span>
    </div>`;
  }
  function receiptText(p) {
    const s = student(p.studentId); const i = monthInfo(s, p.month);
    return `🧾 Fee receipt #${String(p.receiptNo).padStart(4, '0')}\n${db.settings.tutor || 'Tuition'}\n\nReceived ${inr(p.amount)} from ${s.guardian ? s.guardian + ' for ' : ''}${s.name}\nTowards: ${monthLabel(p.month, true)} fee\nPaid by: ${p.method} on ${dateLabel(p.date)}\n${i.pending > 0 ? `Still due for the month: ${inr(i.pending)}` : 'Status: fully paid ✓'}\n\nThank you!`;
  }
  function openReceipt(pid) {
    const p = db.payments.find(x => x.id === pid);
    if (!p) return;
    const s = student(p.studentId);
    const ph = normPhone(s.phone);
    sheet('Receipt', receiptHtml(p),
      `<button type="button" class="btn" data-act="print" data-pid="${p.id}">Print / save PDF</button><button type="button" class="btn" data-act="copy-receipt" data-pid="${p.id}">Copy</button>${ph.wa ? `<a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/${ph.wa}?text=${encodeURIComponent(receiptText(p))}">Send on WhatsApp</a>` : ''}`);
  }

  // Batch sheet
  function openBatch(id = null) {
    const b = id ? batch(id) : null;
    const days = b?.days || [];
    sheet(b ? 'Edit batch' : 'Add batch', `
      <label>Batch name<input id="bName" maxlength="40" value="${esc(b?.name || '')}" placeholder="e.g. Class 10 · Evening"></label>
      <fieldset class="seg" style="display:block"><legend>Days it meets <span class="opt">optional</span></legend><div class="days">${DAYS.map((d, n) => `<label><input type="checkbox" value="${n}" ${days.includes(n) ? 'checked' : ''}>${d}</label>`).join('')}</div></fieldset>
      <label>Time <span class="opt">optional</span><input id="bTime" type="time" value="${esc(b?.time || '')}"></label>
      <p class="err" id="bErr"></p>`,
      `${b ? `<button type="button" class="btn danger" data-act="del-batch" data-bid="${b.id}">Delete</button>` : ''}<button type="button" class="btn ghost" data-close>Cancel</button><button type="button" class="btn primary" data-act="save-batch" data-bid="${b?.id || ''}">Save batch</button>`);
    setTimeout(() => $('#bName')?.focus(), 30);
  }

  // ---------- events ----------
  function bindView() {
    const main = $('#main');
    $$('.search', main).forEach(inp => inp.addEventListener('input', () => {
      query = inp.value.trim().toLowerCase();
      const pos = inp.selectionStart; render();
      const n = $('.search', main); if (n) { n.focus(); n.setSelectionRange(pos, pos); }
    }));
    if (view === 'attendance') {
      $('#attBatch')?.addEventListener('change', e => { attBatch = e.target.value || null; render(); });
      $('#attDate')?.addEventListener('change', e => { if (isDate(e.target.value)) { attDate = e.target.value; render(); } });
    }
    if (view === 'settings') {
      const st = db.settings;
      const upiHint = () => {
        const v = $('#setUpi').value.trim(); const h = $('#upiHint');
        if (!v) { h.textContent = 'Without a UPI ID, reminders still work — they just won\'t include a pay link.'; h.className = 'hint'; }
        else if (!validUpi(v)) { h.textContent = 'A UPI ID looks like name@bank (e.g. priya@oksbi). Check for spaces or a missing @.'; h.className = 'hint warn'; }
        else { h.textContent = `✓ Parents will pay ${v}`; h.className = 'hint ok'; }
      };
      const preview = () => { const s = db.students[0] || { name: 'Aarav', guardian: 'Neha' }; const amt = db.students[0] ? (balance(s) > 0 ? balance(s) : s.fee) : 1500; $('#tplPreview').textContent = fillTemplate(s, amt, thisMonth()); };
      $('#setTutor').addEventListener('input', e => { st.tutor = e.target.value.trim(); save(); $('#tutorName').textContent = st.tutor || 'Fee & attendance book'; preview(); });
      $('#setUpi').addEventListener('input', e => { st.upi = e.target.value.trim(); save(); upiHint(); preview(); });
      $('#setCc').addEventListener('input', e => { st.cc = e.target.value.replace(/\D/g, '') || '91'; save(); });
      $('#setTpl').addEventListener('input', e => { st.template = e.target.value || TPL_EN; save(); preview(); });
      $('#importFile').addEventListener('change', importFile);
      upiHint(); preview();
    }
  }

  document.addEventListener('click', e => {
    const t = e.target.closest('button, a, [data-att]');
    if (!t) return;
    const d = t.dataset;
    if (d.open) return openDetail(d.open);
    if (d.edit) return openStudent(d.edit);
    if (d.pay) { if ($('#dlgSheet').open) $('#dlgSheet').close(); return openPay(d.pay); }
    if (d.remind) { return openRemind(d.remind); }
    if (d.receipt) return openReceipt(d.receipt);
    if (d.batch) return openBatch(d.batch);
    if (d.filter) { feeFilter = d.filter; return render(); }
    if (d.delpay) {
      const p = db.payments.find(x => x.id === d.delpay); if (!p) return;
      if (!confirm(`Delete this ${inr(p.amount)} payment for ${monthLabel(p.month)}?`)) return;
      db.payments = db.payments.filter(x => x.id !== p.id); save(); render(); openDetail(p.studentId);
      return toast('Payment deleted', () => { db.payments.push(p); save(); render(); openDetail(p.studentId); });
    }
    if (d.delstudent) {
      const s = student(d.delstudent);
      const n = db.payments.filter(p => p.studentId === s.id).length;
      if (!confirm(`Delete ${s.name}${n ? ` and their ${n} payment record${n > 1 ? 's' : ''}` : ''}? If they just stopped coming, use Edit → "Stopped coming" instead to keep their history.`)) return;
      const snap = JSON.stringify(db);
      db.students = db.students.filter(x => x.id !== s.id);
      db.payments = db.payments.filter(p => p.studentId !== s.id);
      for (const k of Object.keys(db.attendance)) db.attendance[k] = db.attendance[k].filter(id => id !== s.id);
      save(); $('#dlgSheet').close(); render();
      return toast(`${s.name} deleted`, () => { db = sanitize(JSON.parse(snap)); save(); render(); });
    }
    if (d.att !== undefined && t.matches('input')) return; // handled by change
    switch (d.act) {
      case 'add-student': return openStudent();
      case 'sample': return loadSample();
      case 'pay': return openPay();
      case 'prev': month = addMonth(month, -1); return render();
      case 'next': month = addMonth(month, 1); return render();
      case 'today': month = thisMonth(); return render();
      case 'att-all': case 'att-none': {
        const active = db.students.filter(s => s.status !== 'stopped' && attDate.slice(0, 7) >= s.start && (!attBatch || s.batchId === attBatch)).map(s => s.id);
        const cur = new Set(db.attendance[attKey()] || []);
        active.forEach(id => d.act === 'att-all' ? cur.add(id) : cur.delete(id));
        setAtt([...cur]); return render();
      }
      case 'tpl-en': db.settings.template = TPL_EN; save(); return render();
      case 'tpl-hi': db.settings.template = TPL_HI; save(); return render();
      case 'add-batch': return openBatch();
      case 'save-batch': return saveBatch(d.bid);
      case 'del-batch': {
        const b = batch(d.bid); const n = db.students.filter(s => s.batchId === b.id).length;
        if (!confirm(`Delete batch "${b.name}"?${n ? ` Its ${n} students stay, just without a batch.` : ''}`)) return;
        db.batches = db.batches.filter(x => x.id !== b.id); db.students.forEach(s => { if (s.batchId === b.id) s.batchId = null; });
        save(); $('#dlgSheet').close(); return render();
      }
      case 'copy-msg': return copy($('#remMsg').value, 'Message copied — paste it in WhatsApp or SMS');
      case 'copy-receipt': return copy(receiptText(db.payments.find(x => x.id === d.pid)), 'Receipt copied');
      case 'print': {
        $('#printArea').innerHTML = receiptHtml(db.payments.find(x => x.id === d.pid));
        return window.print();
      }
      case 'export': return download(`feeroll-backup-${todayISO()}.json`, JSON.stringify(db, null, 2), 'application/json');
      case 'csv-pay': return exportPaymentsCsv();
      case 'csv-month': return exportMonthCsv();
      case 'wipe':
        if (!confirm('Erase ALL students, payments and attendance from this device? Export a backup first if unsure.')) return;
        db = blank(); save(); toast('Everything erased'); return render();
    }
  });
  document.addEventListener('change', e => {
    const id = e.target.dataset?.att;
    if (!id) return;
    const cur = new Set(db.attendance[attKey()] || []);
    if (e.target.checked) cur.add(id); else cur.delete(id);
    setAtt([...cur]);
    render();
    $(`#att-${id}`)?.focus();
  });
  function setAtt(ids) { const k = attKey(); if (ids.length) db.attendance[k] = ids; else delete db.attendance[k]; save(); }

  function saveBatch(bid) {
    const name = $('#bName').value.trim();
    if (!name) { $('#bErr').textContent = 'Give the batch a name, e.g. "Class 10 · Evening".'; $('#bName').focus(); return; }
    const days = $$('.days input:checked').map(i => Number(i.value));
    const time = $('#bTime').value;
    if (bid) Object.assign(batch(bid), { name, days, time });
    else db.batches.push({ id: uid(), name, days, time });
    save(); $('#dlgSheet').close(); render(); toast('Batch saved');
  }

  // ---------- import / export ----------
  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(`Downloaded ${name}`);
  }
  const csvCell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = rows => '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
  function exportPaymentsCsv() {
    if (!db.payments.length) return toast('No payments to export yet');
    const rows = [['Receipt no', 'Date received', 'Student', 'Parent', 'Batch', 'Fee month', 'Amount (INR)', 'Method', 'Note']];
    [...db.payments].sort((a, b) => a.date.localeCompare(b.date)).forEach(p => { const s = student(p.studentId) || {}; rows.push([p.receiptNo, p.date, s.name, s.guardian, batch(s.batchId)?.name || '', p.month, p.amount, p.method, p.note]); });
    download(`feeroll-payments-${todayISO()}.csv`, csv(rows), 'text/csv');
  }
  function exportMonthCsv() {
    const m = thisMonth();
    const rows = [['Student', 'Parent', 'Phone', 'Batch', `Fee ${m} (INR)`, 'Paid (INR)', 'Pending (INR)', 'Earlier pending (INR)', 'Status']];
    db.students.filter(s => billed(s, m)).forEach(s => { const i = monthInfo(s, m); rows.push([s.name, s.guardian, s.phone, batch(s.batchId)?.name || '', i.due, i.cash + i.waived, i.pending, olderPending(s, m), i.state]); });
    if (rows.length === 1) return toast('No one is billed this month');
    download(`feeroll-dues-${m}.csv`, csv(rows), 'text/csv');
  }
  function importFile(e) {
    const file = e.target.files[0]; if (!file) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(r.result);
        if (!d || !Array.isArray(d.students)) throw new Error('not a backup');
        const next = sanitize(d);
        if (!confirm(`Replace what's on this device with the backup (${next.students.length} students, ${next.payments.length} payments)?`)) return;
        const snap = JSON.stringify(db);
        db = next; save(); render(); toast('Backup restored', () => { db = sanitize(JSON.parse(snap)); save(); render(); });
      } catch { toast('That file isn\'t a Feeroll backup (.json)'); }
    };
    r.readAsText(file);
    e.target.value = '';
  }
  async function copy(text, msg) {
    try { await navigator.clipboard.writeText(text); toast(msg); }
    catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast(msg); } catch { toast('Could not copy — select the text and copy it'); } ta.remove(); }
  }

  // ---------- sample data ----------
  function loadSample() {
    const now = thisMonth(); const prev = addMonth(now, -1); const prev2 = addMonth(now, -2);
    const b1 = { id: uid(), name: 'Class 8 · 4 pm', days: [1, 3, 5], time: '16:00' };
    const b2 = { id: uid(), name: 'Class 10 · 6 pm', days: [2, 4, 6], time: '18:00' };
    const mk = (name, guardian, batchId, fee, start, extra = {}) => ({ id: uid(), name, guardian, phone: '', batchId, feeType: 'monthly', fee, start, status: 'active', leftFrom: null, notes: '', created: Date.now(), ...extra });
    const st = [
      mk('Aarav Sharma', 'Neha Sharma', b1.id, 1500, prev2),
      mk('Diya Patel', 'Rakesh Patel', b1.id, 1500, prev2),
      mk('Kabir Singh', 'Simran Kaur', b1.id, 1500, prev),
      mk('Ananya Iyer', 'Lakshmi Iyer', b2.id, 2000, prev2),
      mk('Rohan Gupta', 'Amit Gupta', b2.id, 2000, prev2),
      mk('Meera Nair', 'Suresh Nair', b2.id, 300, prev, { feeType: 'perclass', notes: 'Comes for doubt sessions' })
    ];
    const pays = [];
    let seq = db.receiptSeq;
    const pay = (s, amount, m, method = 'UPI', day = '05') => pays.push({ id: uid(), studentId: s.id, amount, month: m, date: (m <= now ? m : now) + '-' + day, method, note: '', receiptNo: seq++ });
    [st[0], st[1], st[3], st[4]].forEach(s => pay(s, s.fee, prev2));
    [st[0], st[1], st[2], st[3]].forEach(s => pay(s, s.fee, prev, 'UPI', '06'));
    pay(st[0], 1500, now, 'UPI', '02'); pay(st[3], 1000, now, 'Cash', '03'); pay(st[2], 1500, now, 'UPI', '01');
    // attendance for per-class student: a few days in prev and this month
    const att = {};
    const mark = (date, ids) => { att[`${b2.id}|${date}`] = ids; };
    ['04', '06', '09', '11', '13', '16', '18', '20'].forEach(d => mark(`${prev}-${d}`, st.slice(3).map(s => s.id)));
    const today = todayISO(); const dd = Number(today.slice(8));
    ['01', '02', '03'].filter(d => Number(d) <= dd).forEach(d => mark(`${now}-${d}`, [st[3].id, st[5].id]));
    pay(st[5], 8 * 300, prev, 'UPI', '21');
    db = sanitize({ ...db, settings: { ...db.settings, tutor: db.settings.tutor || "Priya Ma'am's Tuitions" }, batches: [...db.batches, b1, b2], students: [...db.students, ...st], payments: [...db.payments, ...pays], attendance: { ...db.attendance, ...att }, receiptSeq: seq });
    save(); month = now; render();
    toast('Sample class loaded — explore, then Erase it in Settings', () => { db = blank(); save(); render(); });
  }

  // ---------- start ----------
  const h = location.hash.slice(1);
  if (['fees', 'students', 'attendance', 'settings'].includes(h)) view = h;
  setView(view);
  if (new URLSearchParams(location.search).has('sample')) {
    if (!db.students.length) loadSample();
    history.replaceState(null, '', location.pathname + location.hash);
  }
  window.addEventListener('storage', e => { if (e.key === KEY) { db = load(); render(); } });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
