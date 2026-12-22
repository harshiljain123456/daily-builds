/* Hourbridge popup: quick converter + world clocks + meeting planner. */
(async function () {
  'use strict';
  const H = globalThis.Hourbridge, S = globalThis.HBStore;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const STEP = 15 * 60000;

  let st = await S.load();
  let planned = null; // absolute ms when the user is planning; null = live "now"
  let lastParse = null;

  if (S.inExtension) document.body.classList.add('in-ext');
  if (S.inExtension && chrome.runtime.openOptionsPage) {
    $('settingsLink').addEventListener('click', e => { e.preventDefault(); chrome.runtime.openOptionsPage(); });
  }
  S.onChange(s => { st = s; renderAll(); });

  // ---------- helpers ----------
  const roundedNow = () => Math.floor(Date.now() / STEP) * STEP;
  const instant = () => planned == null ? Date.now() : planned;
  function allClocks() {
    return [{ tz: st.home, label: st.homeLabel, home: true }].concat(st.clocks.filter(c => !(c.tz === st.home && c.label === st.homeLabel)));
  }
  function statusOf(hour) {
    if (hour >= st.workStart && hour < st.workEnd) return ['work', 'Working hours'];
    if (hour >= 6 && hour < st.workStart) return ['edge', 'Early morning'];
    if (hour >= st.workEnd && hour < 22) return ['edge', 'Evening'];
    return ['night', 'Night'];
  }
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 1600);
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copied'); }
    catch (e) {
      const ta = el('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('Copied'); } catch (e2) { toast('Couldn’t copy — select and copy manually'); }
      ta.remove();
    }
  }
  function relLabel(ms) {
    const diff = Math.round((ms - Date.now()) / 60000);
    if (Math.abs(diff) < 8) return 'now';
    const a = Math.abs(diff), dd = Math.floor(a / 1440), h = Math.floor((a % 1440) / 60), m = a % 60;
    const s = [dd ? `${dd} day${dd > 1 ? 's' : ''}` : '', h ? h + 'h' : '', m && !dd ? m + 'm' : ''].filter(Boolean).join(' ') || '1 day';
    return diff > 0 ? `in ${s}` : `${s} ago`;
  }
  function lineFor(ms, clocks) {
    const ref = H.partsIn(ms, st.home);
    const parts = clocks.map((c, i) => {
      const d = H.describe(ms, c.tz, st.h24, ref);
      const date = i === 0 || d.dayShift ? `${d.date}, ` : '';
      return `${date}${d.time} ${d.abbr} (${c.label})`;
    });
    return parts.join(' · ');
  }

  // ---------- converter ----------
  const conv = $('convInput');
  conv.addEventListener('input', () => { renderConvert(); try { sessionStorage.setItem('hb.conv', conv.value); } catch (e) {} });
  $('convClear').addEventListener('click', () => { conv.value = ''; renderConvert(); conv.focus(); try { sessionStorage.removeItem('hb.conv'); } catch (e) {} });
  try { const prev = sessionStorage.getItem('hb.conv'); if (prev) conv.value = prev; } catch (e) {}
  const qp = new URLSearchParams(location.search).get('q');
  if (qp) conv.value = qp;

  function renderConvert() {
    const out = $('convOut'); out.replaceChildren();
    const text = conv.value.trim();
    $('convClear').hidden = !text;
    if (!text) { lastParse = null; return; }
    const r = H.parse(text, { home: st.home, cst: st.cst, ist: st.ist });
    lastParse = r;
    if (r.error) { out.append(el('div', 'err', r.error)); return; }
    const others = allClocks().filter(c => !c.home);
    for (const it of r.items) {
      const card = el('div', 'result');
      const src = el('div', 'r-src');
      const srcTime = H.fmtTime(it.start, it.zone, st.h24) + (it.end ? ' – ' + H.fmtTime(it.end, it.zone, st.h24) : '');
      src.append(el('b', null, srcTime), document.createTextNode(` ${it.sourceAbbr} · ${H.fmtDate(it.start, it.zone)} · ${it.sourceLabel}`));
      card.append(src);

      const me = H.describe(it.start, st.home, st.h24, it.sourceDate);
      const main = el('div', 'r-main');
      const tm = el('span', 'r-time', me.time + (it.end ? ' – ' + H.fmtTime(it.end, st.home, st.h24) : ''));
      main.append(tm);
      const dt = el('span', 'r-date', `${me.date} · ${me.abbr} · ${st.homeLabel}`);
      main.append(dt);
      if (me.dayShift) main.append(el('span', 'badge', me.dayShift > 0 ? (me.dayShift === 1 ? 'next day' : `+${me.dayShift} days`) : (me.dayShift === -1 ? 'previous day' : `${me.dayShift} days`)));
      card.append(main);
      const rel = relLabel(it.start);
      const relP = el('div', 'r-src', rel === 'now' ? 'That’s right now.' : rel.startsWith('in ') ? `Starts ${rel}.` : `That was ${rel}.`);
      card.append(relP);

      if (others.length) {
        const ul = el('ul', 'r-others');
        for (const c of others.slice(0, 5)) {
          if (c.tz === it.zone) continue;
          const d = H.describe(it.start, c.tz, st.h24, H.partsIn(it.start, st.home));
          const li = el('li');
          li.append(el('b', null, d.time), document.createTextNode(` ${d.abbr} · ${c.label}${d.dayShift ? ' · ' + d.date : ''}`));
          ul.append(li);
        }
        if (ul.children.length) card.append(ul);
      }
      const acts = el('div', 'r-actions');
      const b1 = el('button', 'ghost', 'Copy'); b1.type = 'button';
      b1.addEventListener('click', () => copy(`${it.raw} ${it.sourceAbbr} = ${me.date}, ${me.time}${it.end ? '–' + H.fmtTime(it.end, st.home, st.h24) : ''} ${me.abbr}`));
      const b2 = el('button', 'ghost', 'Show on my clocks'); b2.type = 'button';
      b2.addEventListener('click', () => { setPlanned(it.start); $('clkTitle').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      acts.append(b1, b2);
      card.append(acts);
      out.append(card);
    }
    if (r.notes.length) {
      const ul = el('ul', 'notes');
      r.notes.forEach(n => ul.append(el('li', null, n)));
      out.append(ul);
    }
  }

  // ---------- planner ----------
  const scrub = $('scrub');
  function setPlanned(ms) {
    planned = ms == null ? null : Math.round(ms / STEP) * STEP;
    renderClocks();
  }
  scrub.addEventListener('input', () => {
    const v = +scrub.value;
    setPlanned(v === 0 ? null : roundedNow() + v * 60000);
  });
  $('nowBtn').addEventListener('click', () => setPlanned(null));

  function renderPlanner() {
    const ms = instant();
    const off = planned == null ? 0 : Math.round((planned - roundedNow()) / 60000);
    scrub.min = Math.min(-720, off); scrub.max = Math.max(2160, off);
    scrub.value = off;
    const me = H.describe(ms, st.home, st.h24);
    const lbl = $('planLabel'); lbl.replaceChildren();
    if (planned == null) {
      lbl.append(document.createTextNode(`Now · ${me.date}, ${me.time} `), el('span', 'rel', `(${st.homeLabel})`));
    } else {
      lbl.append(document.createTextNode(`Planning: ${me.date}, ${me.time} `), el('span', 'rel', `(${st.homeLabel} · ${relLabel(ms)})`));
    }
    scrub.setAttribute('aria-valuetext', `${me.date}, ${me.time} your time`);
    $('nowBtn').hidden = planned == null;
    $('copyBtn').textContent = planned == null ? 'Copy current time for all clocks' : 'Copy this meeting time for all clocks';
  }

  function renderClocks() {
    renderPlanner();
    const ms = instant();
    const list = $('clockList'); list.replaceChildren();
    const clocks = allClocks();
    const homeRef = H.partsIn(ms, st.home);
    // The home day (midnight→midnight) containing the planned instant drives the strips.
    const dayStart = H.wallToUtc(homeRef.y, homeRef.m, homeRef.d, 0, 0, st.home);
    const markerPct = ((ms - dayStart) / 864e5) * 100;

    for (const c of clocks) {
      const d = H.describe(ms, c.tz, st.h24, homeRef);
      const [cls, label] = statusOf(d.parts.h);
      const li = el('li', 'clock' + (c.home ? ' home' : ''));
      const row = el('div', 'c-row');
      const left = el('div');
      const name = el('div', 'c-name');
      name.append(document.createTextNode(c.label));
      if (c.home) name.append(el('span', 'you', 'You'));
      name.append(el('span', 'status ' + cls, label));
      left.append(name);
      const diff = H.offsetAt(ms, c.tz) - H.offsetAt(ms, st.home);
      const offTxt = H.fmtOffset(H.offsetAt(ms, c.tz));
      left.append(el('div', 'c-meta', `${d.abbr === offTxt ? offTxt : d.abbr + ' · ' + offTxt}${c.home ? '' : ' · ' + H.fmtDiff(diff) + ' vs you'}`));
      const right = el('div', 'c-right');
      right.append(el('div', 'c-time', d.time));
      right.append(el('div', 'c-date', d.dayShift ? `${d.date} (${d.dayShift > 0 ? 'tomorrow' : 'yesterday'})` : d.date));
      row.append(left, right);
      li.append(row);

      // 24h strip
      const strip = el('div', 'strip');
      strip.setAttribute('role', 'group');
      strip.setAttribute('aria-label', `${c.label}: hours across your day`);
      for (let k = 0; k < 24; k++) {
        const t = dayStart + k * 36e5;
        const p = H.partsIn(t, c.tz);
        const [sc, sl] = statusOf(p.h);
        const b = el('button', sc + (p.h === 0 ? ' mid' : ''));
        b.type = 'button';
        b.textContent = st.h24 ? String(p.h) : String(p.h % 12 || 12);
        const myT = H.fmtTime(t, st.home, st.h24), theirT = H.fmtTime(t, c.tz, st.h24);
        b.title = `${myT} your time = ${theirT} in ${c.label} (${sl})`;
        b.setAttribute('aria-label', b.title);
        b.addEventListener('click', () => setPlanned(t + ((ms - dayStart) % 36e5)));
        strip.append(b);
      }
      const mk = el('span', 'marker'); mk.style.left = `calc(${markerPct}% )`;
      strip.append(mk);
      li.append(strip);

      if (!c.home) {
        const rm = el('button', 'remove', '×'); rm.type = 'button';
        rm.setAttribute('aria-label', `Remove ${c.label}`); rm.title = `Remove ${c.label}`;
        rm.addEventListener('click', async () => {
          const i = st.clocks.findIndex(x => x.tz === c.tz && x.label === c.label);
          if (i >= 0) { st.clocks.splice(i, 1); st = await S.save(st); renderAll(); toast(`Removed ${c.label}`); }
        });
        li.append(rm);
      }
      list.append(li);
    }
    if (clocks.length === 1) {
      const e = el('li', 'empty', 'Add the cities your clients, team or family are in — they’ll line up against your day.');
      list.append(e);
    } else {
      const lg = el('li', 'strip-legend');
      lg.innerHTML = '<span><i style="background:var(--work)"></i>Working hours</span><span><i style="background:var(--edge)"></i>Early / evening</span><span><i style="background:var(--night)"></i>Night</span>';
      list.append(lg);
    }
  }

  $('copyBtn').addEventListener('click', () => copy(lineFor(instant(), allClocks())));

  // ---------- add a clock ----------
  const addIn = $('addInput'), addList = $('addList');
  let sugg = [], active = -1;
  function renderSugg() {
    addList.replaceChildren();
    const q = addIn.value.trim();
    sugg = q ? H.searchPlaces(q, 8) : [];
    $('addMsg').textContent = q && !sugg.length ? `No place called “${q}”. Try a big nearby city or a zone like “UTC+4”.` : '';
    const m = /^(?:utc|gmt)\s*([+\-−])\s*(\d{1,2})$/i.exec(q);
    if (m && +m[2] <= 14) {
      // Etc/GMT zones have inverted signs.
      const tz = `Etc/GMT${m[1] === '+' ? '-' : '+'}${+m[2]}`;
      if (H.validTz(tz)) { sugg.unshift({ label: `UTC${m[1] === '+' ? '+' : '−'}${+m[2]}`, tz, sub: 'fixed offset' }); $('addMsg').textContent = ''; }
    }
    active = sugg.length ? 0 : -1;
    sugg.forEach((s, i) => {
      const li = el('li'); li.id = 'sg' + i; li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === active));
      const now = H.describe(Date.now(), s.tz, st.h24);
      li.append(el('span', null, s.label), el('small', null, `${s.sub} · ${now.time}`));
      li.addEventListener('mousedown', e => { e.preventDefault(); pick(i); });
      addList.append(li);
    });
    addList.hidden = !sugg.length;
    addIn.setAttribute('aria-expanded', String(!!sugg.length));
    addIn.setAttribute('aria-activedescendant', active >= 0 ? 'sg' + active : '');
  }
  function moveActive(d) {
    if (!sugg.length) return;
    active = (active + d + sugg.length) % sugg.length;
    [...addList.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
    addIn.setAttribute('aria-activedescendant', 'sg' + active);
    addList.children[active].scrollIntoView({ block: 'nearest' });
  }
  async function pick(i) {
    const s = sugg[i]; if (!s) return;
    if (st.clocks.some(c => c.tz === s.tz && c.label === s.label) || (s.tz === st.home && s.label === st.homeLabel)) {
      $('addMsg').textContent = `${s.label} is already on your list.`;
    } else if (st.clocks.length >= 12) {
      $('addMsg').textContent = 'You can keep up to 12 clocks. Remove one first.';
    } else {
      st.clocks.push({ tz: s.tz, label: s.label });
      st = await S.save(st);
      $('addMsg').textContent = '';
      toast(`Added ${s.label}`);
    }
    addIn.value = ''; renderSugg(); renderAll();
  }
  addIn.addEventListener('input', renderSugg);
  addIn.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); moveActive(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); moveActive(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (active >= 0) pick(active); }
    else if (e.key === 'Escape') { addIn.value = ''; renderSugg(); }
  });
  addIn.addEventListener('blur', () => setTimeout(() => { addList.hidden = true; addIn.setAttribute('aria-expanded', 'false'); }, 120));

  function renderAll() { renderConvert(); renderClocks(); }
  renderAll();
  setInterval(() => { if (planned == null) renderClocks(); }, 15000);
  if (!qp) conv.focus();
})();
