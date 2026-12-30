// Injected into the current tab only when you open the Applylog popup (activeTab). Reads, never changes, the page.
// The value of the last expression is returned to the popup.
(() => {
  const text = el => (el && (el.content || el.textContent) || '').replace(/\s+/g, ' ').trim();
  const meta = sel => text(document.querySelector(sel));

  // 1. Structured data: most job boards and career sites publish a schema.org JobPosting for search engines.
  let posting = null;
  const visit = node => {
    if (!node || posting || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(visit); return; }
    const type = node['@type'];
    if (type === 'JobPosting' || (Array.isArray(type) && type.includes('JobPosting'))) { posting = node; return; }
    if (node['@graph']) visit(node['@graph']);
  };
  document.querySelectorAll('script[type="application/ld+json"]').forEach(s => {
    try { visit(JSON.parse(s.textContent)); } catch (e) { /* ignore broken blocks */ }
  });

  let job = null;
  if (posting) {
    const org = posting.hiringOrganization;
    const locs = [].concat(posting.jobLocation || []).map(l => {
      const a = (l && l.address) || {};
      return typeof a === 'string' ? a : [a.addressLocality, a.addressRegion].filter(Boolean).join(', ') || a.addressCountry && (a.addressCountry.name || a.addressCountry) || '';
    }).filter(Boolean);
    const remote = /TELECOMMUTE/i.test(JSON.stringify(posting.jobLocationType || ''));
    const sal = posting.baseSalary || posting.estimatedSalary;
    let salary = null;
    if (sal && typeof sal === 'object') {
      const s = Array.isArray(sal) ? sal[0] : sal;
      const v = s && (s.value && typeof s.value === 'object' ? s.value : s);
      const amt = v && (v.minValue || v.value || v.maxValue);
      if (amt) salary = { amount: Number(amt), max: Number(v.maxValue) || null, unit: String(v.unitText || '').toUpperCase(), currency: String(s.currency || v.currency || '').toUpperCase() };
    }
    // DOMParser gives an inert document: nothing in the description can load or run.
    const d = new DOMParser().parseFromString(String(posting.description || '').slice(0, 20000), 'text/html').body;
    job = {
      title: text({ textContent: posting.title || '' }),
      company: text({ textContent: typeof org === 'string' ? org : (org && org.name) || '' }),
      location: [...new Set(locs)].slice(0, 3).join(' · ') + (remote ? (locs.length ? ' (Remote)' : 'Remote') : ''),
      validThrough: String(posting.validThrough || '').slice(0, 10),
      salary,
      description: text(d).slice(0, 600),
    };
  }

  const h1 = text(document.querySelector('h1'));
  const sel = String(window.getSelection ? window.getSelection() : '').trim().slice(0, 2000);
  return {
    url: location.href,
    host: location.hostname,
    docTitle: document.title,
    ogTitle: meta('meta[property="og:title"]'),
    ogSite: meta('meta[property="og:site_name"]'),
    h1: h1.length < 160 ? h1 : '',
    selection: sel,
    job,
  };
})();
