import { analyze } from './analyzer.js';
import { SAMPLE_JD, SAMPLE_CV } from './sample.js';

const $ = s => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : document.createTextNode(k));
  return n;
};
const store = {
  get(k, d) { try { const v = localStorage.getItem('shortlist.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('shortlist.' + k, JSON.stringify(v)); return true; } catch { toast('Could not save — browser storage is full or blocked.'); return false; } },
  del(k) { try { localStorage.removeItem('shortlist.' + k); } catch {} },
};
const STATUSES = ['Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn'];
const words = s => (String(s).trim().match(/\S+/g) || []).length;
const pct = n => Math.max(0, Math.min(100, n));
let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2600); }
function showStatus(node, msg, kind = '') { node.textContent = msg; node.className = 'status ' + kind; node.hidden = !msg; }

/* ---------- Theme ---------- */
const root = document.documentElement;
const applyTheme = t => { if (t) root.dataset.theme = t; else delete root.dataset.theme; };
applyTheme(store.get('theme', ''));
$('#themeBtn').addEventListener('click', () => {
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  const next = dark ? 'light' : 'dark'; applyTheme(next); store.set('theme', next);
  toast(next === 'dark' ? 'Dark theme' : 'Light theme');
});

/* ---------- Routing ---------- */
const VIEWS = ['check', 'saved', 'ai'];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'check';
  VIEWS.forEach(x => { $('#view-' + x).hidden = x !== v; });
  document.querySelectorAll('.tabs a').forEach(a => { if (a.dataset.tab === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (v === 'saved') renderSaved();
  if (v === 'ai') loadKeyForm();
}
addEventListener('hashchange', () => { route(); $('#main').focus({ preventScroll: true }); scrollTo(0, 0); });

/* ---------- Inputs ---------- */
const jd = $('#jd'), cv = $('#cv'), remember = $('#remember'), company = $('#company'), role = $('#role');
remember.checked = store.get('remember', true);
cv.value = remember.checked ? store.get('resume', '') : '';
jd.value = store.get('draftJd', '');
company.value = store.get('draftCompany', '');
role.value = store.get('draftRole', '');
let roleTouched = !!role.value;

function meta(node, text, min, label) {
  const n = words(text);
  node.textContent = n === 0 ? '0 words' : n < min ? `${n} words — ${label}` : `${n} words`;
  node.classList.toggle('warn', n > 0 && n < min);
}
function updateMeta() {
  meta($('#jdMeta'), jd.value, 60, 'looks short, paste the whole post');
  meta($('#cvMeta'), cv.value, 120, 'looks short for a resume');
}
jd.addEventListener('input', () => {
  updateMeta(); store.set('draftJd', jd.value);
  if (!roleTouched) { role.value = analyzeRole(jd.value); store.set('draftRole', role.value); }
});
cv.addEventListener('input', () => { updateMeta(); if (remember.checked) store.set('resume', cv.value); });
company.addEventListener('input', () => store.set('draftCompany', company.value));
role.addEventListener('input', () => { roleTouched = !!role.value; store.set('draftRole', role.value); });
remember.addEventListener('change', () => {
  store.set('remember', remember.checked);
  if (remember.checked) { store.set('resume', cv.value); toast('Resume will be remembered on this device'); }
  else { store.del('resume'); toast('Resume removed from this device'); }
});
function analyzeRole(text) { return text.trim() ? analyze('', text).role : ''; }
updateMeta();

$('#sampleBtn').addEventListener('click', () => {
  if ((jd.value.trim() || cv.value.trim()) && !confirm('Replace the text in both boxes with an example job post and resume?')) return;
  jd.value = SAMPLE_JD; cv.value = SAMPLE_CV; company.value = 'Paydesk (example)'; role.value = 'Data Analyst'; roleTouched = true;
  updateMeta(); store.set('draftJd', jd.value); store.set('draftCompany', company.value); store.set('draftRole', role.value);
  if (remember.checked) store.set('resume', cv.value);
  runCheck();
});
$('#clearJdBtn').addEventListener('click', () => {
  if (jd.value.trim() && !confirm('Clear the job post, company and role? Your resume stays.')) return;
  jd.value = company.value = role.value = ''; roleTouched = false;
  ['draftJd', 'draftCompany', 'draftRole'].forEach(store.del); updateMeta(); $('#results').hidden = true; current = null; jd.focus();
});

/* ---------- File upload (PDF via bundled pdf.js, or plain text) ---------- */
$('#cvFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const st = $('#fileStatus');
  if (f.size > 15 * 1024 * 1024) return showStatus(st, 'That file is over 15 MB. Please use a smaller PDF or paste the text.', 'error');
  try {
    let text = '';
    if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
      showStatus(st, 'Reading PDF on your device…');
      const pdfjs = await import('./vendor/pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;
      const doc = await pdfjs.getDocument({ data: await f.arrayBuffer() }).promise;
      for (let p = 1; p <= Math.min(doc.numPages, 8); p++) {
        const c = await (await doc.getPage(p)).getTextContent();
        let line = '', lastY = null;
        for (const it of c.items) {
          const y = it.transform ? Math.round(it.transform[5]) : lastY;
          if (lastY !== null && Math.abs(y - lastY) > 2) { text += line.trimEnd() + '\n'; line = ''; }
          line += it.str + (it.hasEOL ? '\n' : ''); lastY = y;
        }
        text += line.trimEnd() + '\n\n';
      }
      text = text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      if (words(text) < 30) return showStatus(st, 'This PDF has almost no selectable text (it may be a scanned image). Copy-paste your resume text instead.', 'error');
    } else if (/\.docx?$/i.test(f.name)) {
      return showStatus(st, 'Word files aren\'t supported yet. In Word, use File → Save As → PDF, or copy-paste the text here.', 'error');
    } else {
      text = await f.text();
    }
    cv.value = text; updateMeta(); if (remember.checked) store.set('resume', cv.value);
    showStatus(st, `Loaded "${f.name}" — ${words(text)} words. Check the text looks right, then press Check my match.`, 'ok');
  } catch (err) {
    console.warn(err);
    showStatus(st, 'Couldn\'t read that file. If it\'s a PDF, open it, select all text, copy and paste it here.', 'error');
  }
});

/* ---------- Check ---------- */
let current = null; // { result, ignored:Set, jd, cv }
$('#checkForm').addEventListener('submit', e => { e.preventDefault(); runCheck(); });

function runCheck() {
  const err = $('#formError');
  const j = jd.value.trim(), c = cv.value.trim();
  if (!j && !c) return showStatus(err, 'Paste a job description and your resume to check the match.', 'error'), jd.focus();
  if (!j) return showStatus(err, 'Paste the job description in box 1 first.', 'error'), jd.focus();
  if (!c) return showStatus(err, 'Paste your resume in box 2 (or upload a PDF).', 'error'), cv.focus();
  if (words(j) < 25) return showStatus(err, `The job description is only ${words(j)} words — paste the full post (responsibilities and requirements) so there are skills to compare.`, 'error'), jd.focus();
  showStatus(err, '');
  const result = analyze(c, j);
  if (!result.total) return showStatus(err, 'Couldn\'t find specific skills or tools in this job post. Make sure you pasted the requirements section, not just the company intro.', 'error');
  current = { result, ignored: new Set(), jd: j, cv: c, ai: {} };
  if (!role.value.trim() && result.role) role.value = result.role;
  renderResults(true);
}

function stats() {
  const { result, ignored } = current;
  const terms = result.terms.filter(t => !ignored.has(t.term));
  const matched = result.matched.filter(t => !ignored.has(t.term));
  const missing = result.missing.filter(t => !ignored.has(t.term));
  const total = terms.length, score = total ? Math.round(matched.length / total * 100) : 0;
  const mustTotal = terms.filter(t => t.must).length, mustMatched = matched.filter(t => t.must).length;
  const verdict = !total ? 'none' : score >= 75 && mustMatched === mustTotal ? 'strong' : score >= 55 ? 'good' : score >= 35 ? 'fair' : 'low';
  return { terms, matched, missing, total, score, mustTotal, mustMatched, verdict };
}
const VERDICT = {
  strong: ['Strong match', 'Your resume already speaks this job\'s language. Polish the checks below and apply.'],
  good: ['Good match', 'Close. Add the missing must-haves you genuinely have, then apply.'],
  fair: ['Partial match', 'Several key skills are missing from your resume. Tailor it before applying — or check this role really fits.'],
  low: ['Weak match', 'Most of the job\'s key skills aren\'t on your resume. Recruiters and screening software will likely pass.'],
  none: ['No keywords', 'Every term is hidden — restore some to see a score.'],
};
const COLORS = { strong: 'var(--ok)', good: 'var(--brand)', fair: 'var(--warn)', low: 'var(--miss)', none: 'var(--muted)' };

function renderResults(scroll) {
  const box = $('#results'); box.hidden = false; box.replaceChildren();
  const s = stats(), r = current.result;
  const C = 2 * Math.PI * 80;

  const ring = el('div', { class: 'ring', role: 'img', 'aria-label': `Keyword match ${s.score} percent` });
  ring.innerHTML = `<svg viewBox="0 0 190 190" aria-hidden="true"><circle class="bg" cx="95" cy="95" r="80"/><circle class="fg" cx="95" cy="95" r="80" stroke="${COLORS[s.verdict]}" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg>`;
  ring.append(el('div', { class: 'num' }, el('b', { text: s.score + '%' }), el('span', { text: 'keyword match' })));
  requestAnimationFrame(() => requestAnimationFrame(() => { ring.querySelector('.fg').style.strokeDashoffset = C * (1 - pct(s.score) / 100); }));

  const [vt, vd] = VERDICT[s.verdict];
  const ignoredCount = current.ignored.size;
  const score = el('aside', { class: 'card scorecard' },
    ring,
    el('div', { class: 'stamp v-' + s.verdict, text: vt }),
    el('p', { class: 'scoreline', text: vd }),
    el('ul', { class: 'tally' },
      el('li', {}, 'Key terms found in your resume', el('b', { text: s.matched.length })),
      el('li', {}, 'Key terms missing', el('b', { text: s.missing.length })),
      el('li', { class: 'total' }, 'Total key terms in this job', el('b', { text: s.total })),
      s.mustTotal ? el('li', {}, 'Must-haves covered', el('b', { text: `${s.mustMatched} of ${s.mustTotal}` })) : null,
      r.years ? el('li', {}, 'Experience asked', el('b', { text: `${r.years}+ yrs` })) : null),
    el('p', { class: 'explain', text: `Score = found ÷ total = ${s.matched.length} ÷ ${s.total} = ${s.score}%.` + (ignoredCount ? ` ${ignoredCount} term${ignoredCount > 1 ? 's' : ''} you marked "not relevant" ${ignoredCount > 1 ? 'are' : 'is'} left out.` : ' Wrong term? Tap × on it to leave it out.') }),
    el('div', { class: 'actions' },
      el('button', { class: 'btn primary', type: 'button', onclick: openSave }, 'Save to tracker'),
      el('button', { class: 'btn ghost', type: 'button', onclick: () => { jd.focus(); jd.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, 'Edit & re-check')));

  const chip = (t, kind) => {
    const tag = t.must ? el('span', { class: 'tag', title: 'Listed as required', text: 'must' }) : t.nice ? el('span', { class: 'tag', title: 'Listed as nice-to-have', text: 'nice' }) : null;
    const x = el('button', { type: 'button', 'aria-label': `Mark "${t.label}" as not relevant`, title: 'Not relevant — leave out of the score', onclick: () => { current.ignored.add(t.term); renderResults(); } }, '×');
    return el('li', { class: 'chip ' + kind }, t.label, tag, x);
  };
  const missingSec = el('section', { class: 'card', 'aria-labelledby': 'missH' },
    el('div', { class: 'sec-head' }, el('h2', { id: 'missH', text: `Missing from your resume (${s.missing.length})` }),
      s.missing.length ? el('button', { class: 'btn sm ghost', type: 'button', onclick: () => copy(s.missing.map(t => t.label).join(', '), 'Missing terms copied') }, 'Copy list') : null),
    s.missing.length ? el('ul', { class: 'chips' }, s.missing.map(t => chip(t, 'miss')))
      : el('p', { class: 'empty-ok', text: 'Nothing missing — every key term in this job appears in your resume.' }),
    s.missing.length ? el('p', { class: 'hint', text: 'If you genuinely have a skill, write it the way the job post does — in your Skills section and in a bullet that shows it in use. Screening software matches exact words, so "PowerBI" may not count for "Power BI". Never add skills you don\'t have.' }) : null);

  const matchedSec = el('section', { class: 'card', 'aria-labelledby': 'hitH' },
    el('h2', { id: 'hitH', text: `Already on your resume (${s.matched.length})` }),
    s.matched.length ? el('ul', { class: 'chips' }, s.matched.map(t => chip(t, 'hit'))) : el('p', { class: 'hint', text: 'None of this job\'s key terms appear yet.' }));

  const ignoredTerms = r.terms.filter(t => current.ignored.has(t.term));
  const ignoredSec = ignoredTerms.length ? el('section', { class: 'card' },
    el('div', { class: 'sec-head' }, el('h2', { text: `Left out (${ignoredTerms.length})` }),
      el('button', { class: 'btn sm ghost', type: 'button', onclick: () => { current.ignored.clear(); renderResults(); } }, 'Restore all')),
    el('ul', { class: 'chips' }, ignoredTerms.map(t => el('li', { class: 'chip off' }, t.label,
      el('button', { type: 'button', 'aria-label': `Restore "${t.label}"`, title: 'Restore', onclick: () => { current.ignored.delete(t.term); renderResults(); } }, '↺'))))) : null;

  const ICON = { ok: '✓', warn: '!', bad: '✕', tip: 'i' };
  const checksSec = el('section', { class: 'card', 'aria-labelledby': 'chkH' },
    el('h2', { id: 'chkH', text: 'Resume checks' }),
    el('ul', { class: 'checks' }, r.checks.map(c => el('li', { class: c.status },
      el('span', { class: 'ic', 'aria-label': { ok: 'Good', warn: 'Improve', bad: 'Fix', tip: 'Tip' }[c.status], text: ICON[c.status] }),
      el('div', {}, el('b', { text: c.title }), el('span', { text: c.detail }))))));

  const aiSec = renderAiSection();
  box.append(score, el('div', { class: 'stack', style: 'display:grid;gap:16px;min-width:0' }, missingSec, matchedSec, ignoredSec, checksSec, aiSec));
  if (scroll) { box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); box.focus({ preventScroll: true }); }
}

/* ---------- AI / template writer ---------- */
const TASKS = {
  summary: ['Tailored summary', '3–4 lines for the top of your resume'],
  bullets: ['Sharper bullets', 'Rewrite your lines to match this job'],
  cover: ['Cover letter', 'Short, specific, under 220 words'],
  interview: ['Interview prep', 'Likely questions + gaps they\'ll probe'],
};
function renderAiSection() {
  const hasKey = !!store.get('key', '');
  const sec = el('section', { class: 'card', 'aria-labelledby': 'aiH' },
    el('h2', { id: 'aiH', text: 'Write it for me' }),
    el('p', { class: 'ai-mode' }, hasKey
      ? `AI mode: uses your Anthropic key (${store.get('model', 'claude-haiku-5-5')}). Nothing is invented — gaps become [placeholders] for you to fill.`
      : el('span', {}, 'Template mode: instant drafts built from your match results. ', el('a', { href: '#ai' }, 'Add your own API key'), ' for fully tailored AI rewrites.')),
    el('div', { class: 'ai-grid', role: 'group', 'aria-label': 'Choose what to write' },
      Object.entries(TASKS).map(([k, [t, d]]) => el('button', { class: 'btn ghost', type: 'button', 'data-task': k, 'aria-pressed': current.aiTask === k ? 'true' : 'false', onclick: () => runTask(k) }, t, el('small', { text: d })))),
    el('div', { class: 'output', id: 'aiOut' }));
  if (current.aiTask && current.ai[current.aiTask]) queueMicrotask(() => showOutput(current.aiTask, current.ai[current.aiTask]));
  return sec;
}
function showOutput(task, text, loading) {
  const out = document.getElementById('aiOut'); if (!out) return;
  document.querySelectorAll('[data-task]').forEach(b => b.setAttribute('aria-pressed', b.dataset.task === task ? 'true' : 'false'));
  out.replaceChildren();
  if (loading) { out.append(el('p', { class: 'status' }, el('span', { class: 'spinner', 'aria-hidden': 'true' }), ' Writing your ' + TASKS[task][0].toLowerCase() + '…')); return; }
  out.append(el('pre', { tabindex: '0', 'aria-label': TASKS[task][0], text }),
    el('div', { class: 'actions' },
      el('button', { class: 'btn sm primary', type: 'button', onclick: () => copy(text, 'Copied — paste it where you need it') }, 'Copy'),
      el('button', { class: 'btn sm ghost', type: 'button', onclick: () => { delete current.ai[task]; runTask(task); } }, store.get('key', '') ? 'Write again' : 'Refresh')));
}
async function runTask(task) {
  current.aiTask = task;
  if (current.ai[task]) return showOutput(task, current.ai[task]);
  const key = store.get('key', '');
  if (!key) { current.ai[task] = templateFor(task); return showOutput(task, current.ai[task]); }
  showOutput(task, '', true);
  document.querySelectorAll('[data-task]').forEach(b => (b.disabled = true));
  try {
    current.ai[task] = await callClaude(key, promptFor(task));
    showOutput(task, current.ai[task]);
  } catch (e) {
    const out = document.getElementById('aiOut');
    out.replaceChildren(el('p', { class: 'status error', role: 'alert', text: e.message }),
      el('div', { class: 'actions' }, el('button', { class: 'btn sm ghost', type: 'button', onclick: () => { current.ai[task] = templateFor(task); showOutput(task, current.ai[task]); } }, 'Use a template instead')));
  } finally { document.querySelectorAll('[data-task]').forEach(b => (b.disabled = false)); }
}

const SYSTEM = `You are a senior recruiter and resume editor helping a job seeker tailor their application.
Rules: never invent employers, titles, dates, degrees, numbers or skills that are not in the resume. If a number or detail would help but is unknown, write a clear placeholder like [X%] or [team size].
Use the job post's exact wording for skills the candidate genuinely has. Match the resume's spelling (Indian/British/American English).
Output plain text only: no markdown headings, no bold, no tables. Simple "- " bullets are fine. Be concise and specific.`;
function promptFor(task) {
  const s = stats();
  const ctx = `JOB POST (${company.value || 'company not given'} — ${role.value || current.result.role || 'role not given'}):\n"""\n${current.jd.slice(0, 12000)}\n"""\n\nRESUME:\n"""\n${current.cv.slice(0, 12000)}\n"""\n\nKeyword check: found ${s.matched.map(t => t.label).join(', ') || 'none'}. Missing: ${s.missing.map(t => t.label + (t.must ? ' (must-have)' : '')).join(', ') || 'none'}.`;
  const ask = {
    summary: 'Write a 3–4 line professional summary for the top of this resume, tailored to this job. Lead with the most relevant strength, use the job\'s keywords the candidate truly has, end with what they\'ll bring to this role. Then give one alternative version. Label them "Option 1" and "Option 2".',
    bullets: 'Pick the 6 resume lines most relevant to this job and rewrite each to fit it: start with a strong action verb, show the result (use [placeholders] for unknown numbers), and use the job\'s wording where truthful. Format each as:\nBefore: ...\nAfter: ...\n\nThen list up to 3 missing must-have skills and, for each, one sentence on how the candidate could honestly address it (a project, course or adjacent experience) — or say it\'s a real gap.',
    cover: 'Write a cover letter under 220 words for this job. Structure: a specific opening (why this company/role), two short paragraphs connecting 2–3 concrete resume achievements to the job\'s top requirements, a confident close. No clichés like "I am writing to apply" or "team player". Use [Hiring Manager] if no name. Sign off with the candidate\'s name from the resume.',
    interview: 'List the 8 interview questions this candidate is most likely to get for this job. After each, give a one-line tip pointing to a specific story or result from their resume to use. Then add "Gaps they may probe:" with the 2–3 weakest areas versus the job and a one-line honest way to answer each.',
  }[task];
  return ctx + '\n\nTASK: ' + ask;
}
async function callClaude(key, prompt, maxTokens = 1400) {
  let res;
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model: store.get('model', 'claude-haiku-5-5'), max_tokens: maxTokens, system: SYSTEM, messages: [{ role: 'user', content: prompt }] }),
    });
  } catch { throw new Error(navigator.onLine ? 'Couldn\'t reach Anthropic. Check your connection or any ad/privacy blocker, then try again.' : 'You\'re offline. AI writing needs internet — the template version works offline.'); }
  let data = {}; try { data = await res.json(); } catch {}
  if (!res.ok) {
    const msg = data?.error?.message || '';
    if (res.status === 401) throw new Error('Your API key was rejected. Check it on the AI key tab (it should start with sk-ant-).');
    if (res.status === 403) throw new Error('This key isn\'t allowed to use that model. Try switching the model on the AI key tab.');
    if (res.status === 429) throw new Error('Rate limit or spend limit reached on your Anthropic account. Wait a minute and try again.');
    if (res.status === 400 && /credit|balance|billing/i.test(msg)) throw new Error('Your Anthropic account has no credit left. Add credit at console.anthropic.com.');
    if (res.status === 404) throw new Error('Model not found for this key. Switch the model on the AI key tab.');
    if (res.status >= 500) throw new Error('Anthropic is having trouble right now (error ' + res.status + '). Try again in a minute.');
    throw new Error('The AI request failed (' + res.status + ')' + (msg ? ': ' + msg : '.'));
  }
  const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
  if (!text) throw new Error('The AI returned an empty answer. Try again.');
  return text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,6}\s+/gm, '');
}

/* Templates for no-key mode — built only from the user's own text + match results. */
function templateFor(task) {
  const s = stats(), r = current.result;
  const co = company.value.trim() || '[Company]', ro = role.value.trim() || r.role || '[Role]';
  const hits = s.matched.filter(t => t.kind !== 'soft').map(t => t.label);
  const mustMiss = s.missing.filter(t => t.must).map(t => t.label);
  const top = (hits.length ? hits : s.matched.map(t => t.label)).slice(0, 3);
  const list = a => a.length <= 1 ? (a[0] || '[your top skill]') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  const name = (current.cv.split(/\n/).map(l => l.trim()).find(l => l && l.length < 40 && !/@|\d/.test(l))) || '[Your name]';
  const yrs = (current.cv.match(/(\d{1,2})\+?\s*(?:years|yrs)/i) || [])[1];
  if (task === 'summary') return [
    `Option 1`,
    `${ro} with ${yrs ? yrs + '+ years' : '[N] years'} of experience in ${list(top)}. [One headline result — e.g. "cut reporting time 60%" or "grew sign-ups 2x"]. Looking to bring ${list(top.slice(0, 2))} to ${co}'s team.`,
    ``,
    `Option 2`,
    `Hands-on ${ro.toLowerCase()} who uses ${list(top)} to [the outcome this job cares about]. Known for [strength backed by an example]. ${mustMiss.length ? `Currently building ${list(mustMiss.slice(0, 2))} through [course / project].` : ''}`.trim(),
    ``,
    `Tip: replace every [bracket] with your real details. Keep the job's exact words (${list(top)}) — screening software looks for them.`,
  ].join('\n');
  if (task === 'bullets') {
    const swaps = [[/^responsible for\s+/i, 'Owned '], [/^worked on\s+/i, 'Delivered '], [/^helped (with|to)\s+/i, 'Supported '], [/^assisted (in|with)\s+/i, 'Supported '],
      [/^involved in\s+/i, 'Contributed to '], [/^participated in\s+/i, 'Contributed to '], [/^tasked with\s+/i, 'Delivered '], [/^duties included\s+/i, 'Handled ']];
    const raw = current.cv.split(/\n/).map(l => l.trim());
    const marked = raw.filter(l => /^[-*•·▪●◦–]\s*/.test(l));
    const lines = (marked.length >= 3 ? marked : raw).map(l => l.replace(/^[-*•·▪●◦–]\s*/, ''))
      .filter(l => l.length > 25 && l.length < 260 && !/@|https?:|linkedin/i.test(l) && (l.match(/,/g) || []).length < 3 && /\s\S+\s\S+\s/.test(l));
    const out = [];
    for (const l of lines) {
      const sw = swaps.find(([re]) => re.test(l)); const noNum = !/\d|%|₹|\$/.test(l);
      if (!sw && !noNum) continue;
      const after = (sw ? l.replace(sw[0], sw[1]) : l).replace(/\.$/, '');
      out.push(`Before: ${l}\nAfter:  ${after}${noNum ? ' — [add the result: %, ₹, time saved, people reached]' : ''}`);
      if (out.length >= 6) break;
    }
    const gap = mustMiss.slice(0, 4).map(t => `- ${t}: if you've used it, add a line such as "Used ${t} to [task], resulting in [number]". If not, mention a project or course — or leave it out.`);
    return (out.length ? 'Lines to strengthen:\n\n' + out.join('\n\n') : 'Your lines already start strong and include numbers — nice.') +
      (gap.length ? '\n\nMust-haves to address:\n' + gap.join('\n') : '') +
      '\n\nRule of thumb: Action verb + what you did + measurable result + the job\'s keyword.';
  }
  if (task === 'cover') return [
    `Dear [Hiring Manager],`, ``,
    `I'd love to join ${co} as ${/^[aeiou]/i.test(ro) ? 'an' : 'a'} ${ro}. [One specific reason: a product you use, a recent launch, or the problem they solve.]`, ``,
    `In my current role I've used ${list(top)} to [your strongest relevant result, with a number]. [Second achievement that matches the job's top requirement.]`, ``,
    `${s.missing.length && mustMiss.length ? `I'm also building my skills in ${list(mustMiss.slice(0, 2))} through [project / course], so I can contribute quickly.` : `Your post asks for ${list(s.matched.filter(t => t.must).map(t => t.label).slice(0, 3)) || list(top)} — that's exactly the work I've been doing.`} I'd welcome the chance to discuss how I can help ${co} [the goal from the job post].`, ``,
    `Thank you for your time,`, name,
  ].join('\n');
  // interview
  const qs = [`Tell me about yourself — and why ${co}?`, `Why are you interested in this ${ro} role?`];
  s.matched.filter(t => t.kind !== 'soft').slice(0, 3).forEach(t => qs.push(`Walk me through a project where you used ${t.label}. What was the result?`));
  qs.push('Tell me about a time something went wrong at work. What did you do?');
  qs.push('What would you focus on in your first 90 days?');
  if (r.years) qs.push(`The role asks for ${r.years}+ years. How does your experience map to that?`);
  return 'Likely questions:\n' + qs.slice(0, 8).map((q, i) => `${i + 1}. ${q}`).join('\n') +
    (mustMiss.length ? '\n\nGaps they may probe:\n' + mustMiss.slice(0, 3).map(t => `- ${t}: be honest, then show how you're closing the gap (course, side project, similar tool you know well).`).join('\n') : '') +
    '\n\nPrepare 3 short stories using STAR: Situation, Task, Action, Result (with a number).';
}

async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch { const t = el('textarea', {}); t.value = text; document.body.append(t); t.select(); try { document.execCommand('copy'); toast(msg); } catch { toast('Copy failed — select the text and copy manually'); } t.remove(); }
}

/* ---------- Tracker ---------- */
const sStatus = $('#sStatus'), filter = $('#filterStatus');
STATUSES.forEach(s => { sStatus.append(el('option', { value: s, text: s })); filter.append(el('option', { value: s, text: s })); });
const getApps = () => { const a = store.get('apps', []); return Array.isArray(a) ? a : []; };
const setApps = a => { const ok = store.set('apps', a); updateCount(); return ok; };
function updateCount() { const n = getApps().length; const c = $('#savedCount'); c.textContent = n; c.hidden = !n; }
updateCount();

function openSave() {
  const d = $('#saveDialog');
  $('#sCompany').value = company.value.trim(); $('#sRole').value = role.value.trim() || current.result.role || '';
  $('#sStatus').value = 'Saved'; $('#sLink').value = ''; $('#sNotes').value = ''; $('#saveError').hidden = true;
  d.showModal(); ($('#sCompany').value ? $('#sRole').value ? $('#sStatus') : $('#sRole') : $('#sCompany')).focus();
}
$('#saveForm').addEventListener('submit', e => {
  if (e.submitter?.value !== 'save') return;
  const co = $('#sCompany').value.trim(), ro = $('#sRole').value.trim(), link = $('#sLink').value.trim();
  const errBox = $('#saveError');
  if (!co || !ro) { e.preventDefault(); return showStatus(errBox, 'Add the company and the role so you can find this later.', 'error'); }
  if (link && !/^https?:\/\/\S+\.\S+/.test(link)) { e.preventDefault(); return showStatus(errBox, 'The job link should start with https://', 'error'); }
  const s = stats();
  const apps = getApps();
  apps.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), company: co, role: ro, status: $('#sStatus').value, link, notes: $('#sNotes').value.trim(),
    score: s.score, found: s.matched.length, total: s.total, missing: s.missing.map(t => t.label), jd: current.jd, created: new Date().toISOString(), updated: new Date().toISOString() });
  if (setApps(apps)) { company.value = co; role.value = ro; store.set('draftCompany', co); store.set('draftRole', ro); toast(`Saved ${co} — ${ro} to your tracker`); }
});

const fmtDate = iso => { try { return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };
const scoreColor = n => n >= 75 ? 'var(--ok)' : n >= 55 ? 'var(--brand)' : n >= 35 ? 'var(--warn)' : 'var(--miss)';
filter.addEventListener('change', renderSaved);
function renderSaved() {
  const list = $('#savedList'); list.replaceChildren();
  const all = getApps(), f = filter.value, apps = f ? all.filter(a => a.status === f) : all;
  if (!all.length) {
    const e = el('div', { class: 'empty' });
    e.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="9" y="6" width="30" height="36" rx="4"/><path d="M16 16h16M16 23h12M16 30h8"/></svg>';
    e.append(el('h2', { text: 'No saved jobs yet' }), el('p', { text: 'Check a job post, then press "Save to tracker". Your score, missing skills and the post are kept here so you can follow up.' }),
      el('a', { class: 'btn primary', href: '#check' }, 'Check a job'));
    return list.append(e);
  }
  if (!apps.length) return list.append(el('div', { class: 'empty' }, el('p', { text: `No jobs with status "${f}".` }), el('button', { class: 'btn ghost', type: 'button', onclick: () => { filter.value = ''; renderSaved(); } }, 'Show all')));
  for (const a of apps) {
    const sel = el('select', { 'aria-label': `Status for ${a.company} ${a.role}`, onchange: ev => { const x = getApps(); const it = x.find(i => i.id === a.id); if (it) { it.status = ev.target.value; it.updated = new Date().toISOString(); setApps(x); toast(`${a.company}: ${it.status}`); } } },
      STATUSES.map(s => el('option', { value: s, text: s, selected: s === a.status })));
    list.append(el('article', { class: 'card job' },
      el('div', { class: 'job-top' },
        el('div', { class: 'mini-score', style: `color:${scoreColor(a.score)}`, title: `${a.found} of ${a.total} key terms found`, 'aria-label': `Match ${a.score} percent` }, a.score + '%'),
        el('div', {}, el('h3', { text: a.role }), el('p', { text: a.company }), el('p', { class: 'when', text: `Saved ${fmtDate(a.created)} · ${a.found} of ${a.total} terms found` }))),
      a.missing?.length ? el('p', {}, el('b', { text: 'Missing: ' }), a.missing.slice(0, 8).join(', ') + (a.missing.length > 8 ? ` +${a.missing.length - 8} more` : '')) : null,
      a.notes ? el('p', { class: 'notes', text: a.notes }) : null,
      el('div', { class: 'row' }, sel,
        el('button', { class: 'btn sm ghost', type: 'button', onclick: () => reopen(a) }, 'Re-check'),
        a.link ? el('a', { class: 'btn sm ghost', href: a.link, target: '_blank', rel: 'noopener noreferrer' }, 'Job post ↗') : null,
        el('button', { class: 'btn sm link danger', type: 'button', onclick: () => { if (confirm(`Delete ${a.company} — ${a.role} from your tracker?`)) { setApps(getApps().filter(i => i.id !== a.id)); renderSaved(); toast('Deleted'); } } }, 'Delete'))));
  }
}
function reopen(a) {
  jd.value = a.jd || ''; company.value = a.company; role.value = a.role; roleTouched = true;
  store.set('draftJd', jd.value); store.set('draftCompany', a.company); store.set('draftRole', a.role); updateMeta();
  location.hash = '#check';
  if (cv.value.trim()) setTimeout(runCheck, 50); else { $('#results').hidden = true; setTimeout(() => cv.focus(), 60); toast('Paste your resume to re-check this job'); }
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type })); const a = el('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
$('#exportJson').addEventListener('click', () => {
  const apps = getApps(); if (!apps.length) return toast('Nothing to export yet');
  download(`shortlist-tracker-${today()}.json`, JSON.stringify({ app: 'shortlist', version: 1, exported: new Date().toISOString(), applications: apps }, null, 2), 'application/json');
});
$('#exportCsv').addEventListener('click', () => {
  const apps = getApps(); if (!apps.length) return toast('Nothing to export yet');
  const q = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const rows = [['Company', 'Role', 'Status', 'Match %', 'Terms found', 'Terms total', 'Missing', 'Link', 'Notes', 'Saved on']]
    .concat(apps.map(a => [a.company, a.role, a.status, a.score, a.found, a.total, (a.missing || []).join('; '), a.link, a.notes, (a.created || '').slice(0, 10)]));
  download(`shortlist-tracker-${today()}.csv`, '\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n'), 'text/csv');
});
$('#importFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const st = $('#savedStatus');
  try {
    const data = JSON.parse(await f.text());
    const incoming = (Array.isArray(data) ? data : data.applications || []).filter(a => a && typeof a === 'object' && a.company && a.role);
    if (!incoming.length) return showStatus(st, 'No applications found in that file. Use a file exported from Shortlist.', 'error');
    const apps = getApps(), ids = new Set(apps.map(a => a.id)); let added = 0;
    for (const a of incoming) {
      const clean = { id: String(a.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6)), company: String(a.company).slice(0, 120), role: String(a.role).slice(0, 120),
        status: STATUSES.includes(a.status) ? a.status : 'Saved', link: /^https?:\/\//.test(a.link || '') ? String(a.link) : '', notes: String(a.notes || '').slice(0, 2000),
        score: Math.max(0, Math.min(100, +a.score || 0)), found: +a.found || 0, total: +a.total || 0, missing: Array.isArray(a.missing) ? a.missing.map(String).slice(0, 40) : [],
        jd: String(a.jd || '').slice(0, 30000), created: a.created || new Date().toISOString(), updated: a.updated || new Date().toISOString() };
      if (ids.has(clean.id)) continue; ids.add(clean.id); apps.push(clean); added++;
    }
    apps.sort((x, y) => String(y.created).localeCompare(String(x.created)));
    setApps(apps); renderSaved();
    showStatus(st, added ? `Imported ${added} application${added > 1 ? 's' : ''}${incoming.length - added ? ` (${incoming.length - added} already here, skipped)` : ''}.` : 'All of those applications are already in your tracker.', 'ok');
  } catch { showStatus(st, 'That file isn\'t valid JSON. Use a file exported from Shortlist.', 'error'); }
});

/* ---------- API key ---------- */
const keyInput = $('#apiKey'), modelSel = $('#model'), keyStatus = $('#keyStatus');
function loadKeyForm() { keyInput.value = store.get('key', ''); modelSel.value = store.get('model', 'claude-haiku-5-5'); if (!modelSel.value) modelSel.value = 'claude-haiku-5-5'; showStatus(keyStatus, store.get('key', '') ? 'A key is saved on this device.' : 'No key saved — Write it for me uses templates.'); }
$('#showKey').addEventListener('click', e => { const show = keyInput.type === 'password'; keyInput.type = show ? 'text' : 'password'; e.target.textContent = show ? 'Hide' : 'Show'; e.target.setAttribute('aria-pressed', show); });
function validKey() {
  const k = keyInput.value.trim();
  if (!k) { showStatus(keyStatus, 'Paste your key first.', 'error'); keyInput.focus(); return ''; }
  if (!/^sk-ant-[\w-]{20,}$/.test(k)) { showStatus(keyStatus, 'That doesn\'t look like an Anthropic key — it should start with "sk-ant-" and have no spaces.', 'error'); keyInput.focus(); return ''; }
  return k;
}
$('#keyForm').addEventListener('submit', e => {
  e.preventDefault(); const k = validKey(); if (!k) return;
  store.set('key', k); store.set('model', modelSel.value);
  showStatus(keyStatus, 'Saved on this device. AI buttons on the Check tab now write tailored drafts.', 'ok');
  if (current && !$('#results').hidden) { current.ai = {}; current.aiTask = null; renderResults(); }
});
modelSel.addEventListener('change', () => { store.set('model', modelSel.value); if (current) current.ai = {}; });
$('#testKey').addEventListener('click', async e => {
  const k = validKey(); if (!k) return; const b = e.currentTarget; b.disabled = true;
  showStatus(keyStatus, 'Testing…');
  const prev = store.get('model', 'claude-haiku-5-5'); store.set('model', modelSel.value);
  try { await callClaude(k, 'Reply with the single word: ready', 10); showStatus(keyStatus, 'Key works ✓ — press Save key to keep it.', 'ok'); }
  catch (err) { showStatus(keyStatus, err.message, 'error'); store.set('model', prev); }
  finally { b.disabled = false; }
});
$('#forgetKey').addEventListener('click', () => {
  store.del('key'); keyInput.value = ''; showStatus(keyStatus, 'Key removed from this device.', 'ok');
  if (current && !$('#results').hidden) { current.ai = {}; current.aiTask = null; renderResults(); }
});

/* ---------- Boot ---------- */
route();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
