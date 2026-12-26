/* Unitwise storage: compare list + settings. chrome.storage.local inside the extension,
 * localStorage on the landing-page demo. Nothing ever leaves the device. */
(function (root) {
  'use strict';
  if (root.UWStore) return;
  const KEY = 'unitwise.v1';
  const hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
  const MAX_ITEMS = 200;

  function defaults() { return { v: 1, prefs: { mass: 'kg', volume: 'L' }, items: [] }; }

  function cleanItem(i) {
    if (!i || typeof i !== 'object') return null;
    const price = +i.price, base = +i.base;
    if (!(price > 0) || !(base > 0) || !['m', 'v', 'c'].includes(i.dim)) return null;
    return {
      id: String(i.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 7)).slice(0, 40),
      name: String(i.name || 'Unnamed item').slice(0, 120),
      price, base, dim: i.dim,
      cur: /^[A-Z]{3}$/.test(i.cur) ? i.cur : 'INR',
      sym: String(i.sym == null ? '₹' : i.sym).slice(0, 5),
      noun: i.dim === 'c' ? String(i.noun || 'piece').slice(0, 20) : null,
      qtyLabel: String(i.qtyLabel || '').slice(0, 60),
      url: /^https?:\/\//.test(i.url || '') ? String(i.url).slice(0, 500) : '',
      host: String(i.host || '').slice(0, 80),
      added: +i.added || Date.now(),
    };
  }
  function clean(s) {
    const d = defaults();
    s = s && typeof s === 'object' ? s : {};
    const prefs = Object.assign({}, d.prefs, s.prefs || {});
    if (!['kg', '100g'].includes(prefs.mass)) prefs.mass = 'kg';
    if (!['L', '100ml'].includes(prefs.volume)) prefs.volume = 'L';
    const items = (Array.isArray(s.items) ? s.items : []).map(cleanItem).filter(Boolean).slice(0, MAX_ITEMS);
    return { v: 1, prefs, items };
  }

  function load() {
    if (hasChrome) return new Promise(res => chrome.storage.local.get(KEY, r => res(clean(r && r[KEY]))));
    try { return Promise.resolve(clean(JSON.parse(localStorage.getItem(KEY) || 'null'))); } catch (e) { return Promise.resolve(defaults()); }
  }
  function save(s) {
    s = clean(s);
    if (hasChrome) return new Promise(res => chrome.storage.local.set({ [KEY]: s }, () => res(s)));
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage full or blocked */ }
    listeners.forEach(f => f(s));
    return Promise.resolve(s);
  }
  async function update(fn) { const s = await load(); const r = fn(s); return save(r || s); }
  async function addItem(item) {
    let added = null;
    await update(s => { added = cleanItem(item); if (added) s.items.unshift(added); });
    return added;
  }
  const listeners = [];
  function onChange(f) {
    listeners.push(f);
    if (hasChrome && chrome.storage.onChanged) chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch[KEY]) f(clean(ch[KEY].newValue)); });
    else if (typeof addEventListener === 'function') addEventListener('storage', e => { if (e.key === KEY) { try { f(clean(JSON.parse(e.newValue || 'null'))); } catch (err) { /* ignore */ } } });
  }

  root.UWStore = { load, save, update, addItem, onChange, clean, cleanItem, KEY };
})(typeof globalThis !== 'undefined' ? globalThis : this);
