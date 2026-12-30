// Applylog: shared logic (no DOM, no chrome APIs). Used by the popup, the tracker page and the background worker.

export const STATUSES = [
  { id: 'saved', label: 'Saved', hint: 'Want to apply' },
  { id: 'applied', label: 'Applied', hint: 'Waiting to hear back' },
  { id: 'interview', label: 'Interviewing', hint: 'In rounds' },
  { id: 'offer', label: 'Offer', hint: 'Got an offer' },
  { id: 'rejected', label: 'Rejected', hint: 'They said no' },
  { id: 'ghosted', label: 'No reply', hint: 'Closed, never heard back' },
  { id: 'withdrawn', label: 'Withdrawn', hint: 'You stepped back' },
];
export const STATUS_IDS = STATUSES.map(s => s.id);
export const CLOSED = new Set(['rejected', 'ghosted', 'withdrawn']);
export const statusLabel = id => (STATUSES.find(s => s.id === id) || STATUSES[0]).label;

export const SALARY_UNITS = [
  { id: 'lpa', label: '₹ lakh per year (LPA)', short: 'LPA' },
  { id: 'inr_month', label: '₹ per month', short: '/month' },
  { id: 'inr_hour', label: '₹ per hour', short: '/hr' },
  { id: 'usd_year', label: '$ per year', short: '/yr' },
  { id: 'usd_hour', label: '$ per hour', short: '/hr' },
];

export const GHOST_DAYS = 21;
export const FOLLOW_UP_DAYS = 7;

// ---------- dates (local calendar days, never UTC) ----------
const pad = n => String(n).padStart(2, '0');
export function isoDay(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function parseDay(s) {
  if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(day, n) { const d = parseDay(day) || new Date(); d.setDate(d.getDate() + n); return isoDay(d); }
export function daysBetween(a, b) { // whole days from a to b (b - a)
  const da = parseDay(a), db = parseDay(b);
  if (!da || !db) return null;
  return Math.round((db - da) / 86400000);
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function niceDay(s, today = isoDay()) {
  const d = parseDay(s);
  if (!d) return '';
  const diff = daysBetween(today, s);
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  if (diff === -1) return 'yesterday';
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === new Date().getFullYear() ? base : `${base} ${d.getFullYear()}`;
}
export function relDays(n) {
  if (n === 0) return 'today';
  if (n === 1) return '1 day';
  return `${n} days`;
}
export function niceTime(dt) { // "2026-01-05T15:30" -> "3:30 pm"
  if (!dt || dt.length < 16) return '';
  let [h, m] = dt.slice(11, 16).split(':').map(Number);
  const ap = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${h}:${pad(m)} ${ap}`;
}

// ---------- model ----------
export function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

export function normUrl(u) {
  if (!u) return '';
  try {
    const url = new URL(u);
    const keep = ['currentJobId', 'jk', 'jobId', 'job_id', 'gh_jid', 'id'];
    const params = new URLSearchParams();
    keep.forEach(k => { if (url.searchParams.has(k)) params.set(k, url.searchParams.get(k)); });
    const q = params.toString();
    return (url.host.replace(/^www\./, '') + url.pathname.replace(/\/+$/, '') + (q ? '?' + q : '')).toLowerCase();
  } catch { return String(u).trim().toLowerCase(); }
}

export function findByUrl(jobs, url) {
  const n = normUrl(url);
  return n ? jobs.find(j => normUrl(j.url) === n) : undefined;
}

export function blankJob(fields = {}) {
  const now = new Date().toISOString();
  return {
    id: uid(), title: '', company: '', location: '', url: '', source: '',
    status: 'saved', salaryAmount: '', salaryUnit: 'lpa',
    applyBy: '', followUp: '', interviewAt: '', contact: '', notes: '',
    createdAt: now, updatedAt: now, history: [{ status: fields.status || 'saved', at: now }],
    ...fields,
  };
}

// Apply edits to a job, keeping history and smart defaults. Returns a new object.
export function updateJob(job, patch, today = isoDay()) {
  const next = { ...job, ...patch, updatedAt: new Date().toISOString() };
  if (patch.status && patch.status !== job.status) {
    next.history = [...(job.history || []), { status: patch.status, at: new Date().toISOString() }];
    if (patch.status === 'applied' && !('followUp' in patch && patch.followUp) && !job.followUp) next.followUp = addDays(today, FOLLOW_UP_DAYS);
    if (CLOSED.has(patch.status) && !('followUp' in patch)) next.followUp = '';
  }
  return next;
}

// The day a job first reached a status (from history), as YYYY-MM-DD.
export function reachedOn(job, status) {
  const h = (job.history || []).find(e => e.status === status);
  return h ? isoDay(new Date(h.at)) : '';
}
export function lastChangeDay(job) {
  const h = job.history || [];
  return h.length ? isoDay(new Date(h[h.length - 1].at)) : isoDay(new Date(job.createdAt || Date.now()));
}
const everReached = (job, ids) => (job.history || []).some(e => ids.includes(e.status)) || ids.includes(job.status);

// ---------- "needs you" ----------
// Returns sorted list of {kind, job, day, label, urgent}
export function agenda(jobs, today = isoDay()) {
  const items = [];
  for (const j of jobs) {
    if (j.interviewAt && !CLOSED.has(j.status)) {
      const day = j.interviewAt.slice(0, 10);
      const d = daysBetween(today, day);
      if (d !== null && d >= 0 && d <= 14) items.push({ kind: 'interview', job: j, day, urgent: d <= 1, label: `Interview ${niceDay(day, today)}${niceTime(j.interviewAt) ? ', ' + niceTime(j.interviewAt) : ''}` });
    }
    if (j.followUp && !CLOSED.has(j.status) && j.status !== 'offer') {
      const d = daysBetween(today, j.followUp);
      if (d !== null && d <= 0) items.push({ kind: 'followup', job: j, day: j.followUp, urgent: true, label: d === 0 ? 'Follow up today' : `Follow-up overdue by ${relDays(-d)}` });
      else if (d !== null && d <= 2) items.push({ kind: 'followup', job: j, day: j.followUp, urgent: false, label: `Follow up ${niceDay(j.followUp, today)}` });
    }
    if (j.status === 'saved' && j.applyBy) {
      const d = daysBetween(today, j.applyBy);
      if (d !== null && d >= 0 && d <= 3) items.push({ kind: 'deadline', job: j, day: j.applyBy, urgent: d <= 1, label: `Apply by ${niceDay(j.applyBy, today)}` });
      else if (d !== null && d < 0 && d >= -3) items.push({ kind: 'deadline', job: j, day: j.applyBy, urgent: false, label: `Deadline passed ${niceDay(j.applyBy, today)}` });
    }
    if (j.status === 'applied') {
      const since = daysBetween(lastChangeDay(j), today);
      if (since !== null && since >= GHOST_DAYS && !(j.followUp && daysBetween(today, j.followUp) >= 0))
        items.push({ kind: 'ghost', job: j, day: today, urgent: false, label: `No reply in ${since} days` });
    }
  }
  const order = { interview: 0, followup: 1, deadline: 2, ghost: 3 };
  return items.sort((a, b) => (b.urgent - a.urgent) || (a.day < b.day ? -1 : a.day > b.day ? 1 : 0) || order[a.kind] - order[b.kind]);
}
export const badgeCount = (jobs, today = isoDay()) => new Set(agenda(jobs, today).filter(i => i.urgent).map(i => i.job.id)).size;

// ---------- stats ----------
export function stats(jobs, today = isoDay()) {
  const counts = Object.fromEntries(STATUS_IDS.map(id => [id, 0]));
  jobs.forEach(j => { counts[j.status in counts ? j.status : 'saved']++; });
  const applied = jobs.filter(j => j.status !== 'saved');
  const heard = applied.filter(j => everReached(j, ['interview', 'offer', 'rejected']));
  const interviews = jobs.filter(j => everReached(j, ['interview', 'offer']));
  const weekAgo = addDays(today, -6);
  const thisWeek = jobs.filter(j => { const d = reachedOn(j, 'applied'); return d && d >= weekAgo && d <= today; }).length;
  return {
    total: jobs.length, counts, applied: applied.length, heard: heard.length,
    heardPct: applied.length ? Math.round(heard.length / applied.length * 100) : 0,
    interviews: interviews.length, offers: counts.offer, thisWeek,
  };
}

// ---------- salary ----------
const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const usd = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
export function salaryText(amount, unit) {
  const a = Number(amount);
  if (!amount || !isFinite(a) || a <= 0) return '';
  switch (unit) {
    case 'lpa': return `₹${trim(a)} LPA`;
    case 'inr_month': return `₹${inr.format(a)}/month`;
    case 'inr_hour': return `₹${inr.format(a)}/hr`;
    case 'usd_year': return `$${usd.format(a)}/yr`;
    case 'usd_hour': return `$${trim(a)}/hr`;
    default: return String(amount);
  }
}
const trim = n => (Math.round(n * 100) / 100).toString();
// Plain-language check of what the user typed. Returns {ok, text}.
export function salaryCheck(amount, unit) {
  if (amount === '' || amount == null) return { ok: true, text: 'Optional. Pick the unit the recruiter used.' };
  const a = Number(String(amount).replace(/,/g, ''));
  if (!isFinite(a) || a <= 0) return { ok: false, text: 'Type a number only, like 12 or 12.5' };
  if (unit === 'lpa') {
    if (a >= 1000) return { ok: false, text: `${inr.format(a)} lakh a year looks too high. Did you mean ₹${inr.format(a)} per month? Change the unit.` };
    return { ok: true, text: `₹${trim(a)} lakh a year ≈ ₹${inr.format(a * 100000 / 12)} a month before tax` };
  }
  if (unit === 'inr_month') {
    if (a < 500) return { ok: false, text: `₹${a} a month looks too low. If you meant ${a} LPA, change the unit.` };
    return { ok: true, text: `₹${inr.format(a)} a month ≈ ₹${trim(a * 12 / 100000)} lakh a year` };
  }
  if (unit === 'usd_year' && a < 1000) return { ok: false, text: `$${a} a year looks too low. Did you mean $${a}k? Type ${a * 1000}.` };
  if (unit === 'usd_year') return { ok: true, text: `$${usd.format(a)} a year ≈ $${usd.format(a / 12)} a month` };
  return { ok: true, text: salaryText(a, unit) };
}

// ---------- follow-up note ----------
export function followUpNote(job, today = isoDay()) {
  const applied = reachedOn(job, 'applied');
  const when = applied ? ` on ${niceDay(applied, today)}` : '';
  const role = job.title || 'the open role';
  const at = job.company ? ` at ${job.company}` : '';
  const hi = job.contact ? `Hi ${job.contact.split(/[\s(<,]/)[0]},` : 'Hello,';
  if (job.status === 'interview') {
    return `${hi}\n\nThank you again for speaking with me about the ${role} role${at}. I enjoyed the conversation and I'm keen to hear about next steps. Please let me know if you need anything else from me.\n\nBest regards,`;
  }
  return `${hi}\n\nI applied for the ${role} role${at}${when} and wanted to follow up. I'm still very interested and would be glad to share anything else that helps, such as work samples or references.\n\nThank you for your time.\n\nBest regards,`;
}

// ---------- import / export ----------
export const CSV_COLS = ['title', 'company', 'location', 'status', 'salaryAmount', 'salaryUnit', 'url', 'source', 'appliedOn', 'applyBy', 'followUp', 'interviewAt', 'contact', 'notes', 'createdAt', 'id'];
const esc = v => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function toCSV(jobs) {
  const rows = jobs.map(j => CSV_COLS.map(c => esc(c === 'appliedOn' ? reachedOn(j, 'applied') : j[c])).join(','));
  return [CSV_COLS.join(','), ...rows].join('\r\n');
}
export function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
// Accepts our JSON backup, a JSON array, or a CSV (ours or a simple spreadsheet with title/company/status columns).
export function importText(text) {
  const t = text.trim();
  let list;
  if (t.startsWith('{') || t.startsWith('[')) {
    const data = JSON.parse(t);
    list = Array.isArray(data) ? data : data.jobs;
    if (!Array.isArray(list)) throw new Error('This JSON file has no jobs list.');
  } else {
    const rows = parseCSV(t);
    if (rows.length < 2) throw new Error('The CSV file has no rows under the header.');
    const head = rows[0].map(h => h.trim().toLowerCase().replace(/[^a-z]/g, ''));
    const alias = { role: 'title', position: 'title', jobtitle: 'title', job: 'title', employer: 'company', organisation: 'company', organization: 'company', link: 'url', joburl: 'url', city: 'location', stage: 'status', salary: 'salaryAmount', ctc: 'salaryAmount', note: 'notes' };
    const colKey = h => { const c = CSV_COLS.find(k => k.toLowerCase() === h); return c || alias[h] || null; };
    const keys = head.map(colKey);
    if (!keys.includes('title') && !keys.includes('company')) throw new Error('Could not find a "title" or "company" column in the CSV header.');
    list = rows.slice(1).map(r => Object.fromEntries(keys.map((k, i) => [k, (r[i] || '').trim()]).filter(([k]) => k)));
  }
  return list.map(cleanImported).filter(j => j.title || j.company);
}
function cleanImported(o) {
  const st = String(o.status || '').toLowerCase().trim();
  const map = { wishlist: 'saved', interested: 'saved', interviewing: 'interview', interviews: 'interview', 'no reply': 'ghosted', 'no response': 'ghosted', ghost: 'ghosted', declined: 'withdrawn' };
  const status = STATUS_IDS.includes(st) ? st : (map[st] || (st ? 'applied' : 'saved'));
  const j = blankJob({
    id: o.id ? String(o.id) : uid(),
    title: str(o.title), company: str(o.company), location: str(o.location), url: str(o.url), source: str(o.source),
    status, salaryAmount: str(o.salaryAmount).replace(/[^\d.]/g, ''), salaryUnit: SALARY_UNITS.some(u => u.id === o.salaryUnit) ? o.salaryUnit : 'lpa',
    applyBy: day(o.applyBy), followUp: day(o.followUp), interviewAt: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(o.interviewAt || '') ? o.interviewAt.slice(0, 16) : '',
    contact: str(o.contact), notes: str(o.notes),
    createdAt: o.createdAt && !isNaN(Date.parse(o.createdAt)) ? o.createdAt : new Date().toISOString(),
  });
  if (Array.isArray(o.history) && o.history.length) j.history = o.history.filter(h => h && STATUS_IDS.includes(h.status) && !isNaN(Date.parse(h.at)));
  else {
    const ap = day(o.appliedOn);
    j.history = [{ status: 'saved', at: j.createdAt }];
    if (status !== 'saved') j.history.push({ status: status === 'applied' || !ap ? status : 'applied', at: ap ? parseDay(ap).toISOString() : j.createdAt });
    if (ap && status !== 'applied' && status !== 'saved') j.history.push({ status, at: j.createdAt > parseDay(ap).toISOString() ? j.createdAt : parseDay(ap).toISOString() });
  }
  if (!j.history.length) j.history = [{ status, at: j.createdAt }];
  return j;
}
const str = v => (v == null ? '' : String(v)).trim().slice(0, 4000);
const day = v => (/^\d{4}-\d{2}-\d{2}/.test(v || '') ? String(v).slice(0, 10) : '');

export function mergeJobs(current, incoming) {
  const byId = new Map(current.map(j => [j.id, j]));
  let added = 0, updated = 0;
  for (const j of incoming) {
    if (byId.has(j.id)) updated++; else added++;
    byId.set(j.id, j);
  }
  return { jobs: [...byId.values()], added, updated };
}

// ---------- reading a page title when a site has no structured job data ----------
export function guessFromTitle(raw, host = '') {
  let t = String(raw || '').replace(/\s+/g, ' ').trim();
  const out = { title: '', company: '', location: '' };
  if (!t) return out;
  t = t.replace(/^\(\d+\)\s*/, ''); // "(3) " notification counts
  t = t.replace(/\s*[|–—-]\s*(LinkedIn|Indeed(\.com)?|Naukri(\.com)?|Glassdoor|Instahire|Wellfound|AngelList|Internshala|foundit|Monster(\.com)?|Cutshort|Hirist|iimjobs|Workday|Greenhouse|Lever|Careers?|Jobs?)\s*$/i, '');
  let m;
  if ((m = t.match(/^Job Application for (.+?) at (.+)$/i))) return { ...out, title: m[1], company: m[2] };
  if ((m = t.match(/^(.+?) hiring (.+?) in (.+)$/i))) return { title: m[2], company: m[1], location: m[3] };
  if ((m = t.match(/^(.+?) hiring (.+)$/i))) return { ...out, title: m[2], company: m[1] };
  if ((m = t.match(/^(.+?) (?:job|jobs|role)? ?at (.+?)(?: in (.+))?$/i))) return { title: m[1].replace(/\s+jobs?$/i, ''), company: m[2], location: m[3] || '' };
  const parts = t.split(/\s+[|–—]\s+|\s+-\s+/).map(s => s.trim()).filter(Boolean);
  if (parts.length >= 3) return { title: parts[0], company: parts[1], location: parts[2].replace(/^jobs? in /i, '') };
  if (parts.length === 2) {
    // Lever style is "Company - Role"; most others are "Role - Company".
    if (/lever\.co$/.test(host)) return { ...out, title: parts[1], company: parts[0] };
    return { ...out, title: parts[0], company: parts[1] };
  }
  return { ...out, title: t };
}

export function sourceFromHost(host) {
  const h = String(host || '').replace(/^www\./, '').toLowerCase();
  const known = { 'linkedin.com': 'LinkedIn', 'naukri.com': 'Naukri', 'indeed.com': 'Indeed', 'in.indeed.com': 'Indeed', 'glassdoor.co.in': 'Glassdoor', 'glassdoor.com': 'Glassdoor', 'wellfound.com': 'Wellfound', 'internshala.com': 'Internshala', 'foundit.in': 'foundit', 'instahyre.com': 'Instahyre', 'cutshort.io': 'Cutshort', 'hirist.tech': 'Hirist', 'iimjobs.com': 'iimjobs', 'boards.greenhouse.io': 'Greenhouse', 'job-boards.greenhouse.io': 'Greenhouse', 'jobs.lever.co': 'Lever', 'jobs.ashbyhq.com': 'Ashby' };
  if (known[h]) return known[h];
  if (h.endsWith('myworkdayjobs.com')) return 'Workday';
  const base = h.split('.').slice(-2, -1)[0] || h;
  return base ? base[0].toUpperCase() + base.slice(1) : '';
}

export function sampleJobs(today = isoDay()) {
  const ago = n => new Date(parseDay(addDays(today, -n)).getTime() + 10 * 3600e3).toISOString();
  const mk = (f, hist) => blankJob({ ...f, createdAt: ago(hist[0][1]), updatedAt: ago(hist[hist.length - 1][1]), history: hist.map(([status, n]) => ({ status, at: ago(n) })), status: hist[hist.length - 1][0] });
  return [
    mk({ title: 'Product Designer', company: 'Kitebox Labs', location: 'Bengaluru (Hybrid)', source: 'LinkedIn', url: 'https://example.com/jobs/product-designer', salaryAmount: '18', salaryUnit: 'lpa', interviewAt: addDays(today, 1) + 'T15:30', contact: 'Ananya (Talent team)', notes: 'Round 2: portfolio walkthrough. Prepare the checkout case study.' }, [['saved', 16], ['applied', 15], ['interview', 4]]),
    mk({ title: 'Frontend Engineer', company: 'Paywise', location: 'Remote, India', source: 'Wellfound', url: 'https://example.com/jobs/frontend-engineer', salaryAmount: '24', salaryUnit: 'lpa', followUp: today, notes: 'Referred by Rohit. Stack: React, TypeScript.' }, [['saved', 9], ['applied', 8]]),
    mk({ title: 'UX Researcher', company: 'Greenleaf Health', location: 'Pune', source: 'Naukri', url: 'https://example.com/jobs/ux-researcher', salaryAmount: '95000', salaryUnit: 'inr_month' }, [['saved', 27], ['applied', 26]]),
    mk({ title: 'Design Lead', company: 'Northstar Logistics', location: 'Gurugram', source: 'Company site', url: 'https://example.com/careers/design-lead', applyBy: addDays(today, 2), notes: 'Needs a cover letter.' }, [['saved', 2]]),
    mk({ title: 'Senior UI Designer', company: 'Brightpath Edtech', location: 'Mumbai', source: 'LinkedIn', url: 'https://example.com/jobs/senior-ui', salaryAmount: '16', salaryUnit: 'lpa', notes: 'Offer letter received. Joining date negotiable. Reply by Friday.' }, [['saved', 34], ['applied', 33], ['interview', 20], ['offer', 3]]),
    mk({ title: 'Interaction Designer', company: 'Orbit Fintech', location: 'Hyderabad', source: 'Indeed', url: 'https://example.com/jobs/interaction', notes: 'Rejected after the design task. Feedback: show more motion work.' }, [['saved', 30], ['applied', 29], ['interview', 18], ['rejected', 11]]),
    mk({ title: 'Visual Designer', company: 'Cinnamon Studio', location: 'Remote', source: 'Instahyre', url: 'https://example.com/jobs/visual-designer', salaryAmount: '45', salaryUnit: 'usd_hour' }, [['saved', 6], ['applied', 5]]),
  ];
}
