import { STATUSES, SALARY_UNITS, CLOSED, FOLLOW_UP_DAYS, isoDay, addDays, niceDay, daysBetween, blankJob, updateJob, findByUrl,
  guessFromTitle, sourceFromHost, salaryCheck, statusLabel, badgeCount, reachedOn } from './logic.js';
import { loadJobs, saveJobs, inExtension } from './store.js';

const $ = id => document.getElementById(id);
const form = $('form');
const today = isoDay();
let jobs = [];
let current = null;   // the saved job being edited, if this page is already saved
let page = { url: '', source: '' };

// Build the status chips and salary units.
$('statusChips').insertAdjacentHTML('beforeend', STATUSES.map(s =>
  `<label data-s="${s.id}" title="${s.hint}"><input type="radio" name="status" value="${s.id}"><span>${s.label}</span></label>`).join(''));
$('salaryUnit').innerHTML = SALARY_UNITS.map(u => `<option value="${u.id}">${u.label}</option>`).join('');

function setStatus(id) { form.querySelector(`input[name=status][value="${id}"]`).checked = true; }
const getStatus = () => (form.querySelector('input[name=status]:checked') || {}).value || 'saved';

function fill(j) {
  ['title', 'company', 'location', 'salaryAmount', 'followUp', 'applyBy', 'notes'].forEach(k => { $(k).value = j[k] || ''; });
  $('salaryUnit').value = j.salaryUnit || 'lpa';
  setStatus(j.status || 'saved');
  checkSalary();
}

function checkSalary() {
  const r = salaryCheck($('salaryAmount').value.trim(), $('salaryUnit').value);
  $('salHint').textContent = r.text;
  $('salHint').className = 'hint' + (r.ok ? '' : ' bad');
  $('salaryAmount').setAttribute('aria-invalid', String(!r.ok));
  return r.ok;
}
$('salaryAmount').addEventListener('input', checkSalary);
$('salaryUnit').addEventListener('change', checkSalary);

// Applying sets a reminder to follow up in a week, unless you already chose a date.
let autoFollow = false;
$('statusChips').addEventListener('change', () => {
  const s = getStatus();
  if (s === 'applied' && !$('followUp').value) { $('followUp').value = addDays(today, FOLLOW_UP_DAYS); autoFollow = true; toast(`Follow-up reminder set for ${niceDay($('followUp').value)}. Change it if you like.`); }
  else if (s !== 'applied' && autoFollow) { $('followUp').value = ''; autoFollow = false; }
  if (CLOSED.has(s)) $('followUp').value = '';
});
$('followUp').addEventListener('input', () => { autoFollow = false; });

function salaryFromPosting(sal) {
  if (!sal || !sal.amount) return null;
  const r = salaryFromPostingOne(sal);
  if (sal.max && sal.max !== sal.amount && r.salaryAmount) r.note = `Salary range on the posting: ${[sal.currency, sal.amount.toLocaleString('en-IN') + '–' + sal.max.toLocaleString('en-IN')].filter(Boolean).join(' ')}`;
  return r;
}
function salaryFromPostingOne(sal) {
  const per = /HOUR/.test(sal.unit) ? 'hour' : /MONTH/.test(sal.unit) ? 'month' : /YEAR|ANNUAL/.test(sal.unit) ? 'year' : '';
  if ((sal.currency === 'INR' || !sal.currency) && per === 'year') return { salaryAmount: String(Math.round(sal.amount / 1000) / 100), salaryUnit: 'lpa' };
  if (sal.currency === 'INR' && per === 'month') return { salaryAmount: String(sal.amount), salaryUnit: 'inr_month' };
  if (sal.currency === 'INR' && per === 'hour') return { salaryAmount: String(sal.amount), salaryUnit: 'inr_hour' };
  if (sal.currency === 'USD' && per === 'year') return { salaryAmount: String(sal.amount), salaryUnit: 'usd_year' };
  if (sal.currency === 'USD' && per === 'hour') return { salaryAmount: String(sal.amount), salaryUnit: 'usd_hour' };
  return { note: `Salary listed: ${sal.currency} ${sal.amount}${sal.max ? '–' + sal.max : ''} ${sal.unit ? 'per ' + sal.unit.toLowerCase() : ''}`.trim() };
}

function fromPage(r) {
  const j = r.job || {};
  const guess = guessFromTitle(r.ogTitle || r.docTitle, r.host);
  const sal = salaryFromPosting(j.salary) || {};
  const notes = [r.selection, sal.note].filter(Boolean).join('\n\n');
  return {
    title: j.title || guess.title || r.h1 || '',
    company: j.company || guess.company || '',
    location: j.location || guess.location || '',
    applyBy: /^\d{4}-\d{2}-\d{2}$/.test(j.validThrough || '') && j.validThrough >= today ? j.validThrough : '',
    salaryAmount: sal.salaryAmount || '', salaryUnit: sal.salaryUnit || 'lpa',
    notes, status: 'saved',
  };
}

function showState(html, cls = '') { $('state').innerHTML = html; $('state').className = 'state ' + cls; }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function showKnown(j) {
  current = j;
  fill(j);
  const since = daysBetween(isoDay(new Date(j.createdAt)), today);
  const ap = reachedOn(j, 'applied');
  const bit = ap ? `applied ${niceDay(ap)}` : `saved ${since === 0 ? 'today' : niceDay(isoDay(new Date(j.createdAt)))}`;
  showState(`<b>Already in your tracker</b>: ${esc(statusLabel(j.status))}, ${bit}. Change anything and press Update.`, 'known');
  $('saveBtn').textContent = 'Update';
  $('removeBtn').hidden = false;
}
function showNew(prefill, msg, cls) {
  current = null;
  fill(blankJob(prefill));
  showState(msg, cls);
  $('saveBtn').textContent = 'Save job';
  $('removeBtn').hidden = true;
}

async function readTab() {
  if (!inExtension || !chrome.tabs) {
    // Web preview of the popup (used on the landing page): a sample job page.
    page = { url: 'https://example.com/jobs/frontend-engineer', source: 'LinkedIn' };
    return { url: page.url, host: 'linkedin.com', docTitle: 'Paywise hiring Frontend Engineer in Bengaluru | LinkedIn',
      job: { title: 'Frontend Engineer', company: 'Paywise', location: 'Bengaluru, Karnataka', salary: { amount: 2400000, unit: 'YEAR', currency: 'INR' } }, selection: '' };
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  page = { url: tab && /^https?:/.test(tab.url || '') ? tab.url : '', source: '' };
  if (!page.url) return null;
  page.source = sourceFromHost(new URL(page.url).hostname);
  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['extract.js'] });
    return res && res.result ? res.result : { url: page.url, host: new URL(page.url).hostname, docTitle: tab.title || '' };
  } catch {
    return { url: page.url, host: new URL(page.url).hostname, docTitle: tab.title || '' };
  }
}

async function init() {
  jobs = await loadJobs();
  updateDue();
  let r = null;
  try { r = await readTab(); } catch (e) { console.warn(e); }
  const known = page.url && findByUrl(jobs, page.url);
  if (known) return showKnown(known);
  if (!r) return showNew({}, 'This is a browser page, not a job posting. You can still add a job by hand.', '');
  const pre = fromPage(r);
  if (r.job) showNew(pre, `<b>Job details found</b> on this page. Check them and press Save.`, 'found');
  else if (pre.title) showNew(pre, `We guessed the details from the page title. <b>Please check them</b> before saving.`, '');
  else showNew(pre, 'No job details found on this page. Type them in and press Save.', '');
  $('title').focus();
}

function updateDue() {
  const n = badgeCount(jobs, today);
  $('dueBadge').hidden = !n;
  $('dueBadge').textContent = n;
  $('dueBadge').title = `${n} job${n === 1 ? '' : 's'} need you today`;
}

form.addEventListener('submit', async e => {
  e.preventDefault();
  const title = $('title').value.trim(), company = $('company').value.trim();
  const err = $('err');
  if (!title && !company) { err.textContent = 'Add at least a job title or a company name.'; err.hidden = false; $('title').focus(); return; }
  if (!checkSalary()) { err.textContent = 'The salary looks off. Check the number and the unit, or clear it.'; err.hidden = false; $('salaryAmount').focus(); return; }
  err.hidden = true;
  const fields = {
    title, company, location: $('location').value.trim(), status: getStatus(),
    salaryAmount: $('salaryAmount').value.trim().replace(/,/g, ''), salaryUnit: $('salaryUnit').value,
    followUp: $('followUp').value, applyBy: $('applyBy').value, notes: $('notes').value.trim(),
  };
  jobs = await loadJobs();
  let saved;
  if (current && jobs.some(j => j.id === current.id)) {
    jobs = jobs.map(j => j.id === current.id ? (saved = updateJob(j, fields, today)) : j);
    toast('Updated.');
  } else {
    saved = blankJob({ ...fields, url: page.url, source: page.source });
    jobs = [saved, ...jobs];
    toast(fields.followUp ? `Saved. Follow up ${niceDay(fields.followUp)}.` : 'Saved to your tracker.');
  }
  await saveJobs(jobs);
  updateDue();
  showKnown(saved);
});

$('removeBtn').addEventListener('click', async () => {
  if (!current || !confirm(`Remove “${current.title || current.company}” from your tracker?`)) return;
  jobs = (await loadJobs()).filter(j => j.id !== current.id);
  await saveJobs(jobs);
  updateDue();
  showNew(fromPage({}), 'Removed. You can save it again if you change your mind.', '');
});

$('openBoard').addEventListener('click', () => {
  if (inExtension && chrome.tabs) { chrome.tabs.create({ url: chrome.runtime.getURL('board.html') }); window.close(); }
  else location.href = 'board.html';
});

let tt;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 2600); }

init();
