/* Hourbridge settings — chrome.storage.sync inside the extension, localStorage on the demo web page. */
(function (root) {
  'use strict';
  if (root.HBStore) return;
  const KEY = 'hourbridge.settings';
  const hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync;

  function defaults() {
    const H = root.Hourbridge;
    const home = H ? H.localZone() : 'UTC';
    const pool = [
      { tz: 'America/New_York', label: 'New York' },
      { tz: 'Europe/London', label: 'London' },
      { tz: 'America/Los_Angeles', label: 'San Francisco' },
      { tz: 'Asia/Kolkata', label: 'Bengaluru' },
      { tz: 'UTC', label: 'UTC' },
    ];
    return {
      v: 1,
      home,
      homeLabel: H ? H.cityName(home) : home,
      clocks: pool.filter(c => c.tz !== home).slice(0, 3),
      h24: false,
      workStart: 9,
      workEnd: 18,
      cst: 'US',
      ist: 'IN',
      auto: false,
    };
  }

  function clean(s) {
    const d = defaults();
    const out = Object.assign({}, d, s || {});
    const H = root.Hourbridge;
    const ok = tz => typeof tz === 'string' && (!H || H.validTz(tz));
    if (H) out.home = H.canonical(out.home);
    if (!ok(out.home)) out.home = d.home;
    if (typeof out.homeLabel !== 'string' || !out.homeLabel.trim()) out.homeLabel = H ? H.cityName(out.home) : out.home;
    out.clocks = Array.isArray(out.clocks) ? out.clocks.filter(c => c && ok(c.tz)).slice(0, 12).map(c => ({ tz: c.tz, label: String(c.label || c.tz).slice(0, 40) })) : d.clocks;
    out.h24 = !!out.h24;
    out.auto = !!out.auto;
    out.workStart = clampInt(out.workStart, 0, 23, 9);
    out.workEnd = clampInt(out.workEnd, 1, 24, 18);
    if (out.workEnd <= out.workStart) { out.workStart = 9; out.workEnd = 18; }
    if (!['US', 'CN'].includes(out.cst)) out.cst = 'US';
    if (!['IN', 'IL', 'IE'].includes(out.ist)) out.ist = 'IN';
    return out;
  }
  function clampInt(v, lo, hi, dflt) { v = parseInt(v, 10); return Number.isFinite(v) && v >= lo && v <= hi ? v : dflt; }

  async function load() {
    try {
      if (hasChrome) { const r = await chrome.storage.sync.get(KEY); return clean(r[KEY]); }
      return clean(JSON.parse(localStorage.getItem(KEY) || 'null'));
    } catch (e) { return clean(null); }
  }
  async function save(s) {
    s = clean(s);
    try {
      if (hasChrome) await chrome.storage.sync.set({ [KEY]: s });
      else localStorage.setItem(KEY, JSON.stringify(s));
    } catch (e) { /* storage blocked — keep working in memory */ }
    return s;
  }
  function onChange(fn) {
    if (hasChrome && chrome.storage.onChanged) chrome.storage.onChanged.addListener((ch, area) => { if (area === 'sync' && ch[KEY]) fn(clean(ch[KEY].newValue)); });
    else root.addEventListener && root.addEventListener('storage', e => { if (e.key === KEY) fn(clean(JSON.parse(e.newValue || 'null'))); });
  }

  root.HBStore = { KEY, load, save, clean, defaults, onChange, inExtension: !!(typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id) };
})(typeof globalThis !== 'undefined' ? globalThis : this);
