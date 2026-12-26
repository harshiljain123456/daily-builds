/* Unitwise on-page card. Injected only when you ask (right-click → "Price per unit", or Alt+Shift+U).
 * Reads only the text you selected, sends nothing anywhere. Closed shadow root so the shop's CSS can't break it. */
(function () {
  'use strict';
  if (globalThis.__unitwiseChip) return;
  const U = globalThis.Unitwise, S = globalThis.UWStore;
  if (!U || !S) return;

  let host = null, shadow = null, st = null;
  const ready = S.load().then(s => { st = s; });
  S.onChange(s => { st = s; });

  const CSS = `
    :host { all: initial; }
    .card { position: fixed; z-index: 2147483647; width: 300px; max-width: calc(100vw - 16px); box-sizing: border-box;
      font: 13px/1.45 ui-rounded, "SF Pro Rounded", "Segoe UI", system-ui, -apple-system, Roboto, sans-serif;
      background: #fbfaf4; color: #14261c; border: 1px solid #d9e0cf; border-radius: 16px; padding: 12px 14px;
      box-shadow: 0 14px 36px rgba(10,30,18,.22), 0 2px 6px rgba(10,30,18,.12); }
    .top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
    .brand { font-size: 11px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #1d7a46; display:flex; gap:6px; align-items:center; }
    .brand i { width: 14px; height: 14px; border-radius: 4px; background: #1d7a46; display: inline-block; position: relative; }
    .brand i::after { content: ""; position: absolute; left: 3px; right: 3px; top: 6px; height: 2px; background: #f2c14e; }
    .x { all: unset; cursor: pointer; width: 26px; height: 26px; display: grid; place-items: center; border-radius: 8px; font-size: 18px; opacity: .7; }
    .x:hover, .x:focus-visible { opacity: 1; background: rgba(29,122,70,.14); outline: none; }
    .big { font-size: 26px; font-weight: 800; letter-spacing: -.02em; font-variant-numeric: tabular-nums; line-height: 1.15; }
    .big small { font-size: 15px; font-weight: 700; color: #4f6357; letter-spacing: 0; }
    .muted { color: #4f6357; font-size: 12.5px; }
    .name { font-weight: 700; margin-top: 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .alt { font-size: 12.5px; margin-top: 2px; }
    .note { margin-top: 8px; font-size: 12px; padding: 6px 8px; border-radius: 9px; background: #fff3d1; color: #6d4a00; }
    .cmp { margin-top: 8px; font-size: 12.5px; padding: 6px 8px; border-radius: 9px; background: #e3f3e8; color: #135a33; }
    .cmp.worse { background: #fde6e1; color: #8a2a17; }
    .row { display: flex; gap: 6px; margin-top: 10px; flex-wrap: wrap; }
    .btn { all: unset; cursor: pointer; font-weight: 700; font-size: 12.5px; padding: 6px 11px; border-radius: 99px; border: 1.5px solid #d9e0cf; background: #f1f3ea; }
    .btn.primary { background: #1d7a46; border-color: #1d7a46; color: #fff; }
    .btn:hover { border-color: #1d7a46; } .btn:focus-visible { outline: 2px solid #f2c14e; outline-offset: 2px; }
    form { margin-top: 8px; display: grid; grid-template-columns: 1fr 1fr; gap: 6px 8px; }
    label { font-size: 11.5px; font-weight: 700; color: #4f6357; display: grid; gap: 2px; }
    label.full { grid-column: 1 / -1; }
    input, select { font: inherit; font-size: 13px; padding: 5px 7px; border-radius: 8px; border: 1.5px solid #d9e0cf; background: #fff; color: #14261c; min-width: 0; box-sizing: border-box; width: 100%; }
    input:focus, select:focus { outline: none; border-color: #1d7a46; }
    .sizeRow { display: grid; grid-template-columns: 1fr 74px; gap: 4px; }
    .status { grid-column: 1 / -1; font-size: 12px; font-weight: 700; min-height: 16px; }
    .status.bad { color: #b0341b; }
    .err { font-size: 13px; margin: 4px 0; }
    [hidden] { display: none !important; }
    @media (prefers-color-scheme: dark) {
      .card { background: #13201a; color: #e8f1ea; border-color: #2a3d32; }
      .muted, .big small, label { color: #a6bbad; }
      .note { background: #3b2f10; color: #ffd98a; } .cmp { background: #173a26; color: #a9ebc2; } .cmp.worse { background: #3e1c15; color: #ffb4a3; }
      .btn { background: #1b2c23; border-color: #2a3d32; color: #e8f1ea; } .btn.primary { background: #2f9c5e; border-color: #2f9c5e; color: #06130b; }
      input, select { background: #0d1712; color: #e8f1ea; border-color: #2a3d32; }
      .brand { color: #5fd08f; } .brand i { background: #2f9c5e; }
    }
  `;

  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function close() { if (host) { host.remove(); host = null; shadow = null; } document.removeEventListener('keydown', onKey, true); document.removeEventListener('mousedown', onOutside, true); }
  function onKey(e) { if (e.key === 'Escape') close(); }
  function onOutside(e) { if (host && !e.composedPath().includes(host)) close(); }
  function selectionRect() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount) { const r = sel.getRangeAt(0).getBoundingClientRect(); if (r.width || r.height) return r; }
    return { left: innerWidth / 2 - 150, right: innerWidth / 2 + 150, top: 80, bottom: 80 };
  }
  function place(card) {
    const r = selectionRect(), w = card.offsetWidth, h = card.offsetHeight;
    let left = Math.min(Math.max(8, r.left), innerWidth - w - 8);
    let top = r.bottom + 8;
    if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 8);
    card.style.left = left + 'px'; card.style.top = top + 'px';
  }
  // Natural size for the edit form: 1500 g -> 1.5 kg, 750 ml -> 750 ml, 30 -> 30 pcs
  function naturalSize(dim, base) {
    if (dim === 'm') return base >= 1000 ? [round(base / 1000), 'kg'] : [round(base), 'g'];
    if (dim === 'v') return base >= 1000 ? [round(base / 1000), 'l'] : [round(base), 'ml'];
    return [round(base), 'pcs'];
  }
  function round(v) { return Math.round(v * 1000) / 1000; }

  // How does this compare with what's already in the list?
  function compareLine(item) {
    const same = (st && st.items || []).filter(i => i.dim === item.dim && i.cur === item.cur);
    if (!same.length) return null;
    const mine = U.rankValue(item.price, item.base);
    const best = same.reduce((a, b) => (U.rankValue(b.price, b.base) < U.rankValue(a.price, a.base) ? b : a));
    const bv = U.rankValue(best.price, best.base);
    if (mine <= bv * 1.0005) return { good: true, text: 'Cheapest per unit of ' + (same.length + 1) + ' in your compare list.' };
    const pct = Math.round((mine / bv - 1) * 100);
    return { good: false, text: (pct < 1 ? 'About the same as' : pct + '% dearer per unit than') + ' “' + best.name.slice(0, 40) + '” in your list.' };
  }

  async function show(text, opts) {
    opts = opts || {};
    await ready;
    text = String(text || '').trim();
    const r = U.parse(text, st.prefs);
    close();
    host = document.createElement('unitwise-card');
    shadow = host.attachShadow({ mode: 'closed' });
    const style = el('style'); style.textContent = CSS; shadow.appendChild(style);
    const card = el('div', 'card');
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Unitwise price per unit');
    const top = el('div', 'top');
    const brand = el('div', 'brand'); brand.append(el('i'), document.createTextNode('Unitwise'));
    const x = el('button', 'x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.onclick = close;
    top.append(brand, x); card.appendChild(top);

    const view = el('div');
    const form = el('form'); form.hidden = true; form.noValidate = true;
    card.append(view, form);

    let cur = r.ok ? { price: r.price, base: r.base, dim: r.dim, noun: r.noun, cur: r.cur, sym: r.sym, qtyLabel: r.qtyLabel } : null;
    const name = U.guessName(text) || document.title.slice(0, 60);

    function renderView(notes, alts) {
      view.textContent = '';
      if (!cur) {
        view.appendChild(el('p', 'err', r.error));
        return;
      }
      const u = U.unitPrice(cur.price, cur.dim, cur.base, cur.noun, st.prefs);
      const big = el('div', 'big'); big.append(document.createTextNode(U.money(u.value, cur.sym, cur.cur)), el('small', null, ' per ' + u.per));
      view.appendChild(big);
      view.appendChild(el('div', 'muted', U.money(cur.price, cur.sym, cur.cur) + ' for ' + cur.qtyLabel + (cur.qtyLabel !== U.fmtQty(cur.dim, cur.base, cur.noun) ? ' = ' + U.fmtQty(cur.dim, cur.base, cur.noun) : '')));
      if (cur.dim === 'm' || cur.dim === 'v') {
        const other = U.unitPrice(cur.price, cur.dim, cur.base, null, cur.dim === 'm' ? { mass: st.prefs.mass === 'kg' ? '100g' : 'kg' } : { volume: st.prefs.volume === 'L' ? '100ml' : 'L' });
        view.appendChild(el('div', 'alt muted', '= ' + U.money(other.value, cur.sym, cur.cur) + ' per ' + other.per));
      }
      (alts || []).forEach(a => { if (a.unit) view.appendChild(el('div', 'alt muted', 'or ' + U.money(a.unit.value, cur.sym, cur.cur) + ' per ' + a.unit.per + ' (' + a.label + ')')); });
      if (name) { const n = el('div', 'name muted', name); n.title = name; view.appendChild(n); }
      (notes || []).forEach(t => view.appendChild(el('div', 'note', t)));
      const c = compareLine(cur);
      if (c) view.appendChild(el('div', 'cmp' + (c.good ? '' : ' worse'), c.text));
    }

    // ----- edit form -----
    const [n0, u0] = cur ? naturalSize(cur.dim, cur.base) : [r.qty ? naturalSize(r.qty.dim, r.qty.base)[0] : '', r.qty ? naturalSize(r.qty.dim, r.qty.base)[1] : 'g'];
    const fName = el('input'); fName.value = name; fName.maxLength = 120;
    const fPrice = el('input'); fPrice.inputMode = 'decimal'; fPrice.value = cur ? cur.price : (r.price ? r.price.value : '');
    const fAmt = el('input'); fAmt.inputMode = 'decimal'; fAmt.value = n0;
    const fUnit = el('select');
    [['g', 'g'], ['kg', 'kg'], ['ml', 'ml'], ['l', 'L'], ['pcs', 'pieces'], ['oz', 'oz'], ['lb', 'lb'], ['fl oz', 'fl oz']].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; fUnit.appendChild(o); });
    fUnit.value = u0;
    const fPacks = el('input'); fPacks.inputMode = 'numeric'; fPacks.value = '1';
    const status = el('div', 'status'); status.setAttribute('aria-live', 'polite');
    const lab = (t, input, cls) => { const l = el('label', cls); l.append(document.createTextNode(t), input); return l; };
    const sizeRow = el('div', 'sizeRow'); sizeRow.append(fAmt, fUnit);
    const sizeLab = el('label'); sizeLab.append(document.createTextNode('Size of one pack'), sizeRow);
    form.append(lab('Product name', fName, 'full'), lab('Total price for all packs (' + ((cur && cur.sym) || (r.price && r.price.sym) || '₹').trim() + ')', fPrice, 'full'), sizeLab, lab('How many packs', fPacks), status);
    function fromForm() {
      const m = U.fromManual(String(fPrice.value).replace(/[^\d.]/g, ''), String(fAmt.value).replace(',', '.'), fUnit.value, fPacks.value, st.prefs);
      if (!m.ok) { status.textContent = m.error; status.className = 'status bad'; return null; }
      status.className = 'status';
      const sym = (cur && cur.sym) || (r.price && r.price.sym) || '₹', code = (cur && cur.cur) || (r.price && r.price.cur) || 'INR';
      status.textContent = U.money(m.price, sym, code) + ' for ' + m.qtyTotal + ' → ' + U.money(m.unit.value, sym, code) + ' per ' + m.unit.per;
      return { price: m.price, base: m.base, dim: m.dim, noun: m.noun, cur: code, sym, qtyLabel: m.qtyLabel };
    }
    form.addEventListener('input', fromForm);
    form.addEventListener('submit', e => { e.preventDefault(); add(); });

    const row = el('div', 'row');
    const addBtn = el('button', 'btn primary', 'Add to compare'); addBtn.type = 'button';
    const editBtn = el('button', 'btn', cur ? 'Fix numbers' : 'Type it in'); editBtn.type = 'button';
    row.append(addBtn, editBtn); card.appendChild(row);
    if (!cur) addBtn.hidden = true;

    editBtn.onclick = () => {
      form.hidden = !form.hidden;
      editBtn.textContent = form.hidden ? 'Fix numbers' : 'Done';
      addBtn.hidden = false;
      if (!form.hidden) { fromForm(); (cur ? fPrice : (fPrice.value ? fAmt : fPrice)).focus(); }
      else { const f = fromForm(); if (f) { cur = f; renderView([], []); } }
      place(card);
    };
    async function add() {
      if (!form.hidden) { const f = fromForm(); if (!f) return; cur = f; }
      if (!cur) return;
      const item = Object.assign({}, cur, { name: (fName.value || name || 'Item').trim(), url: location.href, host: location.hostname.replace(/^www\./, '') });
      await S.addItem(item);
      st = await S.load();
      addBtn.textContent = 'Added ✓'; addBtn.disabled = true;
      form.hidden = true; editBtn.textContent = 'Fix numbers';
      const n = st.items.filter(i => i.dim === cur.dim).length;
      view.appendChild(el('div', 'muted', n > 1 ? n + ' items to compare — open the Unitwise button in the toolbar.' : 'Saved. Add another size or brand to compare.'));
      place(card);
    }
    addBtn.onclick = add;

    renderView(r.ok ? r.notes : [], r.ok ? r.alts : []);
    if (!r.ok && r.partial) { form.hidden = false; editBtn.textContent = 'Done'; addBtn.hidden = false; fromForm(); }
    shadow.appendChild(card);
    (document.body || document.documentElement).appendChild(host);
    place(card);
    if (!r.ok && r.partial) setTimeout(() => (r.price ? fAmt : fPrice).focus(), 0); else x.focus({ preventScroll: true });
    document.addEventListener('keydown', onKey, true);
    setTimeout(() => document.addEventListener('mousedown', onOutside, true), 0);
  }

  globalThis.__unitwiseChip = { show, close };
})();
