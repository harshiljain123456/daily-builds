import { STATUSES, SALARY_UNITS, CLOSED, FOLLOW_UP_DAYS, isoDay, addDays, niceDay, niceTime, daysBetween, relDays, blankJob, updateJob, reachedOn,
  lastChangeDay, agenda, stats, salaryText, salaryCheck, statusLabel, followUpNote, toCSV, importText, mergeJobs, sampleJobs, sourceFromHost } from './logic.js';
import { loadJobs, saveJobs, onJobsChanged, inExtension } from './store.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => isoDay();
let jobs = [];
let filter = 'active';
let query = '';
let editing = null; // job id or null for a new job

// ---------- web version extras (PWA) ----------
if (!inExtension) {
  $('webNote').hidden = false;
  const link = document.createElement('link');
  link.rel = 'manifest'; link.href = '../manifest.webmanifest';
  document.head.appendChild(link);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('../sw.js', { scope: '../' }).catch(() => {});
}

// ---------- persistence ----------
async function commit(next, msg) {
  jobs = next;
  await saveJobs(jobs);
  render();
  if (msg) toast(msg);
}
onJobsChanged(list => { jobs = list; render(); });

// ---------- render ----------
const TABS = [{ id: 'active', label: 'In progress' }, { id: 'all', label: 'All' }, ...STATUSES.map(s => ({ id: s.id, label: s.label }))];
const isActive = j => !CLOSED.has(j.status);

function render() {
  const has = jobs.length > 0;
  $('empty').hidden = has;
  $('content').hidden = !has;
  if (!has) return;
  const t = today();
  const st = stats(jobs, t);
  $('stTotal').textContent = st.total;
  $('stWeek').textContent = st.thisWeek;
  $('stHeard').textContent = st.applied ? st.heardPct + '%' : '–';
  $('stHeardTxt').textContent = st.applied ? `heard back (${st.heard} of ${st.applied} applied)` : 'heard back (apply to see this)';
  $('stInt').textContent = st.interviews;
  $('stOffer').textContent = st.offers;

  // Needs you
  const ag = agenda(jobs, t);
  $('agEmpty').hidden = ag.length > 0;
  $('agenda').innerHTML = ag.map(i => {
    const j = i.job;
    const acts = [];
    if (i.kind === 'followup' || i.kind === 'ghost') acts.push(`<button type="button" class="btn small" data-act="note" data-id="${j.id}">Write follow-up</button>`);
    if (i.kind === 'followup') acts.push(`<button type="button" class="btn small ghost" data-act="snooze" data-id="${j.id}">Remind me in 3 days</button>`);
    if (i.kind === 'ghost') acts.push(`<button type="button" class="btn small ghost" data-act="ghost" data-id="${j.id}">Mark as no reply</button>`);
    if (i.kind === 'deadline') acts.push(`<button type="button" class="btn small" data-act="applied" data-id="${j.id}">I applied</button>`);
    if (i.kind === 'interview') acts.push(`<button type="button" class="btn small" data-act="ics" data-id="${j.id}">Add to calendar</button>`);
    if (j.url) acts.push(`<a class="btn small ghost" href="${esc(safeUrl(j.url))}" target="_blank" rel="noopener">Open posting</a>`);
    return `<li><span class="ag-what${i.urgent ? ' urgent' : ''}">${esc(i.label)}</span>
      <span class="ag-job"><b>${esc(j.title || 'Untitled role')}</b>${j.company ? ' · ' + esc(j.company) : ''}</span>
      <span class="ag-acts">${acts.join('')}</span></li>`;
  }).join('');

  // Tabs with counts (the status tabs add up to "All")
  const count = id => id === 'all' ? jobs.length : id === 'active' ? jobs.filter(isActive).length : jobs.filter(j => j.status === id).length;
  $('tabs').innerHTML = TABS.filter(tb => tb.id === 'all' || tb.id === 'active' || count(tb.id) > 0 || tb.id === filter)
    .map(tb => `<button type="button" data-tab="${tb.id}" aria-pressed="${tb.id === filter}">${esc(tb.label)}<span class="n">${count(tb.id)}</span></button>`).join('');

  // List
  const q = query.toLowerCase();
  const shown = jobs
    .filter(j => filter === 'all' || (filter === 'active' ? isActive(j) : j.status === filter))
    .filter(j => !q || [j.title, j.company, j.location, j.notes, j.contact, j.source].join(' ').toLowerCase().includes(q))
    .sort((a, b) => rank(a) - rank(b) || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const closed = jobs.filter(j => !isActive(j)).length;
  $('tabSum').textContent = filter === 'active'
    ? `${shown.length} in progress${closed ? ` · ${closed} closed (rejected, no reply or withdrawn) are under All` : ''}${q ? ` matching “${query}”` : ''}`
    : `${shown.length} shown${q ? ` matching “${query}”` : ''}`;
  $('noMatch').hidden = shown.length > 0;
  $('noMatch').textContent = q ? `No jobs match “${query}”.` : 'No jobs with this status.';
  $('list').innerHTML = shown.map(card).join('');
}
const ORDER = { interview: 0, offer: 1, applied: 2, saved: 3, rejected: 4, ghosted: 5, withdrawn: 6 };
const rank = j => ORDER[j.status] ?? 9;

function card(j) {
  const t = today();
  const meta = [];
  const ap = reachedOn(j, 'applied');
  if (j.status === 'saved') meta.push(`Saved ${niceDay(isoDay(new Date(j.createdAt)), t)}`);
  else if (ap) { const d = daysBetween(ap, t); meta.push(`Applied ${niceDay(ap, t)}${d > 1 ? ` (${relDays(d)} ago)` : ''}`); }
  const sal = salaryText(j.salaryAmount, j.salaryUnit);
  if (sal) meta.push(esc(sal));
  if (j.interviewAt && !CLOSED.has(j.status) && daysBetween(t, j.interviewAt.slice(0, 10)) >= 0) meta.push(`<span class="warn">Interview ${esc(niceDay(j.interviewAt.slice(0, 10), t))}${niceTime(j.interviewAt) ? ', ' + niceTime(j.interviewAt) : ''}</span>`);
  if (j.followUp && !CLOSED.has(j.status) && j.status !== 'offer') {
    const d = daysBetween(t, j.followUp);
    meta.push(d <= 0 ? `<span class="warn">Follow up ${d === 0 ? 'today' : `(overdue ${relDays(-d)})`}</span>` : `Follow up ${esc(niceDay(j.followUp, t))}`);
  }
  if (j.applyBy && j.status === 'saved') meta.push(daysBetween(t, j.applyBy) < 0 ? `Deadline was ${esc(niceDay(j.applyBy, t))}` : `<span class="${daysBetween(t, j.applyBy) <= 3 ? 'warn' : ''}">Apply by ${esc(niceDay(j.applyBy, t))}</span>`);
  if (j.source) meta.push(esc(j.source));
  const opts = STATUSES.map(s => `<option value="${s.id}"${s.id === j.status ? ' selected' : ''}>${s.label}</option>`).join('');
  return `<li class="card" data-id="${j.id}">
    <div>
      <h3><button type="button" data-act="edit" data-id="${j.id}">${esc(j.title || 'Untitled role')}</button></h3>
      <div class="sub">${esc([j.company, j.location].filter(Boolean).join(' · ') || 'No company added')}</div>
    </div>
    <div class="side" data-s="${j.status}">
      <label class="sr" for="qs-${j.id}">Status of ${esc(j.title || 'this job')}</label>
      <select class="quick" id="qs-${j.id}" data-quick="${j.id}">${opts}</select>
    </div>
    <div class="meta">${meta.map(m => `<span>${m}</span>`).join('')}</div>
    ${j.notes ? `<p class="notes">${esc(j.notes)}</p>` : ''}
    <div class="acts">
      <button type="button" class="btn small" data-act="edit" data-id="${j.id}">Edit</button>
      ${j.url ? `<a class="btn small ghost" href="${esc(safeUrl(j.url))}" target="_blank" rel="noopener">Open posting ↗</a>` : ''}
      ${['applied', 'interview'].includes(j.status) ? `<button type="button" class="btn small ghost" data-act="note" data-id="${j.id}">Follow-up message</button>` : ''}
      ${j.interviewAt && !CLOSED.has(j.status) ? `<button type="button" class="btn small ghost" data-act="ics" data-id="${j.id}">Add interview to calendar</button>` : ''}
    </div>
  </li>`;
}
const safeUrl = u => (/^https?:\/\//i.test(u) ? u : '#');

// ---------- list interactions ----------
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const j = jobs.find(x => x.id === b.dataset.id);
  if (!j) return;
  const act = b.dataset.act;
  if (act === 'edit') openEditor(j);
  else if (act === 'note') openNote(j);
  else if (act === 'snooze') commit(jobs.map(x => x.id === j.id ? updateJob(x, { followUp: addDays(today(), 3) }) : x), `OK, reminder moved to ${niceDay(addDays(today(), 3))}.`);
  else if (act === 'ghost') commit(jobs.map(x => x.id === j.id ? updateJob(x, { status: 'ghosted' }) : x), 'Marked as no reply. It’s under All if they write back.');
  else if (act === 'applied') commit(jobs.map(x => x.id === j.id ? updateJob(x, { status: 'applied' }) : x), `Marked applied. Follow up ${niceDay(addDays(today(), FOLLOW_UP_DAYS))}.`);
  else if (act === 'ics') downloadIcs(j);
});
$('tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { filter = b.dataset.tab; render(); $('tabs').querySelector(`[data-tab="${filter}"]`)?.focus(); } });
$('list').addEventListener('change', e => {
  const sel = e.target.closest('[data-quick]');
  if (!sel) return;
  const id = sel.dataset.quick, s = sel.value;
  const j = jobs.find(x => x.id === id);
  const next = updateJob(j, { status: s });
  let msg = `Moved to ${statusLabel(s)}.`;
  if (s === 'applied' && next.followUp) msg += ` Follow up ${niceDay(next.followUp)}.`;
  if (s === 'interview') msg += ' Add the interview date with Edit.';
  commit(jobs.map(x => x.id === id ? next : x), msg).then(() => document.getElementById('qs-' + id)?.focus());
});
let qt;
$('q').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => { query = e.target.value.trim(); if (query && filter === 'active') filter = 'all'; render(); }, 120); });

// ---------- editor ----------
$('fStatus').insertAdjacentHTML('beforeend', STATUSES.map(s => `<label data-s="${s.id}" title="${s.hint}"><input type="radio" name="fstatus" value="${s.id}"><span>${s.label}</span></label>`).join(''));
$('fUnit').innerHTML = SALARY_UNITS.map(u => `<option value="${u.id}">${u.label}</option>`).join('');
const fStatus = () => ($('jobForm').querySelector('input[name=fstatus]:checked') || {}).value || 'saved';
let autoFollow = false;

function openEditor(j) {
  editing = j ? j.id : null;
  const v = j || blankJob();
  $('dlgTitle').textContent = j ? 'Edit job' : 'Add a job';
  $('fSave').textContent = j ? 'Save changes' : 'Save job';
  $('fDelete').hidden = !j;
  $('fTitle').value = v.title; $('fCompany').value = v.company; $('fLocation').value = v.location;
  $('jobForm').querySelector(`input[name=fstatus][value="${v.status}"]`).checked = true;
  $('fSalary').value = v.salaryAmount; $('fUnit').value = v.salaryUnit || 'lpa';
  $('fFollow').value = v.followUp; $('fInterview').value = v.interviewAt; $('fApplyBy').value = v.applyBy;
  $('fUrl').value = v.url; $('fContact').value = v.contact; $('fNotes').value = v.notes;
  $('fErr').hidden = true;
  autoFollow = false;
  checkSal(); checkUrl();
  const h = (j && j.history) || [];
  $('fHistory').hidden = h.length < 2;
  $('fHistory').innerHTML = h.length < 2 ? '' : 'History: ' + h.map(e => `<span data-s="${e.status}" class="pill">${esc(statusLabel(e.status))} ${esc(niceDay(isoDay(new Date(e.at))))}</span>`).join('<span class="arrow">→</span>');
  $('dlg').showModal();
  $('fTitle').focus();
}
function checkSal() {
  const r = salaryCheck($('fSalary').value.trim(), $('fUnit').value);
  $('fSalHint').textContent = r.text; $('fSalHint').className = 'hint' + (r.ok ? '' : ' bad');
  $('fSalary').setAttribute('aria-invalid', String(!r.ok));
  return r.ok;
}
function checkUrl() {
  const u = $('fUrl').value.trim();
  const ok = !u || /^https?:\/\/\S+\.\S+/i.test(u) || /^[\w-]+(\.[\w-]+)+\S*$/.test(u);
  $('fUrlHint').textContent = ok ? '' : 'Paste the full link, starting with https://';
  $('fUrlHint').className = 'hint' + (ok ? '' : ' bad');
  $('fUrl').setAttribute('aria-invalid', String(!ok));
  return ok;
}
$('fSalary').addEventListener('input', checkSal);
$('fUnit').addEventListener('change', checkSal);
$('fUrl').addEventListener('input', checkUrl);
$('fFollow').addEventListener('input', () => { autoFollow = false; });
$('fStatus').addEventListener('change', () => {
  const s = fStatus();
  if (s === 'applied' && !$('fFollow').value) { $('fFollow').value = addDays(today(), FOLLOW_UP_DAYS); autoFollow = true; }
  else if (s !== 'applied' && autoFollow) { $('fFollow').value = ''; autoFollow = false; }
  if (CLOSED.has(s)) $('fFollow').value = '';
});
const closeDlg = () => $('dlg').close();
$('dlgClose').addEventListener('click', closeDlg);
$('fCancel').addEventListener('click', closeDlg);
$('jobForm').addEventListener('submit', e => {
  e.preventDefault();
  const title = $('fTitle').value.trim(), company = $('fCompany').value.trim();
  const err = msg => { $('fErr').textContent = msg; $('fErr').hidden = false; };
  if (!title && !company) { err('Add at least a job title or a company name.'); $('fTitle').focus(); return; }
  if (!checkSal()) { err('The salary looks off. Check the number and the unit, or clear it.'); $('fSalary').focus(); return; }
  if (!checkUrl()) { err('The job link doesn’t look like a web address.'); $('fUrl').focus(); return; }
  let url = $('fUrl').value.trim();
  if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
  const fields = {
    title, company, location: $('fLocation').value.trim(), status: fStatus(),
    salaryAmount: $('fSalary').value.trim().replace(/,/g, ''), salaryUnit: $('fUnit').value,
    followUp: $('fFollow').value, interviewAt: $('fInterview').value, applyBy: $('fApplyBy').value,
    url, contact: $('fContact').value.trim(), notes: $('fNotes').value.trim(),
  };
  if (editing) {
    const old = jobs.find(j => j.id === editing);
    if (url && !old.source) fields.source = sourceFromHost(hostOf(url));
    commit(jobs.map(j => j.id === editing ? updateJob(j, fields) : j), 'Saved.');
  } else {
    const nj = blankJob({ ...fields, source: url ? sourceFromHost(hostOf(url)) : '' });
    if (fields.status !== 'saved') nj.history = [{ status: 'saved', at: nj.createdAt }, { status: fields.status, at: nj.createdAt }];
    if (!isActive(nj) || filter !== 'active') filter = 'all';
    commit([nj, ...jobs], 'Added to your tracker.');
  }
  closeDlg();
});
const hostOf = u => { try { return new URL(u).hostname; } catch { return ''; } };
$('fDelete').addEventListener('click', () => {
  const j = jobs.find(x => x.id === editing);
  if (!j || !confirm(`Delete “${j.title || j.company}”? This can’t be undone (unless you have a backup).`)) return;
  closeDlg();
  commit(jobs.filter(x => x.id !== editing), 'Deleted.');
});
$('addBtn').addEventListener('click', () => openEditor(null));
$('emptyAdd').addEventListener('click', () => openEditor(null));

// ---------- follow-up note ----------
let noteFor = null;
function openNote(j) {
  noteFor = j.id;
  $('noteText').value = followUpNote(j, today());
  $('noteDlg').showModal();
  $('noteText').focus();
}
$('noteClose').addEventListener('click', () => $('noteDlg').close());
$('noteCopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('noteText').value); toast('Copied. Paste it into your email or LinkedIn message.'); }
  catch { $('noteText').select(); toast('Press Ctrl+C (or ⌘C) to copy the selected text.'); }
});
$('noteSent').addEventListener('click', () => {
  const j = jobs.find(x => x.id === noteFor);
  $('noteDlg').close();
  if (!j) return;
  const next = updateJob(j, { followUp: addDays(today(), FOLLOW_UP_DAYS), notes: [j.notes, `Followed up ${niceDay(today())} (${today()}).`].filter(Boolean).join('\n') });
  // A follow-up restarts the "no reply" clock.
  commit(jobs.map(x => x.id === j.id ? next : x), `Nice. Next nudge ${niceDay(next.followUp)} if they stay quiet.`);
});

// ---------- calendar ----------
function downloadIcs(j) {
  const [d, tm] = j.interviewAt.split('T');
  const start = d.replace(/-/g, '') + 'T' + (tm || '10:00').replace(':', '') + '00';
  const endDate = new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), +(tm || '10:00').slice(0, 2) + 1, +(tm || '10:00').slice(3, 5));
  const p = n => String(n).padStart(2, '0');
  const end = `${endDate.getFullYear()}${p(endDate.getMonth() + 1)}${p(endDate.getDate())}T${p(endDate.getHours())}${p(endDate.getMinutes())}00`;
  const icsEsc = s => String(s || '').replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Applylog//EN', 'BEGIN:VEVENT', `UID:${j.id}@applylog`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART:${start}`, `DTEND:${end}`, `SUMMARY:${icsEsc(`Interview: ${j.title}${j.company ? ' at ' + j.company : ''}`)}`,
    `DESCRIPTION:${icsEsc([j.contact && 'Contact: ' + j.contact, j.url, j.notes].filter(Boolean).join('\n'))}`,
    'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:Interview in 1 hour', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  download(`interview-${slug(j.company || j.title)}.ics`, ics, 'text/calendar');
  toast('Calendar file downloaded. Open it to add the interview (1-hour reminder included).');
}
const slug = s => String(s || 'job').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'job';

// ---------- backup ----------
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const closeMenu = () => document.querySelector('.menu').removeAttribute('open');
$('exportCsv').addEventListener('click', () => { closeMenu(); if (!jobs.length) return toast('Nothing to export yet.'); download(`applylog-${today()}.csv`, '\uFEFF' + toCSV(jobs), 'text/csv'); toast(`Exported ${jobs.length} jobs as a spreadsheet.`); });
$('exportJson').addEventListener('click', () => { closeMenu(); if (!jobs.length) return toast('Nothing to export yet.'); download(`applylog-backup-${today()}.json`, JSON.stringify({ app: 'applylog', version: 1, exportedAt: new Date().toISOString(), jobs }, null, 2), 'application/json'); toast(`Backup saved: ${jobs.length} jobs.`); });
$('importBtn').addEventListener('click', () => { closeMenu(); $('importFile').click(); });
$('importFile').addEventListener('change', async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const list = importText(await f.text());
    if (!list.length) return toast('No jobs found in that file.');
    const r = mergeJobs(jobs, list);
    filter = 'all';
    commit(r.jobs, `Imported ${list.length} job${list.length === 1 ? '' : 's'}: ${r.added} new, ${r.updated} updated.`);
  } catch (err) { toast('Couldn’t read that file. ' + (err.message || '')); }
});
$('sampleBtn').addEventListener('click', () => { closeMenu(); loadSample(); });
$('emptySample').addEventListener('click', loadSample);
function loadSample() {
  if (jobs.length && !confirm('Add 7 sample jobs to your list? You can delete them afterwards.')) return;
  filter = 'active';
  commit([...sampleJobs(today()), ...jobs], 'Sample jobs added. Try changing a status or writing a follow-up.');
}
$('wipeBtn').addEventListener('click', () => {
  closeMenu();
  if (!jobs.length) return toast('There’s nothing to delete.');
  if (!confirm(`Delete all ${jobs.length} jobs? Export a backup first if you might want them back.`)) return;
  commit([], 'Everything deleted.');
});
document.addEventListener('click', e => { const m = document.querySelector('.menu'); if (m.open && !m.contains(e.target)) closeMenu(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeMenu();
  if (e.key === '/' && !e.target.closest('input,textarea,select,dialog')) { e.preventDefault(); $('q').focus(); }
  if (e.key === 'n' && !e.ctrlKey && !e.metaKey && !e.target.closest('input,textarea,select,dialog')) { e.preventDefault(); openEditor(null); }
});

let tt;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 3200); }

// Re-render after midnight / when the tab comes back, so "today" stays true.
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadJobs().then(l => { jobs = l; render(); }); });

loadJobs().then(l => { jobs = l; render(); if (new URLSearchParams(location.search).has('add')) openEditor(null); });
