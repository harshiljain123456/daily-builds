/* Hourbridge settings page. */
(async function () {
  'use strict';
  const H = globalThis.Hourbridge, S = globalThis.HBStore;
  const $ = id => document.getElementById(id);
  const ext = S.inExtension && chrome.permissions && chrome.scripting;
  let st = await S.load();

  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 1500); }
  async function save(msg) { st = await S.save(st); toast(msg || 'Saved'); paintHomeNow(); }

  // Time zone list, grouped by region, labelled with current offset.
  const zones = H.allZones();
  const now = Date.now();
  const groups = {};
  for (const tz of zones) {
    const g = tz.includes('/') ? tz.split('/')[0] : 'Other';
    (groups[g] = groups[g] || []).push(tz);
  }
  const home = $('home');
  for (const g of Object.keys(groups).sort()) {
    const og = document.createElement('optgroup'); og.label = g;
    for (const tz of groups[g]) {
      const o = document.createElement('option'); o.value = tz;
      o.textContent = `${tz.replace(/_/g, ' ')} (${H.fmtOffset(H.offsetAt(now, tz))})`;
      og.append(o);
    }
    home.append(og);
  }
  if (!zones.includes(st.home)) { const o = document.createElement('option'); o.value = st.home; o.textContent = `${st.home.replace(/_/g, ' ')} (${H.fmtOffset(H.offsetAt(now, st.home))})`; home.prepend(o); }

  function paint() {
    home.value = st.home;
    $('homeLabel').value = st.homeLabel;
    $('h24').checked = st.h24;
    $('workStart').value = st.workStart;
    $('workEnd').value = st.workEnd;
    $('ist').value = st.ist;
    $('cst').value = st.cst;
    $('auto').checked = st.auto;
    paintHomeNow(); paintWork();
  }
  function paintHomeNow() {
    const d = H.describe(Date.now(), st.home, st.h24);
    $('homeNow').textContent = `It’s ${d.time} (${d.abbr}) on ${d.date} there right now.` + (st.home !== H.localZone() ? ` Your computer is set to ${H.localZone()}.` : '');
  }
  function fmtH(h) { return st.h24 ? `${String(h).padStart(2, '0')}:00` : `${h % 12 || 12} ${h < 12 || h === 24 ? 'AM' : 'PM'}`; }
  function paintWork() {
    const s = parseInt($('workStart').value, 10), e = parseInt($('workEnd').value, 10);
    const el = $('workStatus');
    if (!Number.isFinite(s) || !Number.isFinite(e) || s < 0 || s > 23 || e < 1 || e > 24) { el.className = 'status-line bad'; el.textContent = 'Use whole hours: start 0–23, end 1–24.'; return false; }
    if (e <= s) { el.className = 'status-line bad'; el.textContent = 'The end must be later than the start (e.g. 9 to 18).'; return false; }
    el.className = 'status-line ok'; el.textContent = `✓ ${fmtH(s)} – ${fmtH(e)}, ${e - s} hours`;
    return true;
  }

  home.addEventListener('change', () => {
    const oldAuto = H.cityName(st.home);
    const wasAuto = !st.homeLabel || st.homeLabel === oldAuto;
    st.home = home.value;
    if (wasAuto) { st.homeLabel = H.cityName(st.home); $('homeLabel').value = st.homeLabel; }
    save();
  });
  $('homeLabel').addEventListener('change', e => { st.homeLabel = e.target.value.trim() || H.cityName(st.home); e.target.value = st.homeLabel; save(); });
  $('h24').addEventListener('change', e => { st.h24 = e.target.checked; paintWork(); save(); });
  for (const id of ['workStart', 'workEnd']) $(id).addEventListener('input', () => {
    if (paintWork()) { st.workStart = +$('workStart').value; st.workEnd = +$('workEnd').value; save(); }
  });
  $('ist').addEventListener('change', e => { st.ist = e.target.value; save(); });
  $('cst').addEventListener('change', e => { st.cst = e.target.value; save(); });

  // Auto-convert on selection: needs optional host permission + a registered content script.
  const SCRIPT_ID = 'hourbridge-auto';
  async function setAuto(on) {
    const msg = $('autoStatus');
    if (!ext) { msg.className = 'status-line'; msg.textContent = 'Available after installing the extension.'; $('auto').checked = false; return; }
    try {
      if (on) {
        const ok = await chrome.permissions.request({ origins: ['<all_urls>'] });
        if (!ok) { $('auto').checked = false; msg.className = 'status-line bad'; msg.textContent = 'Permission not granted — right-click and the shortcut still work.'; return; }
        const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
        if (!existing.length) await chrome.scripting.registerContentScripts([{ id: SCRIPT_ID, matches: ['<all_urls>'], js: ['parse.js', 'store.js', 'chip.js'], runAt: 'document_idle', allFrames: false }]);
        st.auto = true; await save('Auto-convert on');
        msg.className = 'status-line ok'; msg.textContent = '✓ On. Reload open tabs for it to start there.';
      } else {
        try { await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] }); } catch (e) { /* not registered */ }
        try { await chrome.permissions.remove({ origins: ['<all_urls>'] }); } catch (e) { /* ignore */ }
        st.auto = false; await save('Auto-convert off');
        msg.className = 'status-line'; msg.textContent = 'Off. Right-click → Convert to my time still works.';
      }
    } catch (e) {
      $('auto').checked = st.auto;
      msg.className = 'status-line bad'; msg.textContent = 'Chrome refused that change: ' + (e && e.message ? e.message : e);
    }
  }
  $('auto').addEventListener('change', e => setAuto(e.target.checked));
  if (!ext) { $('auto').disabled = true; $('autoStatus').textContent = 'This is the web demo — install the extension to use this.'; $('shortcutHelp').hidden = true; }

  // Backup
  $('exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ app: 'hourbridge', exported: new Date().toISOString(), settings: st }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'hourbridge-settings.json';
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    $('backupStatus').className = 'status-line ok'; $('backupStatus').textContent = `✓ Exported ${st.clocks.length + 1} clocks and your settings.`;
  });
  $('importBtn').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    const msg = $('backupStatus');
    try {
      const data = JSON.parse(await f.text());
      const s = data && data.settings ? data.settings : data;
      if (!s || typeof s !== 'object' || !('home' in s || 'clocks' in s)) throw new Error('not a Hourbridge file');
      const auto = st.auto; // permission state can't be imported
      st = S.clean(s); st.auto = auto;
      await save('Imported');
      paint();
      msg.className = 'status-line ok'; msg.textContent = `✓ Restored ${st.clocks.length + 1} clocks.`;
    } catch (err) {
      msg.className = 'status-line bad'; msg.textContent = 'That file isn’t a Hourbridge settings export (.json). Nothing was changed.';
    }
  });
  $('resetBtn').addEventListener('click', async () => {
    if (!confirm('Reset clocks and settings to the defaults?')) return;
    const auto = st.auto;
    st = S.defaults(); st.auto = auto;
    await save('Reset'); paint();
    $('backupStatus').className = 'status-line'; $('backupStatus').textContent = 'Back to defaults.';
  });

  S.onChange(s => { st = s; paint(); });
  paint();
})();
