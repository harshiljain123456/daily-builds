/* Hourbridge on-page chip. Injected on demand (right-click / shortcut), or on every page when the
 * user turns on "Convert when I select a time" in Settings. Reads nothing but the selected text,
 * sends nothing anywhere. Rendered in a closed shadow root so page styles can't break it. */
(function () {
  'use strict';
  if (window.__hourbridgeChip) return;
  const H = globalThis.Hourbridge, S = globalThis.HBStore;
  if (!H || !S) return;

  let st = null, host = null, shadow = null;
  const ready = S.load().then(s => { st = s; });
  S.onChange(s => { st = s; });

  const CSS = `
    :host { all: initial; }
    .card { position: fixed; z-index: 2147483647; max-width: 320px; min-width: 220px; box-sizing: border-box;
      font: 13px/1.4 ui-rounded, "SF Pro Rounded", "Segoe UI", system-ui, -apple-system, Roboto, sans-serif;
      background: #fffdf8; color: #17203a; border: 1px solid #e4dccb; border-radius: 14px; padding: 10px 12px 10px;
      box-shadow: 0 12px 34px rgba(16,20,42,.22), 0 2px 6px rgba(16,20,42,.12); }
    @media (prefers-color-scheme: dark) { .card { background: #181e3a; color: #eef0fa; border-color: #2a3260; } .muted, .src { color: #a4abc6 !important; } .note { background:#3a2e13 !important; color:#ffd58a !important; } .btn { background:#10142a !important; color:#eef0fa !important; border-color:#2a3260 !important; } }
    .top { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 2px; }
    .brand { font-size: 11px; font-weight: 800; letter-spacing: .07em; text-transform: uppercase; color: #e0892a; }
    .x { all: unset; cursor: pointer; width: 24px; height: 24px; display: grid; place-items: center; border-radius: 7px; font-size: 17px; color: inherit; opacity: .7; }
    .x:hover, .x:focus-visible { opacity: 1; background: rgba(224,137,42,.18); }
    .src { color: #5d6378; font-size: 12px; }
    .item + .item { margin-top: 8px; padding-top: 8px; border-top: 1px dashed rgba(128,128,128,.35); }
    .big { font-size: 22px; font-weight: 800; letter-spacing: -.02em; font-variant-numeric: tabular-nums; margin: 1px 0; }
    .muted { color: #5d6378; font-size: 12px; }
    .badge { display: inline-block; font-size: 10.5px; font-weight: 800; padding: 1px 6px; border-radius: 99px; background: #e0892a; color: #fff; margin-left: 4px; vertical-align: 2px; }
    .others { margin: 4px 0 0; padding: 0; list-style: none; font-size: 12px; }
    .others b { font-variant-numeric: tabular-nums; }
    .note { margin-top: 8px; font-size: 11.5px; padding: 6px 8px; border-radius: 8px; background: #fff4dd; color: #7a4b00; }
    .err { font-size: 13px; }
    .row { display: flex; gap: 6px; margin-top: 8px; }
    .btn { all: unset; cursor: pointer; font-weight: 700; font-size: 12px; padding: 5px 10px; border-radius: 99px; border: 1.5px solid #e4dccb; background: #f7f3ea; color: #17203a; }
    .btn:hover, .btn:focus-visible { border-color: #e0892a; }
  `;

  function close() { if (host) { host.remove(); host = null; shadow = null; } document.removeEventListener('keydown', onKey, true); document.removeEventListener('mousedown', onOutside, true); }
  function onKey(e) { if (e.key === 'Escape') close(); }
  function onOutside(e) { if (host && !e.composedPath().includes(host)) close(); }

  function selectionRect() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount) {
      const r = sel.getRangeAt(0).getBoundingClientRect();
      if (r.width || r.height) return r;
    }
    return { left: innerWidth / 2 - 140, right: innerWidth / 2 + 140, top: 80, bottom: 80 };
  }

  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  async function show(text, opts) {
    opts = opts || {};
    await ready;
    text = String(text || '').trim();
    const r = H.parse(text, { home: st.home, cst: st.cst, ist: st.ist });
    if (opts.quiet && (r.error || !r.items.length || r.items.every(i => i.assumed))) return; // auto mode: stay out of the way
    close();
    host = document.createElement('hourbridge-chip');
    shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style'); style.textContent = CSS; shadow.append(style);
    const card = el('div', 'card');
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Hourbridge time conversion');
    const top = el('div', 'top');
    top.append(el('span', 'brand', 'Hourbridge · your time'));
    const x = el('button', 'x', '×'); x.setAttribute('aria-label', 'Close'); x.addEventListener('click', close);
    top.append(x); card.append(top);

    if (!text) {
      card.append(el('div', 'err', 'Select a time on the page first (like “3pm PST”), then try again.'));
    } else if (r.error) {
      card.append(el('div', 'err', r.error));
    } else {
      let copyText = [];
      for (const it of r.items.slice(0, 4)) {
        const item = el('div', 'item');
        const srcT = H.fmtTime(it.start, it.zone, st.h24) + (it.end ? ' – ' + H.fmtTime(it.end, it.zone, st.h24) : '');
        item.append(el('div', 'src', `${srcT} ${it.sourceAbbr} · ${H.fmtDate(it.start, it.zone)}`));
        const me = H.describe(it.start, st.home, st.h24, it.sourceDate);
        const big = el('div', 'big', me.time + (it.end ? ' – ' + H.fmtTime(it.end, st.home, st.h24) : ''));
        if (me.dayShift) big.append(el('span', 'badge', me.dayShift > 0 ? 'next day' : 'day before'));
        item.append(big);
        item.append(el('div', 'muted', `${me.date} · ${me.abbr} · ${st.homeLabel}`));
        const ul = el('ul', 'others');
        for (const c of st.clocks.slice(0, 3)) {
          if (c.tz === it.zone || c.tz === st.home) continue;
          const d = H.describe(it.start, c.tz, st.h24, H.partsIn(it.start, st.home));
          const li = el('li'); li.append(el('b', null, d.time), document.createTextNode(` ${d.abbr} · ${c.label}${d.dayShift ? ' · ' + d.date : ''}`));
          ul.append(li);
        }
        if (ul.children.length) item.append(ul);
        card.append(item);
        copyText.push(`${me.date}, ${me.time}${it.end ? '–' + H.fmtTime(it.end, st.home, st.h24) : ''} ${me.abbr}`);
      }
      if (r.notes.length) card.append(el('div', 'note', r.notes.slice(0, 2).join(' ')));
      const row = el('div', 'row');
      const cp = el('button', 'btn', 'Copy my time');
      cp.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(copyText.join('\n')); cp.textContent = 'Copied ✓'; }
        catch (e) { cp.textContent = 'Copy blocked here'; }
      });
      row.append(cp);
      card.append(row);
    }
    shadow.append(card);
    document.documentElement.append(host);

    // Position under (or above) the selection, kept on screen.
    const rect = selectionRect();
    const w = Math.min(320, innerWidth - 16);
    card.style.width = w + 'px';
    let left = Math.max(8, Math.min(rect.left, innerWidth - w - 8));
    card.style.left = left + 'px';
    const h = card.offsetHeight;
    let topPx = rect.bottom + 8;
    if (topPx + h > innerHeight - 8) topPx = Math.max(8, rect.top - h - 8);
    card.style.top = topPx + 'px';

    document.addEventListener('keydown', onKey, true);
    setTimeout(() => document.addEventListener('mousedown', onOutside, true), 0);
    if (!opts.quiet) x.focus({ preventScroll: true });
  }

  // Auto mode: show the chip when the user finishes selecting text that contains a time + zone.
  let tmr = null;
  document.addEventListener('mouseup', e => {
    if (!st || !st.auto) return;
    if (host && e.composedPath().includes(host)) return;
    clearTimeout(tmr);
    tmr = setTimeout(() => {
      const t = String(window.getSelection() || '').trim();
      if (t.length >= 3 && t.length <= 160) show(t, { quiet: true });
    }, 220);
  }, true);

  window.__hourbridgeChip = { show, close };
})();
