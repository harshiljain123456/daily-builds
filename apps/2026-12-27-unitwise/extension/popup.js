/* Unitwise popup: quick check, compare list, settings, export/import.
 * Runs as the extension popup, as a full tab (?full, used for importing files) and embedded on the landing page (?embed). */
(function () {
  'use strict';
  const U = globalThis.Unitwise, S = globalThis.UWStore;
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const isExt = typeof chrome !== 'undefined' && !!(chrome.tabs && chrome.scripting);
  const full = params.has('full');
  const embed = params.has('embed') || !isExt;
  if (full) document.body.classList.add('full');
  if (embed) document.body.classList.add('embed');

  let st = { prefs: { mass: 'kg', volume: 'L' }, items: [] };
  let cur = { code: 'INR', sym: '₹' };
  let current = null; // parsed/manual result ready to add
  let notes = [];

  // ---------- helpers ----------
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function toast(msg) {
    const t = el('div', 'toast', msg); t.setAttribute('role', 'status');
    document.body.appendChild(t); setTimeout(() => t.remove(), 2200);
  }
  function naturalSize(dim, base) {
    const r = v => String(Math.round(v * 1000) / 1000);
    if (dim === 'm') return base >= 1000 ? [r(base / 1000), 'kg'] : [r(base), 'g'];
    if (dim === 'v') return base >= 1000 ? [r(base / 1000), 'l'] : [r(base), 'ml'];
    return [r(base), 'pcs'];
  }
  function cleanNum(s) {
    s = String(s || '').trim().replace(/[₹$€£\s]|rs\.?|inr/gi, '');
    if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
    return s.replace(/,/g, '');
  }

  // ---------- quick check ----------
  function compute() {
    const priceRaw = $('fPrice').value, amtRaw = $('fAmt').value, packsRaw = $('fPacks').value;
    const status = $('status');
    $('fPrice').classList.remove('bad'); $('fAmt').classList.remove('bad'); $('fPacks').classList.remove('bad');
    current = null;
    $('addBtn').disabled = true;
    if (!priceRaw.trim() && !amtRaw.trim()) { status.className = 'status'; status.textContent = 'Enter a price and a size to see the price per unit.'; renderNotes(); return; }
    const price = cleanNum(priceRaw), amt = cleanNum(amtRaw), packs = cleanNum(packsRaw) || '1';
    if (priceRaw.trim() && !(+price > 0)) { $('fPrice').classList.add('bad'); return bad('Price should be a number, like 245 or 1,299.'); }
    if (amtRaw.trim() && !(+amt > 0)) { $('fAmt').classList.add('bad'); return bad('Size should be a number, like 500 for 500 g or 1.5 for 1.5 L.'); }
    if (!(+packs >= 1) || +packs !== Math.floor(+packs)) { $('fPacks').classList.add('bad'); return bad('How many packs must be a whole number: 1, 2, 3…'); }
    if (!priceRaw.trim()) return bad('Now enter the total price you pay.');
    if (!amtRaw.trim()) return bad('Now enter the size of one pack, e.g. 500 (g) or 1 (L).');
    const m = U.fromManual(price, amt, $('fUnit').value, packs, st.prefs);
    if (!m.ok) return bad(m.error);
    current = m;
    status.className = 'status ok';
    status.textContent = '';
    status.append(document.createTextNode(U.money(m.price, cur.sym, cur.code) + ' for ' + m.qtyTotal + ' = '), el('b', null, U.money(m.unit.value, cur.sym, cur.code)), document.createTextNode(' per ' + m.unit.per));
    if (m.dim !== 'c') {
      const other = U.unitPrice(m.price, m.dim, m.base, null, m.dim === 'm' ? { mass: st.prefs.mass === 'kg' ? '100g' : 'kg' } : { volume: st.prefs.volume === 'L' ? '100ml' : 'L' });
      status.append(el('br'), el('span', 'hint', '(' + U.money(other.value, cur.sym, cur.code) + ' per ' + other.per + ')'));
    }
    $('addBtn').disabled = false;
    renderNotes();
    function bad(msg) { status.className = 'status bad'; status.textContent = msg; renderNotes(); }
  }
  function renderNotes() {
    const ul = $('notes'); ul.textContent = '';
    notes.forEach(n => ul.appendChild(el('li', null, n)));
  }
  function fillFrom(text, fromSelection) {
    const r = U.parse(text, st.prefs);
    notes = [];
    if (r.ok || r.partial) {
      const p = r.ok ? { value: r.price, cur: r.cur, sym: r.sym } : r.price;
      const q = r.ok ? { dim: r.dim, base: r.base } : r.qty;
      if (p) { cur = { code: p.cur, sym: p.sym }; $('curSym').textContent = p.sym.trim(); $('fPrice').value = String(p.value); }
      if (q) { const [a, u] = naturalSize(q.dim, q.base); $('fAmt').value = a; $('fUnit').value = u; $('fPacks').value = '1'; }
      if (r.ok) {
        notes = r.notes.slice();
        if (r.qtyLabel !== r.qtyTotal) notes.unshift('Read the size as ' + r.qtyLabel + ' = ' + r.qtyTotal + '.');
        (r.alts || []).forEach(a => a.unit && notes.push('Also ' + U.money(a.unit.value, r.sym, r.cur) + ' per ' + a.unit.per + ' if you count by ' + a.label + '.'));
      } else notes = [r.error];
      if (fromSelection && !$('fName').value) $('fName').value = U.guessName(text);
    } else if (text.trim()) {
      notes = [r.error];
    }
    compute();
  }
  $('paste').addEventListener('input', e => fillFrom(e.target.value, false));
  ['fPrice', 'fAmt', 'fUnit', 'fPacks'].forEach(id => $(id).addEventListener('input', () => { notes = []; compute(); }));
  ['fPrice', 'fAmt', 'fPacks', 'fName', 'paste'].forEach(id => $(id).addEventListener('keydown', e => { if (e.key === 'Enter' && !$('addBtn').disabled) add(); }));

  async function add() {
    if (!current) return;
    let url = '', host = '';
    if (isExt && !full) {
      try { const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); if (tab && /^https?:/.test(tab.url || '')) { url = tab.url; host = new URL(tab.url).hostname.replace(/^www\./, ''); } } catch (e) { /* no tab access */ }
    }
    const name = $('fName').value.trim() || (current.qtyTotal + ' pack');
    await S.addItem({ name, price: current.price, base: current.base, dim: current.dim, noun: current.noun, cur: cur.code, sym: cur.sym, qtyLabel: current.qtyLabel, url, host });
    toast('Added to compare');
    $('fName').value = ''; $('paste').value = ''; $('fPrice').value = ''; $('fAmt').value = ''; $('fPacks').value = '1'; notes = [];
    compute();
    await refresh();
    $('paste').focus();
  }
  $('addBtn').addEventListener('click', add);

  // ---------- compare list ----------
  const DIM_LABEL = { m: 'By weight', v: 'By volume', c: 'By count' };
  function render() {
    const items = st.items;
    $('count').textContent = items.length;
    $('empty').hidden = items.length > 0;
    $('clearBtn').hidden = items.length === 0;
    $('csvBtn').disabled = $('jsonBtn').disabled = items.length === 0;
    const wrap = $('groups'); wrap.textContent = '';
    const groups = {};
    items.forEach(i => { const k = i.dim + '|' + i.cur; (groups[k] = groups[k] || []).push(i); });
    Object.keys(groups).sort((a, b) => groups[b].length - groups[a].length).forEach(k => {
      const g = groups[k].slice().sort((a, b) => U.rankValue(a.price, a.base) - U.rankValue(b.price, b.base));
      const sec = el('div', 'group');
      const nouns = [...new Set(g.map(i => i.noun).filter(Boolean))];
      sec.appendChild(el('h3', null, DIM_LABEL[g[0].dim] + (g[0].cur !== 'INR' ? ' · ' + g[0].cur : '') + (nouns.length > 1 ? ' (mixed: ' + nouns.join(', ') + ')' : '')));
      const ul = el('ul', 'items');
      const bestV = U.rankValue(g[0].price, g[0].base);
      g.forEach((i, idx) => {
        const li = el('li', 'item' + (idx === 0 && g.length > 1 ? ' best' : ''));
        const nm = el('div', 'nm');
        if (i.url) { const a = el('a', null, i.name); a.href = i.url; a.target = '_blank'; a.rel = 'noopener'; nm.appendChild(a); } else nm.textContent = i.name;
        nm.title = i.name;
        const sub = el('div', 'sub', U.money(i.price, i.sym, i.cur) + ' for ' + (i.qtyLabel || U.fmtQty(i.dim, i.base, i.noun)) + (i.host ? ' · ' + i.host : ''));
        const u = U.unitPrice(i.price, i.dim, i.base, i.noun, st.prefs);
        const tag = el('div', 'tag');
        tag.appendChild(el('b', null, U.money(u.value, i.sym, i.cur)));
        tag.appendChild(el('span', null, 'per ' + u.per + ' '));
        if (g.length > 1) {
          const v = U.rankValue(i.price, i.base);
          if (idx === 0) tag.appendChild(el('span', 'badge', '· Best value'));
          else { const pct = Math.round((v / bestV - 1) * 100); tag.appendChild(el('span', 'more', pct < 1 ? '· same' : '· +' + pct + '%')); }
        }
        const del = el('button', 'del', '×'); del.type = 'button'; del.setAttribute('aria-label', 'Remove ' + i.name);
        del.onclick = async () => { await S.update(s => { s.items = s.items.filter(x => x.id !== i.id); }); await refresh(); toast('Removed'); };
        li.append(nm, tag, del, sub);
        ul.appendChild(li);
      });
      sec.appendChild(ul);
      if (g.length > 1) {
        const best = g[0], worst = g[g.length - 1];
        const ub = U.unitPrice(best.price, best.dim, best.base, best.noun, st.prefs), uw = U.unitPrice(worst.price, worst.dim, worst.base, worst.noun, st.prefs);
        const diff = uw.value - ub.value;
        if (diff > 0.005) {
          const pct = Math.round((1 - ub.value / uw.value) * 100);
          sec.appendChild(el('p', 'saving', '“' + best.name.slice(0, 40) + '” costs ' + U.money(diff, best.sym, best.cur) + ' less per ' + ub.per + ' than “' + worst.name.slice(0, 40) + '”: ' + U.money(ub.value, best.sym, best.cur) + ' vs ' + U.money(uw.value, best.sym, best.cur) + ' (' + pct + '% cheaper).'));
        }
      }
      wrap.appendChild(sec);
    });
  }
  async function refresh() { st = await S.load(); syncPrefs(); render(); }

  $('clearBtn').addEventListener('click', async () => {
    if (!confirm('Remove all ' + st.items.length + ' items from the compare list?')) return;
    await S.update(s => { s.items = []; }); await refresh(); toast('List cleared');
  });
  $('sampleBtn').addEventListener('click', async () => {
    const now = Date.now();
    const sample = [
      { name: 'Whole wheat atta, small pack', price: 62, base: 1000, dim: 'm', qtyLabel: '1 kg', host: 'sample' },
      { name: 'Whole wheat atta, family pack', price: 245, base: 5000, dim: 'm', qtyLabel: '5 kg', host: 'sample' },
      { name: 'Whole wheat atta, 2-pack offer', price: 530, base: 10000, dim: 'm', qtyLabel: '2 × 5 kg', host: 'sample' },
    ];
    await S.update(s => { sample.forEach((x, k) => s.items.push(S.cleanItem(Object.assign({ id: 'sample' + k + now, cur: 'INR', sym: '₹', added: now }, x)))); });
    await refresh();
  });

  // ---------- export / import ----------
  function download(name, type, text) {
    const a = el('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  const stamp = () => new Date().toISOString().slice(0, 10);
  $('csvBtn').addEventListener('click', () => {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['Name', 'Price', 'Currency', 'Pack', 'Total quantity', 'Unit price', 'Per', 'Shop', 'Link', 'Added']];
    st.items.forEach(i => {
      const u = U.unitPrice(i.price, i.dim, i.base, i.noun, st.prefs);
      rows.push([i.name, i.price, i.cur, i.qtyLabel, U.fmtQty(i.dim, i.base, i.noun), Math.round(u.value * 100) / 100, u.per, i.host, i.url, new Date(i.added).toISOString().slice(0, 10)]);
    });
    download('unitwise-' + stamp() + '.csv', 'text/csv;charset=utf-8', '\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n'));
  });
  $('jsonBtn').addEventListener('click', () => download('unitwise-' + stamp() + '.json', 'application/json', JSON.stringify({ app: 'unitwise', exported: new Date().toISOString(), data: st }, null, 2)));
  $('importBtn').addEventListener('click', () => {
    // A file picker closes the extension popup in Chrome, so import happens in a full tab.
    if (isExt && !full) { chrome.tabs.create({ url: chrome.runtime.getURL('popup.html?full#import') }); window.close(); return; }
    $('importFile').click();
  });
  $('importFile').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      const data = j && j.data ? j.data : j;
      const clean = S.clean(data);
      if (!clean.items.length && !(data && data.prefs)) throw new Error('empty');
      const merge = st.items.length ? confirm('Add ' + clean.items.length + ' imported items to your ' + st.items.length + ' existing ones?\n\nOK = add to list · Cancel = replace list') : false;
      await S.update(s => {
        if (merge) { const ids = new Set(s.items.map(i => i.id)); clean.items.forEach(i => { if (!ids.has(i.id)) s.items.push(i); }); }
        else s.items = clean.items;
        s.prefs = clean.prefs;
      });
      await refresh(); toast('Imported ' + clean.items.length + ' items');
    } catch (err) { alert('That file isn’t a Unitwise export. Choose a .json file saved with “Export JSON”.'); }
  });

  // ---------- settings ----------
  $('settingsBtn').addEventListener('click', () => {
    const s = $('settings'); s.hidden = !s.hidden; $('settingsBtn').setAttribute('aria-expanded', String(!s.hidden));
  });
  function syncPrefs() {
    document.querySelectorAll('input[name=mass]').forEach(r => { r.checked = r.value === st.prefs.mass; });
    document.querySelectorAll('input[name=volume]').forEach(r => { r.checked = r.value === st.prefs.volume; });
  }
  document.querySelectorAll('#settings input[type=radio]').forEach(r => r.addEventListener('change', async () => {
    await S.update(s => { s.prefs[r.name] = r.value; });
    await refresh(); compute();
  }));

  // ---------- this page (extension only) ----------
  async function activeTab() { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); return t; }
  if (!isExt || full) {
    $('pageTools').hidden = true;
  } else {
    $('scanBtn').addEventListener('click', async () => {
      const t = await activeTab();
      try { await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['parse.js', 'store.js', 'scan.js'] }); window.close(); }
      catch (e) { $('pageHint').textContent = 'Chrome doesn’t let extensions read this page (settings, the Web Store, some PDFs). Open a shop page and try again.'; }
    });
    async function readSelection(auto) {
      try {
        const t = await activeTab();
        const [res] = await chrome.scripting.executeScript({ target: { tabId: t.id }, func: () => String(window.getSelection() || '').slice(0, 4000) });
        const text = (res && res.result || '').trim();
        if (!text) { if (!auto) $('pageHint').textContent = 'Nothing is selected. Drag over a product’s name, size and price on the page, then press this again.'; return; }
        $('paste').value = text.replace(/\s+/g, ' ').slice(0, 300);
        fillFrom(text, true);
      } catch (e) { if (!auto) $('pageHint').textContent = 'Chrome doesn’t let extensions read this page. Copy the text and paste it into Quick check instead.'; }
    }
    $('selBtn').addEventListener('click', () => readSelection(false));
    readSelection(true); // if something is already selected, check it straight away
  }

  S.onChange(s => { st = s; syncPrefs(); render(); });
  refresh().then(() => { if (full && location.hash === '#import') { $('importBtn').focus(); toast('Press “Import JSON” to choose your file'); } });
  compute();
})();
