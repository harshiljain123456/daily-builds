// Shortlist — resume ↔ job description analyzer. Pure functions, no DOM, runs in browser or Node.

// Known skills / tools / methods across common fields. Each entry: canonical name, then variants.
const SKILLS = [
  // Software & data
  ['javascript', 'js', 'es6'], ['typescript', 'ts'], ['python'], ['java'], ['c++', 'cpp'], ['c#', 'csharp'], ['go', 'golang'],
  ['rust'], ['ruby'], ['php'], ['kotlin'], ['swift'], ['scala'], ['r programming'], ['sql'], ['nosql'], ['html'], ['css'],
  ['react', 'react.js', 'reactjs'], ['angular'], ['vue', 'vue.js', 'vuejs'], ['next.js', 'nextjs'], ['node.js', 'nodejs', 'node'],
  ['express'], ['django'], ['flask'], ['fastapi'], ['spring boot', 'spring'], ['.net', 'dotnet', 'asp.net'], ['graphql'],
  ['rest api', 'rest apis', 'restful', 'rest'], ['microservices'], ['postgresql', 'postgres'], ['mysql'], ['mongodb', 'mongo'],
  ['redis'], ['kafka'], ['elasticsearch'], ['aws', 'amazon web services'], ['azure'], ['gcp', 'google cloud'],
  ['docker'], ['kubernetes', 'k8s'], ['terraform'], ['ci/cd', 'cicd', 'continuous integration'], ['jenkins'], ['github actions'],
  ['git', 'gitlab'], ['linux'], ['unit testing', 'unit tests'], ['test automation', 'automated testing'], ['selenium'],
  ['cypress'], ['playwright'], ['jest'], ['android'], ['ios'], ['flutter'], ['react native'],
  ['machine learning', 'ml'], ['deep learning'], ['nlp', 'natural language processing'], ['computer vision'],
  ['llm', 'llms', 'large language models', 'generative ai', 'genai'], ['pytorch'], ['tensorflow'], ['scikit-learn', 'sklearn'],
  ['pandas'], ['numpy'], ['spark', 'pyspark', 'apache spark'], ['airflow'], ['dbt'], ['snowflake'], ['bigquery'], ['etl'],
  ['data analysis', 'data analytics'], ['data visualization', 'data visualisation'], ['statistics', 'statistical analysis'],
  ['a/b testing', 'ab testing', 'experimentation'], ['tableau'], ['power bi', 'powerbi'], ['looker'], ['excel', 'ms excel', 'microsoft excel'],
  ['google sheets'], ['vba'], ['system design'], ['data structures'], ['algorithms'], ['security', 'cybersecurity'],
  ['networking'], ['devops'], ['sre', 'site reliability'], ['agile'], ['scrum'], ['kanban'], ['jira'], ['confluence'],
  // Design & product
  ['figma'], ['sketch'], ['adobe xd'], ['photoshop'], ['illustrator'], ['indesign'], ['after effects'], ['premiere pro'], ['canva'],
  ['ui design'], ['ux design', 'user experience'], ['user research'], ['wireframing', 'wireframes'], ['prototyping'],
  ['design systems', 'design system'], ['accessibility', 'wcag'], ['usability testing'], ['product management'],
  ['roadmap', 'roadmaps', 'roadmapping'], ['product strategy'], ['prd', 'prds', 'product requirements'], ['user stories'],
  ['okrs', 'okr'], ['kpis', 'kpi'], ['go-to-market', 'gtm'], ['market research'], ['competitive analysis'],
  // Marketing, sales, content
  ['seo', 'search engine optimization'], ['sem'], ['google ads'], ['meta ads', 'facebook ads'], ['google analytics', 'ga4'],
  ['content marketing'], ['content strategy'], ['copywriting'], ['social media', 'social media marketing'], ['email marketing'],
  ['performance marketing'], ['growth marketing'], ['brand management', 'branding'], ['hubspot'], ['salesforce'], ['crm'],
  ['lead generation'], ['b2b'], ['b2c'], ['saas'], ['cold calling'], ['account management'], ['business development'],
  ['negotiation'], ['pipeline management'], ['customer success'], ['customer service', 'customer support'], ['zendesk'],
  ['public relations', 'pr'], ['video editing'], ['community management'],
  // Finance, ops, HR, admin
  ['financial modeling', 'financial modelling'], ['financial analysis'], ['budgeting'], ['forecasting'], ['accounting'],
  ['bookkeeping'], ['gst'], ['tds'], ['taxation'], ['audit', 'auditing'], ['ifrs'], ['gaap'], ['tally', 'tally erp'],
  ['sap'], ['quickbooks'], ['zoho'], ['reconciliation'], ['accounts payable'], ['accounts receivable'], ['payroll'],
  ['valuation'], ['due diligence'], ['risk management'], ['compliance'], ['supply chain'], ['procurement'], ['logistics'],
  ['inventory management'], ['vendor management'], ['operations management'], ['process improvement'], ['lean'], ['six sigma'],
  ['project management'], ['program management'], ['pmp'], ['stakeholder management'], ['change management'],
  ['recruitment', 'recruiting', 'talent acquisition'], ['employee onboarding'], ['employee engagement'], ['hris'], ['performance management'],
  ['ms office', 'microsoft office'], ['powerpoint', 'ppt'], ['word', 'ms word'], ['data entry'], ['scheduling'],
  // Soft / general (lower weight)
  ['communication', 'communication skills'], ['leadership'], ['team management', 'people management'], ['mentoring', 'mentorship'],
  ['problem solving', 'problem-solving'], ['presentation', 'presentations', 'presentation skills'], ['collaboration'],
  ['time management'], ['attention to detail'], ['analytical skills', 'analytical'], ['critical thinking'], ['ownership'],
  ['english'], ['hindi'],
];
const SOFT = new Set(['communication', 'leadership', 'collaboration', 'time management', 'attention to detail', 'analytical skills',
  'critical thinking', 'ownership', 'problem solving', 'presentation', 'english', 'hindi']);
// Short/ambiguous variants that only count when they appear verbatim in a context that is clearly a skill.
const AMBIGUOUS = new Set(['go', 'node', 'word', 'pr', 'rest', 'ts', 'js', 'ml', 'r programming', 'spring', 'lean', 'sem', 'audit', 'express', 'swift', 'presentation', 'ownership', 'english', 'hindi', 'security']);

const STOP = new Set(('a an and are as at be been being but by can could did do does for from had has have having he her his how i if in into is it its ' +
  'itself just me more most my no nor not of off on once only or other our ours out over own same she should so some such than that the their ' +
  'them then there these they this those through to too under until up very was we were what when where which while who whom why will with ' +
  'would you your yours also etc via per within across about above after again against all any both each few further here among upon ' +
  'us like well including include includes e.g i.e new using use used plus least must may might shall').split(' '));
// Words that appear in almost every job post and say nothing about the job itself.
const GENERIC = new Set(('experience experiences year years role roles team teams work working works job jobs candidate candidates ' +
  'ability abilities able strong skills skill knowledge good great excellent understanding company opportunity opportunities ' +
  'responsibilities responsibility requirements requirement qualifications qualification preferred required plus bonus ideal ' +
  'looking join help helping ensure ensuring including within across based level high highly key day days time business ' +
  'environment fast-paced paced etc related relevant minimum similar degree bachelor bachelors bachelor\'s master masters ' +
  'equivalent field must nice have will want need needs needed apply applying salary benefits location remote hybrid office ' +
  'full part full-time part-time week weeks month months people person individual individuals passion passionate self motivated ' +
  'self-motivated drive driven make making build building create creating support supporting manage managing management work ' +
  'closely other others world best part internal external various multiple different provide providing deliver delivering ' +
  'responsible proven track record hands hands-on solid deep familiarity familiar exposure proficiency proficient demonstrated ' +
  'india bangalore bengaluru mumbai delhi pune hyderabad chennai gurgaon gurugram noida kolkata lpa ctc inr usd equal employer ' +
  'growing growth culture mission vision values impact customers customer users user products product clients client').split(' '));

const PROPER_SKIP = new Set('ui ux api apis web app apps senior junior lead team tech technology technologies india remote hybrid we our you i the a an and or in with for ai'.split(' '));
const MUST_HEAD = /\b(requirements?|qualifications?|must[- ]haves?|what you('|’)?ll need|what we('|’)?re looking for|who you are|you (have|bring)|skills required|required skills|essential|key skills|minimum)\b/i;
const NICE_HEAD = /\b(nice[- ]to[- ]haves?|preferred|bonus|good to have|plus points?|desirable|added advantage)\b/i;
const OTHER_HEAD = /\b(about (us|the company|the role)|benefits|perks|what we offer|why join|compensation|how to apply|equal opportunity)\b/i;
const BODY_HEAD = /\b(what you('|’)?ll do|responsibilities|the role|your role|role overview|job description|day[- ]to[- ]day|you will|what you will do|key result areas|kras)\b/i;
const MUST_WORD = /\b(must|required|mandatory|essential|minimum|at least|need to|should have)\b/i;
const NICE_WORD = /\b(preferred|nice to have|bonus|a plus|good to have|desirable|advantage)\b/i;

export function normalize(text) {
  return ' ' + String(text || '').toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[•·▪●◦\u2013\u2014|]/g, ' ')
    .replace(/[^a-z0-9+#./\-' \n]/g, ' ')
    .replace(/\.(?=\s|$)/g, ' ')        // sentence-ending dots
    .replace(/(^|\s)\.(?=[a-z])/g, '$1.')  // keep .net
    .replace(/\s+/g, ' ') + ' ';
}

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'); }
const reCache = new Map();
function termRe(v) {
  if (!reCache.has(v)) reCache.set(v, new RegExp('(?:^|[^a-z0-9+#])' + escapeRe(v) + '(?![a-z0-9+#])', 'g'));
  return reCache.get(v);
}
const NOT_AFTER = { leadership: / team| role| position/, communication: / channels?| tools?| platform/, security: / deposit/ };
function count(norm, v) {
  const re = termRe(v); re.lastIndex = 0; let n = 0, m;
  while ((m = re.exec(norm))) {
    if (NOT_AFTER[v] && NOT_AFTER[v].test(norm.slice(re.lastIndex, re.lastIndex + 12))) continue;
    n++;
  }
  return n;
}
export function hasTerm(norm, variants) { return variants.some(v => count(norm, v) > 0); }

// Split a JD into lines tagged with their section: 'must' | 'nice' | 'other' | 'body'.
function tagLines(jd) {
  let section = 'body';
  return String(jd).split(/\r?\n/).map(raw => {
    const line = raw.trim();
    if (!line) return { line, section };
    const short = line.length < 70 && !/[.;]\s*\S/.test(line.replace(/\.$/, ''));
    if (short && NICE_HEAD.test(line)) section = 'nice';
    else if (short && MUST_HEAD.test(line)) section = 'must';
    else if (short && OTHER_HEAD.test(line)) section = 'other';
    else if (short && BODY_HEAD.test(line)) section = 'body';
    let s = section;
    if (MUST_WORD.test(line)) s = 'must';
    else if (NICE_WORD.test(line)) s = 'nice';
    return { line, section: s };
  });
}

const titleCase = s => s.replace(/\b([a-z])/g, (m, c) => c.toUpperCase());
function display(term) {
  const special = { 'c++': 'C++', 'c#': 'C#', '.net': '.NET', 'sql': 'SQL', 'nosql': 'NoSQL', 'html': 'HTML', 'css': 'CSS', 'aws': 'AWS',
    'gcp': 'GCP', 'ci/cd': 'CI/CD', 'etl': 'ETL', 'nlp': 'NLP', 'llm': 'LLMs', 'seo': 'SEO', 'sem': 'SEM', 'crm': 'CRM', 'b2b': 'B2B',
    'b2c': 'B2C', 'saas': 'SaaS', 'gst': 'GST', 'tds': 'TDS', 'ifrs': 'IFRS', 'gaap': 'GAAP', 'sap': 'SAP', 'pmp': 'PMP', 'hris': 'HRIS',
    'okrs': 'OKRs', 'kpis': 'KPIs', 'prd': 'PRDs', 'ui design': 'UI design', 'ux design': 'UX design', 'ios': 'iOS', 'vba': 'VBA',
    'a/b testing': 'A/B testing', 'sre': 'SRE', 'rest api': 'REST APIs', 'pr': 'PR', 'javascript': 'JavaScript', 'typescript': 'TypeScript',
    'node.js': 'Node.js', 'next.js': 'Next.js', 'graphql': 'GraphQL', 'postgresql': 'PostgreSQL', 'mysql': 'MySQL', 'mongodb': 'MongoDB',
    'pytorch': 'PyTorch', 'tensorflow': 'TensorFlow', 'scikit-learn': 'scikit-learn', 'bigquery': 'BigQuery', 'power bi': 'Power BI',
    'hubspot': 'HubSpot', 'github actions': 'GitHub Actions', 'powerpoint': 'PowerPoint', 'ms office': 'MS Office', 'dbt': 'dbt',
    'go-to-market': 'Go-to-market', 'git': 'Git', 'go': 'Go', 'r programming': 'R', 'php': 'PHP', 'gcp': 'GCP', 'sap': 'SAP', 'wcag': 'WCAG', 'adobe xd': 'Adobe XD' };
  return special[term] || (term.length <= 3 ? term.toUpperCase() : term.charAt(0).toUpperCase() + term.slice(1));
}

/** Extract the important terms from a job description. */
export function extractTerms(jd) {
  const lines = tagLines(jd);
  const fullNorm = normalize(jd);
  const terms = new Map(); // canonical -> {term, label, variants, count, must, nice, kind}
  const covered = new Set();

  for (const [canon, ...alts] of SKILLS) {
    const variants = [canon, ...alts];
    let total = 0, must = false, nice = false;
    for (const { line, section } of lines) {
      if (!line || section === 'other') continue;
      const n = normalize(line);
      const c = variants.reduce((a, v) => a + (AMBIGUOUS.has(v) ? countAmbiguous(line, v) : count(n, v)), 0);
      if (c) { total += c; if (section === 'must') must = true; if (section === 'nice') nice = true; }
    }
    if (total) {
      terms.set(canon, { term: canon, label: display(canon), variants, count: total, must, nice: nice && !must, kind: SOFT.has(canon) ? 'soft' : 'skill' });
      variants.forEach(v => v.split(/[ /]/).forEach(w => covered.add(w)));
    }
  }

  // Tools / proper nouns written with a capital letter mid-sentence (e.g. "Salesforce", "Notion", "Zoho Books").
  const proper = new Map();
  const titleLine = (lines.find(l => l.line) || {}).line;
  for (const { line, section } of lines) {
    if (!line || section === 'other' || line === titleLine) continue;
    const words = line.replace(/^[\s\-*•·\d.)]+/, '').split(/\s+/);
    for (let i = 1; i < words.length; i++) {
      const clean = x => (x || '').replace(/^[("'“]+|[)"'”,.;:!?]+$/g, '');
      const isCap = x => /^[A-Z][A-Za-z0-9+#.]{1,}$|^[A-Z]{2,6}s?$/.test(x);
      let w = clean(words[i]);
      if (!isCap(w) || /[.!?:]$/.test(words[i - 1] || '')) continue;
      // merge runs like "Core Web Vitals" / "Zoho Books" into one term
      let j = i;
      while (j + 1 < words.length && !/[,.;:!?)]$/.test(words[j]) && isCap(clean(words[j + 1]))) { j++; w += ' ' + clean(words[j]); }
      i = j;
      const lw = w.toLowerCase();
      if (lw.split(' ').every(x => STOP.has(x) || GENERIC.has(x) || covered.has(x) || PROPER_SKIP.has(x))) continue;
      const p = proper.get(lw) || { w, count: 0, must: false, nice: false };
      p.count++; if (section === 'must') p.must = true; if (section === 'nice') p.nice = true;
      proper.set(lw, p);
    }
  }
  for (const [lw, p] of proper) {
    if (terms.has(lw) || (p.count < 2 && !p.must && !p.nice)) continue; // one-off capitalised words in prose are usually names
    terms.set(lw, { term: lw, label: p.w, variants: [lw], count: p.count, must: p.must, nice: p.nice && !p.must, kind: 'tool' });
    covered.add(lw);
  }

  // Repeated meaningful phrases (2-word, then 1-word) the dictionary doesn't know.
  const tokens = fullNorm.trim().split(' ').map(t => t.replace(/^[-'/.]+|[-'/.]+$/g, ''));
  const ok = t => t && t.length > 2 && !STOP.has(t) && !GENERIC.has(t) && !/^\d+$/.test(t) && !covered.has(t);
  const bi = new Map(), uni = new Map();
  for (let i = 0; i < tokens.length; i++) {
    if (ok(tokens[i])) uni.set(tokens[i], (uni.get(tokens[i]) || 0) + 1);
    if (i + 1 < tokens.length && ok(tokens[i]) && ok(tokens[i + 1])) {
      const k = tokens[i] + ' ' + tokens[i + 1]; bi.set(k, (bi.get(k) || 0) + 1);
    }
  }
  const sectionOf = phrase => {
    let must = false, nice = false;
    for (const { line, section } of lines) if (count(normalize(line), phrase)) { if (section === 'must') must = true; if (section === 'nice') nice = true; }
    return { must, nice: nice && !must };
  };
  const usedWords = new Set();
  [...bi].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, 8).forEach(([k, c]) => {
    terms.set(k, { term: k, label: titleCase(k).replace(/^./, m => m) , variants: [k], count: c, ...sectionOf(k), kind: 'phrase' });
    k.split(' ').forEach(w => usedWords.add(w));
  });
  [...uni].filter(([w, c]) => c >= 3 && !usedWords.has(w)).sort((a, b) => b[1] - a[1]).slice(0, 6).forEach(([w, c]) => {
    terms.set(w, { term: w, label: w.charAt(0).toUpperCase() + w.slice(1), variants: [w], count: c, ...sectionOf(w), kind: 'phrase' });
  });

  // Rank: must-haves first, then hard skills, then by frequency. Keep it to a readable list.
  const weight = t => (t.must ? 100 : 0) + (t.kind === 'soft' ? 0 : t.kind === 'phrase' ? 10 : 30) + Math.min(t.count, 6) * 3 - (t.nice ? 5 : 0);
  const list = [...terms.values()].sort((a, b) => weight(b) - weight(a));
  return list.slice(0, 30);
}

// Ambiguous short words count only when written in a skill-like way (capitalised in original, or in a comma/slash list).
function countAmbiguous(line, v) {
  const forms = { go: /\b(Go|Golang)\b/g, node: /\bNode(\.js)?\b/g, word: /\b(MS Word|Microsoft Word|Word)\b(?=\s*(,|\/|and|or|\)|$))/g,
    pr: /\bPR\b/g, rest: /\bREST(ful)?\b/g, ts: /\bTS\b/g, js: /\bJS\b/g, ml: /\bML\b/g, 'r programming': /(^|[\s,(/])R(?=[\s,)/]|$)/g,
    spring: /\bSpring\b/g, lean: /\bLean\b/g, sem: /\bSEM\b/g, audit: /\baudit(s|ing)?\b/gi, express: /\bExpress(\.js)?\b/g,
    swift: /\bSwift\b/g, presentation: /\bpresentation(s| skills)?\b/gi, ownership: /\bownership\b/gi, english: /\bEnglish\b/g,
    hindi: /\bHindi\b/g, security: /\b(security|cybersecurity|infosec)\b/gi };
  const re = forms[v]; if (!re) return 0;
  const m = String(line).match(re); return m ? m.length : 0;
}

function resumeHas(resume, resumeNorm, t) {
  return t.variants.some(v => AMBIGUOUS.has(v) ? (countAmbiguous(resume, v) > 0 || (v === t.term && count(resumeNorm, v) > 0 && v.length > 3)) : count(resumeNorm, v) > 0);
}

const WEAK = ['responsible for', 'worked on', 'helped with', 'helped to', 'assisted in', 'involved in', 'duties included', 'tasked with', 'participated in'];
const BUZZ = ['hardworking', 'hard-working', 'team player', 'go-getter', 'synergy', 'detail-oriented', 'results-driven', 'self-starter', 'think outside the box', 'dynamic individual', 'passionate about'];
const VERBS = /^(led|built|launched|designed|created|developed|delivered|drove|grew|increased|reduced|cut|improved|managed|owned|shipped|automated|implemented|negotiated|closed|won|scaled|saved|achieved|analysed|analyzed|established|introduced|optimised|optimized|streamlined|mentored|trained|hired|wrote|redesigned|migrated|resolved|generated|coordinated|organised|organized|spearheaded|accelerated|boosted|cut|executed|produced|planned|presented|secured|transformed|architected|founded|initiated|oversaw|supervised|handled|prepared|conducted|researched|tested|maintained|supported|ran|set up|partnered)\b/i;

/** Resume health checks — things recruiters and applicant-tracking systems commonly trip on. */
export function resumeChecks(resume, jdYears) {
  const text = String(resume || '');
  const norm = normalize(text);
  const words = (text.trim().match(/\S+/g) || []).length;
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const marked = lines.filter(l => /^[-*•·▪●◦–]\s*/.test(l));
  const bullets = marked.length >= 3 ? marked : lines.filter(l => l.length > 40 && l.length < 260 && !/[:]$/.test(l) && !/@|\d{4}\s*[-–]/.test(l));
  const bulletText = bullets.map(b => b.replace(/^[-*•·▪●◦–]\s*/, ''));
  const withNums = bulletText.filter(b => /\d|%|₹|\$|£|€/.test(b));
  const strongStart = bulletText.filter(b => VERBS.test(b));
  const weakFound = WEAK.filter(w => norm.includes(' ' + w + ' '));
  const buzzFound = BUZZ.filter(w => norm.includes(' ' + w));
  const pronouns = (text.match(/(^|[\s(])(I|my|me)(?=[\s,.)])/g) || []).length;
  const out = [];
  const add = (id, status, title, detail) => out.push({ id, status, title, detail });

  add('length', words < 200 ? 'warn' : words > 1100 ? 'warn' : 'ok', `Length: ${words} words`,
    words < 200 ? 'Quite short. Most one-page resumes have 350–700 words — add results and specifics.'
      : words > 1100 ? 'Long. Recruiters skim for ~7 seconds; aim for 1–2 pages (about 350–900 words).'
        : 'A comfortable length for a 1–2 page resume.');
  const email = /[\w.+-]+@[\w-]+\.[\w.]+/.test(text), phone = /(\+?\d[\d\s-]{8,}\d)/.test(text);
  add('contact', email && phone ? 'ok' : 'bad', 'Contact details',
    email && phone ? 'Email and phone number found.' : `Missing ${[!email && 'an email address', !phone && 'a phone number'].filter(Boolean).join(' and ')} — recruiters can't reach you.`);
  const li = /linkedin\.com\/|github\.com\/|behance\.net\/|dribbble\.com\/|portfolio/i.test(text);
  add('links', li ? 'ok' : 'tip', 'Profile / portfolio link', li ? 'LinkedIn, GitHub or portfolio link found.' : 'Add a LinkedIn, GitHub or portfolio link if you have one.');
  const secs = { experience: /\b(experience|employment|work history|internships?)\b/i, education: /\b(education|academic|qualifications?)\b/i, skills: /\b(skills|technical skills|tools|competencies)\b/i };
  const missingSecs = Object.keys(secs).filter(k => !secs[k].test(text));
  add('sections', missingSecs.length ? 'warn' : 'ok', 'Standard section headings',
    missingSecs.length ? `Couldn't find: ${missingSecs.join(', ')}. Applicant-tracking systems look for these exact headings.` : 'Experience, Education and Skills headings found.');
  if (bulletText.length >= 3) {
    const pct = Math.round(withNums.length / bulletText.length * 100);
    add('numbers', pct >= 40 ? 'ok' : pct >= 20 ? 'warn' : 'bad', `Results with numbers: ${withNums.length} of ${bulletText.length} lines (${pct}%)`,
      pct >= 40 ? 'Good — numbers make impact believable.' : 'Add numbers: %, ₹ saved, users, time cut, team size. Aim for at least 4 in 10 lines.');
    const vp = Math.round(strongStart.length / bulletText.length * 100);
    add('verbs', vp >= 50 ? 'ok' : 'warn', `Lines starting with an action verb: ${strongStart.length} of ${bulletText.length} (${vp}%)`,
      vp >= 50 ? 'Nice — "Led", "Built", "Reduced" read as ownership.' : 'Start lines with verbs like Led, Built, Reduced, Launched instead of nouns or "I".');
  }
  add('weak', weakFound.length ? 'warn' : 'ok', 'Weak phrases',
    weakFound.length ? `Found "${weakFound.join('", "')}". Say what you achieved instead (e.g. "Cut refund time 30%").` : 'No "responsible for" / "worked on" filler found.');
  add('buzz', buzzFound.length ? 'tip' : 'ok', 'Clichés',
    buzzFound.length ? `"${buzzFound.join('", "')}" — show it with an example rather than claim it.` : 'No common clichés found.');
  add('pronouns', pronouns > 3 ? 'tip' : 'ok', 'First-person words', pronouns > 3 ? `"I / my / me" used ${pronouns} times. Resumes usually drop them.` : 'Written in resume style (few "I / my").');
  if (jdYears) {
    const ys = [...text.matchAll(/(\d{1,2})\+?\s*(?:years|yrs)/gi)].map(m => +m[1]).filter(n => n < 45);
    const yrs = [...text.matchAll(/\b(19[89]\d|20[0-4]\d)\b/g)].map(m => +m[1]);
    const span = yrs.length >= 2 ? Math.max(...yrs, new Date().getFullYear() * (/(present|current|now|till date)/i.test(text) ? 1 : 0)) - Math.min(...yrs) : 0;
    const have = ys.length ? Math.max(...ys) : span;
    add('years', have >= jdYears ? 'ok' : have ? 'warn' : 'tip', `Experience asked: ${jdYears}+ years`,
      have >= jdYears ? `Your resume suggests about ${have} years — meets it.` : have ? `Your resume suggests about ${have} year${have === 1 ? '' : 's'}. Highlight relevant projects/internships, or state total experience clearly.` : 'Couldn\'t estimate your years from dates — state total experience in your summary.');
  }
  return out;
}

export function jdYears(jd) {
  const m = [...String(jd).matchAll(/(\d{1,2})\s*(?:\+|-\s*\d{1,2}|to\s*\d{1,2})?\s*\+?\s*(?:years|yrs)/gi)].map(x => +x[1]).filter(n => n > 0 && n < 30);
  return m.length ? Math.min(...m) : 0;
}

export function guessRole(jd) {
  const lines = String(jd).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const labelled = String(jd).match(/(?:job title|position|role)\s*[:\-–]\s*([^\n]{3,60})/i);
  if (labelled) return labelled[1].trim();
  const first = lines.find(l => l.length < 70 && /\b(engineer|developer|manager|analyst|designer|associate|executive|intern|lead|specialist|consultant|scientist|writer|marketer|accountant|officer|coordinator|architect|administrator|representative|head|director)\b/i.test(l));
  return first ? first.replace(/^(job title|title|role|position)\s*[:\-–]\s*/i, '').split(/\s[—–|(-]\s?|\s@\s|\sat\s/)[0].trim() : '';
}

/** Full analysis. */
export function analyze(resume, jd) {
  const terms = extractTerms(jd);
  const norm = normalize(resume);
  const matched = [], missing = [];
  for (const t of terms) (resumeHas(resume, norm, t) ? matched : missing).push(t);
  const total = terms.length;
  const score = total ? Math.round(matched.length / total * 100) : 0;
  const mustTotal = terms.filter(t => t.must).length;
  const mustMatched = matched.filter(t => t.must).length;
  const years = jdYears(jd);
  const checks = resumeChecks(resume, years);
  const verdict = !total ? 'none' : score >= 75 ? 'strong' : score >= 55 ? 'good' : score >= 35 ? 'fair' : 'low';
  return { terms, matched, missing, total, score, mustTotal, mustMatched, years, checks, verdict, role: guessRole(jd) };
}
