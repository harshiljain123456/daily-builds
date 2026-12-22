/* Hourbridge — time-expression parser + time zone maths.
 * Plain script (no modules) so the same file works in the popup, the options page,
 * content scripts and the landing-page demo. Exposes globalThis.Hourbridge.
 * No network, no dependencies: everything is done with the built-in Intl API.
 */
(function (root) {
  'use strict';
  if (root.Hourbridge && root.Hourbridge.version) return;

  // ---------- Cities (label, IANA zone, country hint) ----------
  const CITIES = [
    ['Mumbai', 'Asia/Kolkata', 'India'], ['Delhi', 'Asia/Kolkata', 'India'], ['New Delhi', 'Asia/Kolkata', 'India'],
    ['Bengaluru', 'Asia/Kolkata', 'India'], ['Bangalore', 'Asia/Kolkata', 'India'], ['Hyderabad', 'Asia/Kolkata', 'India'],
    ['Chennai', 'Asia/Kolkata', 'India'], ['Kolkata', 'Asia/Kolkata', 'India'], ['Pune', 'Asia/Kolkata', 'India'],
    ['Ahmedabad', 'Asia/Kolkata', 'India'], ['Jaipur', 'Asia/Kolkata', 'India'], ['Gurugram', 'Asia/Kolkata', 'India'],
    ['Noida', 'Asia/Kolkata', 'India'], ['Kochi', 'Asia/Kolkata', 'India'], ['Indore', 'Asia/Kolkata', 'India'],
    ['Karachi', 'Asia/Karachi', 'Pakistan'], ['Lahore', 'Asia/Karachi', 'Pakistan'], ['Dhaka', 'Asia/Dhaka', 'Bangladesh'],
    ['Kathmandu', 'Asia/Kathmandu', 'Nepal'], ['Colombo', 'Asia/Colombo', 'Sri Lanka'],
    ['Dubai', 'Asia/Dubai', 'UAE'], ['Abu Dhabi', 'Asia/Dubai', 'UAE'], ['Riyadh', 'Asia/Riyadh', 'Saudi Arabia'],
    ['Doha', 'Asia/Qatar', 'Qatar'], ['Muscat', 'Asia/Muscat', 'Oman'], ['Kuwait', 'Asia/Kuwait', 'Kuwait'],
    ['Tel Aviv', 'Asia/Jerusalem', 'Israel'], ['Istanbul', 'Europe/Istanbul', 'Türkiye'], ['Moscow', 'Europe/Moscow', 'Russia'],
    ['Singapore', 'Asia/Singapore', 'Singapore'], ['Kuala Lumpur', 'Asia/Kuala_Lumpur', 'Malaysia'],
    ['Bangkok', 'Asia/Bangkok', 'Thailand'], ['Jakarta', 'Asia/Jakarta', 'Indonesia'], ['Manila', 'Asia/Manila', 'Philippines'],
    ['Ho Chi Minh City', 'Asia/Ho_Chi_Minh', 'Vietnam'], ['Hong Kong', 'Asia/Hong_Kong', 'Hong Kong'],
    ['Shanghai', 'Asia/Shanghai', 'China'], ['Beijing', 'Asia/Shanghai', 'China'], ['Shenzhen', 'Asia/Shanghai', 'China'],
    ['Taipei', 'Asia/Taipei', 'Taiwan'], ['Seoul', 'Asia/Seoul', 'South Korea'], ['Tokyo', 'Asia/Tokyo', 'Japan'],
    ['Sydney', 'Australia/Sydney', 'Australia'], ['Melbourne', 'Australia/Melbourne', 'Australia'],
    ['Brisbane', 'Australia/Brisbane', 'Australia'], ['Perth', 'Australia/Perth', 'Australia'],
    ['Adelaide', 'Australia/Adelaide', 'Australia'], ['Auckland', 'Pacific/Auckland', 'New Zealand'],
    ['London', 'Europe/London', 'UK'], ['Dublin', 'Europe/Dublin', 'Ireland'], ['Lisbon', 'Europe/Lisbon', 'Portugal'],
    ['Paris', 'Europe/Paris', 'France'], ['Berlin', 'Europe/Berlin', 'Germany'], ['Munich', 'Europe/Berlin', 'Germany'],
    ['Amsterdam', 'Europe/Amsterdam', 'Netherlands'], ['Brussels', 'Europe/Brussels', 'Belgium'],
    ['Zurich', 'Europe/Zurich', 'Switzerland'], ['Madrid', 'Europe/Madrid', 'Spain'], ['Barcelona', 'Europe/Madrid', 'Spain'],
    ['Rome', 'Europe/Rome', 'Italy'], ['Milan', 'Europe/Rome', 'Italy'], ['Stockholm', 'Europe/Stockholm', 'Sweden'],
    ['Copenhagen', 'Europe/Copenhagen', 'Denmark'], ['Oslo', 'Europe/Oslo', 'Norway'], ['Helsinki', 'Europe/Helsinki', 'Finland'],
    ['Warsaw', 'Europe/Warsaw', 'Poland'], ['Prague', 'Europe/Prague', 'Czechia'], ['Vienna', 'Europe/Vienna', 'Austria'],
    ['Athens', 'Europe/Athens', 'Greece'], ['Kyiv', 'Europe/Kyiv', 'Ukraine'],
    ['Cairo', 'Africa/Cairo', 'Egypt'], ['Lagos', 'Africa/Lagos', 'Nigeria'], ['Nairobi', 'Africa/Nairobi', 'Kenya'],
    ['Johannesburg', 'Africa/Johannesburg', 'South Africa'], ['Cape Town', 'Africa/Johannesburg', 'South Africa'],
    ['New York', 'America/New_York', 'USA'], ['NYC', 'America/New_York', 'USA'], ['Boston', 'America/New_York', 'USA'],
    ['Washington', 'America/New_York', 'USA'], ['Miami', 'America/New_York', 'USA'], ['Atlanta', 'America/New_York', 'USA'],
    ['Toronto', 'America/Toronto', 'Canada'], ['Montreal', 'America/Toronto', 'Canada'],
    ['Chicago', 'America/Chicago', 'USA'], ['Dallas', 'America/Chicago', 'USA'], ['Austin', 'America/Chicago', 'USA'],
    ['Houston', 'America/Chicago', 'USA'], ['Mexico City', 'America/Mexico_City', 'Mexico'],
    ['Denver', 'America/Denver', 'USA'], ['Phoenix', 'America/Phoenix', 'USA'],
    ['San Francisco', 'America/Los_Angeles', 'USA'], ['SF', 'America/Los_Angeles', 'USA'],
    ['Los Angeles', 'America/Los_Angeles', 'USA'], ['LA', 'America/Los_Angeles', 'USA'],
    ['Seattle', 'America/Los_Angeles', 'USA'], ['San Jose', 'America/Los_Angeles', 'USA'],
    ['Silicon Valley', 'America/Los_Angeles', 'USA'], ['Vancouver', 'America/Vancouver', 'Canada'],
    ['Honolulu', 'Pacific/Honolulu', 'USA'], ['Anchorage', 'America/Anchorage', 'USA'],
    ['São Paulo', 'America/Sao_Paulo', 'Brazil'], ['Sao Paulo', 'America/Sao_Paulo', 'Brazil'],
    ['Buenos Aires', 'America/Argentina/Buenos_Aires', 'Argentina'], ['Bogotá', 'America/Bogota', 'Colombia'],
    ['Bogota', 'America/Bogota', 'Colombia'], ['Lima', 'America/Lima', 'Peru'], ['Santiago', 'America/Santiago', 'Chile'],
  ];
  // City names that are too short / too common to match inside running text (still usable in "Add a clock").
  const CITY_TEXT_SKIP = new Set(['SF', 'LA', 'Washington']);

  // ---------- Abbreviations ----------
  // dst: true = the label means summer (daylight) time, false = winter (standard) time, null = generic.
  const ABBR = {
    PT: ['America/Los_Angeles', null, 'Pacific Time (US)'], PST: ['America/Los_Angeles', false, 'Pacific Time (US)'], PDT: ['America/Los_Angeles', true, 'Pacific Time (US)'],
    MT: ['America/Denver', null, 'Mountain Time (US)'], MST: ['America/Denver', false, 'Mountain Time (US)'], MDT: ['America/Denver', true, 'Mountain Time (US)'],
    CT: ['America/Chicago', null, 'Central Time (US)'], CST: ['America/Chicago', false, 'Central Time (US)'], CDT: ['America/Chicago', true, 'Central Time (US)'],
    ET: ['America/New_York', null, 'Eastern Time (US)'], EST: ['America/New_York', false, 'Eastern Time (US)'], EDT: ['America/New_York', true, 'Eastern Time (US)'],
    AKST: ['America/Anchorage', false, 'Alaska Time'], AKDT: ['America/Anchorage', true, 'Alaska Time'],
    HST: ['Pacific/Honolulu', null, 'Hawaii Time'],
    UTC: ['UTC', null, 'UTC'], GMT: ['UTC', null, 'GMT / UTC'], Z: ['UTC', null, 'UTC'],
    BST: ['Europe/London', true, 'UK time (British Summer Time)'], WET: ['Europe/Lisbon', false, 'Western European Time'], WEST: ['Europe/Lisbon', true, 'Western European Time'],
    CET: ['Europe/Berlin', false, 'Central European Time'], CEST: ['Europe/Berlin', true, 'Central European Time'],
    EET: ['Europe/Athens', false, 'Eastern European Time'], EEST: ['Europe/Athens', true, 'Eastern European Time'],
    MSK: ['Europe/Moscow', null, 'Moscow Time'], TRT: ['Europe/Istanbul', null, 'Türkiye Time'],
    IST: ['Asia/Kolkata', null, 'India Standard Time'], PKT: ['Asia/Karachi', null, 'Pakistan Time'],
    NPT: ['Asia/Kathmandu', null, 'Nepal Time'], GST: ['Asia/Dubai', null, 'Gulf Standard Time'],
    SGT: ['Asia/Singapore', null, 'Singapore Time'], MYT: ['Asia/Kuala_Lumpur', null, 'Malaysia Time'],
    ICT: ['Asia/Bangkok', null, 'Indochina Time'], WIB: ['Asia/Jakarta', null, 'Western Indonesia Time'],
    PHT: ['Asia/Manila', null, 'Philippine Time'], HKT: ['Asia/Hong_Kong', null, 'Hong Kong Time'],
    JST: ['Asia/Tokyo', null, 'Japan Time'], KST: ['Asia/Seoul', null, 'Korea Time'],
    AEST: ['Australia/Sydney', false, 'Australian Eastern Time'], AEDT: ['Australia/Sydney', true, 'Australian Eastern Time'], AET: ['Australia/Sydney', null, 'Australian Eastern Time'],
    ACST: ['Australia/Adelaide', false, 'Australian Central Time'], ACDT: ['Australia/Adelaide', true, 'Australian Central Time'],
    AWST: ['Australia/Perth', null, 'Australian Western Time'],
    NZST: ['Pacific/Auckland', false, 'New Zealand Time'], NZDT: ['Pacific/Auckland', true, 'New Zealand Time'],
    BRT: ['America/Sao_Paulo', null, 'Brasília Time'], ART: ['America/Argentina/Buenos_Aires', null, 'Argentina Time'],
    SAST: ['Africa/Johannesburg', null, 'South Africa Time'], WAT: ['Africa/Lagos', null, 'West Africa Time'],
    EAT: ['Africa/Nairobi', null, 'East Africa Time'], CAT: ['Africa/Maputo', null, 'Central Africa Time'],
  };
  // Abbreviations that are also English words — only matched when written in CAPITALS.
  const WORDLIKE = new Set(['PT', 'MT', 'CT', 'ET', 'Z', 'ART', 'CAT', 'EAT', 'WAT', 'WEST', 'GST', 'HST', 'ICT', 'MYT']);

  const AMBIGUOUS = {
    CST: { US: ['America/Chicago', 'Central Time (US)'], CN: ['Asia/Shanghai', 'China Standard Time'] },
    IST: { IN: ['Asia/Kolkata', 'India Standard Time'], IL: ['Asia/Jerusalem', 'Israel Time'], IE: ['Europe/Dublin', 'Irish Time'] },
  };

  const REGION_WORDS = {
    pacific: 'PT', eastern: 'ET', central: 'CT', mountain: 'MT', india: 'IST', indian: 'IST',
    uk: 'UK', british: 'UK', japan: 'JST', singapore: 'SGT', gulf: 'GST', alaska: 'AKST', hawaii: 'HST',
  };

  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // ---------- Time zone maths ----------
  const dtfCache = new Map();
  function dtf(tz) {
    let f = dtfCache.get(tz);
    if (!f) {
      f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short' });
      dtfCache.set(tz, f);
    }
    return f;
  }
  /** Wall-clock parts of instant `ms` in zone `z` (z = IANA string or {offset: minutes}). */
  function partsIn(ms, z) {
    if (z && typeof z === 'object') {
      const d = new Date(ms + z.offset * 60000);
      return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes(), wd: d.getUTCDay() };
    }
    const o = {};
    for (const p of dtf(z).formatToParts(new Date(ms))) o[p.type] = p.value;
    return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, min: +o.minute, wd: WEEKDAYS.indexOf(o.weekday.toLowerCase().slice(0, 3)) };
  }
  /** Offset of zone at instant, in minutes east of UTC. */
  function offsetAt(ms, z) {
    if (z && typeof z === 'object') return z.offset;
    const p = partsIn(ms, z);
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
    return Math.round((asUtc - Math.floor(ms / 60000) * 60000) / 60000);
  }
  /** Instant (ms) for a wall-clock time in a zone. Handles DST gaps/overlaps sensibly. */
  function wallToUtc(y, m, d, h, min, z) {
    const guess = Date.UTC(y, m - 1, d, h, min);
    if (z && typeof z === 'object') return guess - z.offset * 60000;
    let t = guess - offsetAt(guess, z) * 60000;
    const o2 = offsetAt(t, z);
    t = guess - o2 * 60000;
    return t;
  }
  function isDst(ms, tz) {
    if (typeof tz !== 'string' || tz === 'UTC') return false;
    const y = partsIn(ms, tz).y;
    const jan = offsetAt(Date.UTC(y, 0, 15), tz), jul = offsetAt(Date.UTC(y, 6, 15), tz);
    if (jan === jul) return false;
    return offsetAt(ms, tz) === Math.max(jan, jul);
  }
  function addDays(y, m, d, n) {
    const t = new Date(Date.UTC(y, m - 1, d + n));
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
  }
  const dayNum = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 864e5);

  function fmtOffset(mins) {
    const s = mins < 0 ? '−' : '+';
    const a = Math.abs(mins), h = Math.floor(a / 60), mm = a % 60;
    return `UTC${s}${h}${mm ? ':' + String(mm).padStart(2, '0') : ''}`;
  }
  function fmtDiff(mins) {
    if (mins === 0) return 'same time';
    const s = mins < 0 ? '−' : '+';
    const a = Math.abs(mins), h = Math.floor(a / 60), mm = a % 60;
    return `${s}${h ? h + 'h' : ''}${mm ? (h ? ' ' : '') + mm + 'm' : ''}`;
  }

  const SHORT_FIX = { 'Asia/Kolkata': 'IST', 'Asia/Dubai': 'GST', 'Asia/Singapore': 'SGT', 'Asia/Tokyo': 'JST', 'Asia/Seoul': 'KST', 'Asia/Hong_Kong': 'HKT', 'Asia/Karachi': 'PKT', 'Asia/Kathmandu': 'NPT', 'Asia/Manila': 'PHT', 'Asia/Jakarta': 'WIB', 'Asia/Bangkok': 'ICT', 'Asia/Shanghai': 'CST', 'Asia/Taipei': 'CST', 'Asia/Dhaka': 'BST', 'Europe/Moscow': 'MSK', 'Africa/Johannesburg': 'SAST', 'Africa/Nairobi': 'EAT', 'Africa/Lagos': 'WAT', 'UTC': 'UTC' };
  /** Short zone label at an instant, e.g. "PST", "EDT", "IST", "CET", "GMT+4". */
  function abbrAt(ms, z) {
    if (z && typeof z === 'object') return fmtOffset(z.offset);
    z = canonical(z);
    if (SHORT_FIX[z]) return SHORT_FIX[z];
    const dst = isDst(ms, z);
    if (z === 'Europe/London') return dst ? 'BST' : 'GMT';
    if (z === 'Europe/Dublin') return dst ? 'IST' : 'GMT';
    for (const loc of ['en-US', 'en-GB', 'en-AU', 'en-NZ']) {
      try {
        const v = new Intl.DateTimeFormat(loc, { timeZone: z, timeZoneName: 'short' }).formatToParts(new Date(ms)).find(p => p.type === 'timeZoneName').value;
        if (!/^(GMT|UTC)[+−-]/.test(v)) return v;
      } catch (e) { /* ignore */ }
    }
    return fmtOffset(offsetAt(ms, z));
  }

  function fmtTime(ms, z, h24) {
    const p = partsIn(ms, z);
    if (h24) return `${String(p.h).padStart(2, '0')}:${String(p.min).padStart(2, '0')}`;
    const h12 = p.h % 12 || 12;
    return `${h12}:${String(p.min).padStart(2, '0')} ${p.h < 12 ? 'AM' : 'PM'}`;
  }
  const MON_LABEL = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WD_LABEL = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function fmtDate(ms, z) {
    const p = partsIn(ms, z);
    return `${WD_LABEL[p.wd]} ${p.d} ${MON_LABEL[p.m - 1]}`;
  }

  function validTz(tz) {
    try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch (e) { return false; }
  }
  function cityName(tz) {
    tz = canonical(tz);
    if (tz === 'Asia/Kolkata') return 'India';
    const c = CITIES.find(c => c[1] === tz);
    if (c) return c[0];
    if (tz === 'UTC') return 'UTC';
    return tz.split('/').pop().replace(/_/g, ' ');
  }

  // ---------- Parsing ----------
  const ABBR_KEYS = Object.keys(ABBR).sort((a, b) => b.length - a.length);
  const ABBR_RE = new RegExp(`(?<![A-Za-z])(${ABBR_KEYS.map(esc).join('|')})(?![A-Za-z])`, 'gi');
  const OFFSET_RE = /(?<![A-Za-z])(?:UTC|GMT)\s*([+\-−])\s*(\d{1,2})(?::?([0-5]\d))?(?!\d)/gi;
  const CITY_KEYS = CITIES.map(c => c[0]).filter(n => !CITY_TEXT_SKIP.has(n)).sort((a, b) => b.length - a.length);
  const CITY_RE = new RegExp(`(?<![\\p{L}])(${CITY_KEYS.map(esc).join('|')})(?![\\p{L}])(\\s+time)?`, 'giu');
  const REGION_RE = new RegExp(`(?<![A-Za-z])(${Object.keys(REGION_WORDS).join('|')})(\\s+(?:standard|daylight|summer))?(\\s+time)?(?![A-Za-z])`, 'gi');

  // One time token: 3pm, 3:30 p.m., 10.30am, 14:00, 14h00, 1400 hrs, noon, midnight
  const TIME_RE = /(?<![\d:.])(?:(\d{1,2})(?:[:.]([0-5]\d))?\s*([ap])\.?\s?m\.?(?![a-z])|([01]?\d|2[0-3])[:h]([0-5]\d)(?![\d])(?:\s*(?:hrs|hours|h)(?![a-z]))?|([01]\d|2[0-3])([0-5]\d)\s*(?:hrs|hours|h)(?![a-z])|(noon|midday|midnight))/gi;
  const RANGE_SEP = /^\s*(?:-|–|—|to|till|until|through|thru)\s*$/i;
  const BARE_BEFORE = /(?<![\d:.])(\d{1,2})(?:[:.]([0-5]\d))?\s*(?:-|–|—|to|till|until)\s*$/i;

  function findZones(text, opts) {
    const out = [];
    let m;
    OFFSET_RE.lastIndex = 0;
    while ((m = OFFSET_RE.exec(text))) {
      const sign = m[1] === '+' ? 1 : -1;
      const h = +m[2], mm = +(m[3] || 0);
      if (h > 14) continue;
      const offset = sign * (h * 60 + mm);
      out.push({ i: m.index, end: m.index + m[0].length, zone: { offset }, label: fmtOffset(offset), strong: true });
    }
    ABBR_RE.lastIndex = 0;
    while ((m = ABBR_RE.exec(text))) {
      const raw = m[1], key = raw.toUpperCase();
      if (raw !== key && (WORDLIKE.has(key) || key.length < 3)) continue;
      if (out.some(z => m.index >= z.i && m.index < z.end)) continue; // part of "UTC+5:30"
      if (key === 'Z' && !/\d$/.test(text.slice(0, m.index))) continue; // only "14:00Z"
      let [tz, dst, name] = ABBR[key];
      if (AMBIGUOUS[key]) {
        const pick = AMBIGUOUS[key][key === 'CST' ? opts.cst : opts.ist] || Object.values(AMBIGUOUS[key])[0];
        [tz, name] = pick;
        if (key === 'CST' && opts.cst === 'CN') dst = null;
        if (key === 'IST' && opts.ist === 'IE') dst = true;
      }
      out.push({ i: m.index, end: m.index + raw.length, zone: tz, abbr: key, dst, label: name, strong: true });
    }
    CITY_RE.lastIndex = 0;
    while ((m = CITY_RE.exec(text))) {
      if (out.some(z => m.index < z.end && m.index + m[0].length > z.i)) continue;
      const c = CITIES.find(c => c[0].toLowerCase() === m[1].toLowerCase());
      out.push({ i: m.index, end: m.index + m[0].length, zone: c[1], label: `${c[0]} time`, strong: true, city: c[0] });
    }
    REGION_RE.lastIndex = 0;
    while ((m = REGION_RE.exec(text))) {
      if (out.some(z => m.index < z.end && m.index + m[0].length > z.i)) continue;
      const w = m[1].toLowerCase();
      const hasTime = !!m[3] || !!m[2];
      let code = REGION_WORDS[w];
      let tz, name, dst = null;
      if (code === 'UK') { tz = 'Europe/London'; name = 'UK time'; }
      else {
        const a = ABBR[code];
        tz = a[0]; name = a[2];
        if (code === 'IST') { tz = 'Asia/Kolkata'; name = 'India Standard Time'; }
        if (m[2]) dst = /daylight|summer/i.test(m[2]) ? true : (code === 'IST' ? null : false);
      }
      out.push({ i: m.index, end: m.index + m[0].length, zone: tz, dst, label: name, strong: hasTime, region: true });
    }
    return out.sort((a, b) => a.i - b.i);
  }

  function findTimes(text) {
    const toks = [];
    let m;
    TIME_RE.lastIndex = 0;
    while ((m = TIME_RE.exec(text))) {
      let h, min = 0, mer = null;
      if (m[1] !== undefined) { h = +m[1]; min = +(m[2] || 0); mer = m[3].toLowerCase(); if (h < 1 || h > 12) { if (h === 0 || h > 12) mer = null; if (h > 23) continue; } }
      else if (m[4] !== undefined) { h = +m[4]; min = +m[5]; }
      else if (m[6] !== undefined) { h = +m[6]; min = +m[7]; }
      else { const w = m[8].toLowerCase(); h = w === 'midnight' ? 0 : 12; mer = 'x'; }
      toks.push({ i: m.index, end: m.index + m[0].length, h, min, mer, raw: m[0] });
    }
    // Merge ranges "9:00 – 11:00" and "9–11am"
    const items = [];
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k], next = toks[k + 1];
      if (next && RANGE_SEP.test(text.slice(t.end, next.i))) {
        items.push(makeRange(t, next));
        k++;
        continue;
      }
      const prevEnd = items.length ? items[items.length - 1].end : 0;
      const before = text.slice(Math.max(prevEnd, t.i - 12), t.i);
      const bm = t.mer && t.mer !== 'x' ? BARE_BEFORE.exec(before) : null;
      if (bm && +bm[1] >= 1 && +bm[1] <= 12) {
        const s = { i: t.i - before.length + bm.index, end: t.i, h: +bm[1], min: +(bm[2] || 0), mer: null };
        items.push(makeRange(s, t));
        continue;
      }
      items.push({ i: t.i, end: t.end, start: to24(t), raw: text.slice(t.i, t.end) });
    }
    return items;

    function makeRange(a, b) {
      const end = to24(b);
      let startTok = a;
      if (!a.mer && b.mer && b.mer !== 'x' && a.h <= 12) {
        startTok = Object.assign({}, a, { mer: b.mer });
        let s = to24(startTok);
        // "11–1pm" → 11am–1pm
        if (s.h * 60 + s.min > end.h * 60 + end.min && b.mer === 'p') s = to24(Object.assign({}, a, { mer: 'a' }));
        return { i: a.i, end: b.end, start: s, finish: end, raw: text.slice(a.i, b.end) };
      }
      return { i: a.i, end: b.end, start: to24(startTok), finish: end, raw: text.slice(a.i, b.end) };
    }
  }
  function to24(t) {
    let h = t.h;
    if (t.mer === 'p' && h < 12) h += 12;
    if (t.mer === 'a' && h === 12) h = 0;
    return { h, min: t.min };
  }

  const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
  const DATE_RES = [
    [/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/, m => ({ y: +m[1], m: +m[2], d: +m[3], explicitYear: true })],
    [new RegExp(`(?<![a-z])${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)(?:,?\\s+(\\d{4}))?`, 'i'), m => ({ m: monthIdx(m[1]), d: +m[2], y: m[3] ? +m[3] : null })],
    [new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}(?![a-z])(?:,?\\s+(\\d{4}))?`, 'i'), m => ({ m: monthIdx(m[2]), d: +m[1], y: m[3] ? +m[3] : null })],
  ];
  function monthIdx(s) { return MONTHS.indexOf(s.toLowerCase().slice(0, 3)) + 1; }
  const WEEKDAY_RE = /(?<![a-z])(sun|mon|tue|wed|thu|fri|sat)(?:day|s|sday|nesday|rsday|urday)?\.?(?![a-z])/i;
  const REL_RE = /(?<![a-z])(today|tonight|tomorrow|tmrw|tmr|yesterday)(?![a-z])/i;

  /** Returns a date {y,m,d} (in the source zone) or null, plus a description. */
  function findDate(text, today) {
    for (const [re, fn] of DATE_RES) {
      const m = re.exec(text);
      if (m) {
        const r = fn(m);
        if (!r.m || r.d < 1 || r.d > 31) continue;
        if (!r.y) {
          r.y = today.y;
          // A date without a year that is > 2 months in the past most likely means next year.
          if (dayNum(r.y, r.m, r.d) < dayNum(today.y, today.m, today.d) - 60) r.y++;
        }
        return { y: r.y, m: r.m, d: r.d, how: 'date' };
      }
    }
    const rel = REL_RE.exec(text);
    if (rel) {
      const w = rel[1].toLowerCase();
      const n = w === 'yesterday' ? -1 : (w === 'today' || w === 'tonight') ? 0 : 1;
      return Object.assign(addDays(today.y, today.m, today.d, n), { how: w });
    }
    const wd = WEEKDAY_RE.exec(text);
    if (wd) {
      const target = WEEKDAYS.indexOf(wd[1].toLowerCase());
      let n = (target - today.wd + 7) % 7;
      if (/next\s+$/i.test(text.slice(0, wd.index)) && n === 0) n = 7;
      return Object.assign(addDays(today.y, today.m, today.d, n), { how: 'weekday' });
    }
    return null;
  }

  /**
   * Parse free text and convert every time in it.
   * opts: { home: 'Asia/Kolkata', cst: 'US'|'CN', ist: 'IN'|'IL'|'IE', now: ms }
   * Returns { items: [...], notes: [...], error?: string }
   */
  function parse(text, opts) {
    opts = Object.assign({ home: localZone(), cst: 'US', ist: 'IN', now: Date.now() }, opts || {});
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 500);
    const res = { items: [], notes: [] };
    if (!text) { res.error = 'empty'; return res; }
    const zones = findZones(text, opts);
    // Ignore "times" that are really part of an offset such as "UTC+5:30".
    const times = findTimes(text).filter(t => !zones.some(z => z.zone && typeof z.zone === 'object' && t.i >= z.i && t.i < z.end));
    if (!times.length) {
      res.error = 'Couldn’t find a time in that text. Try something like “3pm PST”, “14:00 UTC” or “10:30am in London”.';
      return res;
    }
    const notes = new Set();
    for (const t of times.slice(0, 6)) {
      // Zone: the closest one written right after the time, else right before, else any strong zone in the text.
      let z = zones.find(z => z.i >= t.end && z.i - t.end <= 30 && !/[;\n|]/.test(text.slice(t.end, z.i)) && (z.strong || z.i - t.end <= 3));
      if (!z) z = [...zones].reverse().find(z => z.end <= t.i && t.i - z.end <= 20 && z.strong);
      if (!z) z = zones.find(z => z.strong);
      let zone, label, assumed = false;
      if (z) { zone = z.zone; label = z.label; }
      else { zone = opts.home; label = 'your time'; assumed = true; }

      const todayInZone = partsIn(opts.now, zone);
      const date = findDate(text, todayInZone);
      const base = date || todayInZone;
      const startMs = wallToUtc(base.y, base.m, base.d, t.start.h, t.start.min, zone);
      let endMs = null;
      if (t.finish) {
        endMs = wallToUtc(base.y, base.m, base.d, t.finish.h, t.finish.min, zone);
        if (endMs <= startMs) endMs += 864e5;
      }
      // Wall-time check (DST gap, e.g. 2:30am on spring-forward day)
      const back = partsIn(startMs, zone);
      if (back.h !== t.start.h || back.min !== t.start.min) notes.add('That time is skipped by a daylight-saving change in that zone — shown as the nearest real time.');

      if (z && z.abbr && z.dst !== null && z.dst !== undefined && typeof zone === 'string') {
        const actual = isDst(startMs, zone);
        if (actual !== z.dst) {
          const realAbbr = abbrAt(startMs, zone);
          notes.add(`“${z.abbr}” was written, but on that date ${label} is actually ${realAbbr}. Converted as ${realAbbr} (what people almost always mean).`);
        }
      }
      if (z && z.abbr === 'IST' && opts.ist === 'IN') notes.add('IST is read as India Standard Time. (Israel or Irish time? Change it in Settings.)');
      if (z && z.abbr === 'CST' && opts.cst === 'US') notes.add('CST is read as US Central Time. (China Standard Time? Change it in Settings.)');
      if (z && z.abbr === 'BST') notes.add('BST is read as British Summer Time.');
      if (assumed) notes.add('No time zone in the text, so it’s treated as your own time.');
      if (!date) notes.add('No date given, so today’s date (in that zone) is used.');

      res.items.push({
        raw: t.raw, start: startMs, end: endMs, zone, assumed,
        sourceLabel: label, sourceAbbr: z && z.abbr === 'GMT' ? 'GMT' : abbrAt(startMs, zone),
        sourceDate: { y: base.y, m: base.m, d: base.d },
        dateHow: date ? date.how : 'assumed-today',
      });
    }
    res.notes = [...notes];
    return res;
  }

  // Old IANA names some systems still report → current names.
  const LEGACY = { 'Asia/Calcutta': 'Asia/Kolkata', 'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Asia/Rangoon': 'Asia/Yangon', 'Europe/Kiev': 'Europe/Kyiv', 'America/Buenos_Aires': 'America/Argentina/Buenos_Aires', 'Asia/Dacca': 'Asia/Dhaka', 'Asia/Thimbu': 'Asia/Thimphu', 'Etc/UTC': 'UTC', 'Etc/GMT': 'UTC', 'GMT': 'UTC', 'Etc/Universal': 'UTC', 'Universal': 'UTC', 'Zulu': 'UTC', 'US/Pacific': 'America/Los_Angeles', 'US/Eastern': 'America/New_York', 'US/Central': 'America/Chicago', 'US/Mountain': 'America/Denver' };
  function canonical(tz) { return LEGACY[tz] || tz; }
  function localZone() {
    try { return canonical(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'); } catch (e) { return 'UTC'; }
  }

  /** Describe an instant in a target zone, relative to a reference date (to flag "next day"). */
  function describe(ms, z, h24, refDate) {
    const p = partsIn(ms, z);
    let dayShift = 0;
    if (refDate) dayShift = dayNum(p.y, p.m, p.d) - dayNum(refDate.y, refDate.m, refDate.d);
    return { time: fmtTime(ms, z, h24), date: fmtDate(ms, z), abbr: abbrAt(ms, z), hour: p.h + p.min / 60, dayShift, parts: p };
  }

  /** All IANA zones the browser knows (for "Add a clock"). */
  function allZones() {
    try { if (Intl.supportedValuesOf) return Intl.supportedValuesOf('timeZone'); } catch (e) { /* ignore */ }
    return [...new Set(CITIES.map(c => c[1]))].sort();
  }

  /** Search cities + zones + abbreviations for the "Add a clock" box. */
  function searchPlaces(q, limit) {
    q = String(q || '').trim().toLowerCase();
    if (!q) return [];
    const out = [], seen = new Set();
    const push = (label, tz, sub) => { const k = label + '|' + tz; if (!seen.has(k) && validTz(tz)) { seen.add(k); out.push({ label, tz, sub }); } };
    for (const c of CITIES) if (c[0].toLowerCase().startsWith(q) || c[2].toLowerCase().startsWith(q)) push(c[0], c[1], c[2]);
    const up = q.toUpperCase();
    if (ABBR[up] && up !== 'Z') push(ABBR[up][2], ABBR[up][0], up);
    for (const c of CITIES) if (!c[0].toLowerCase().startsWith(q) && c[0].toLowerCase().includes(q)) push(c[0], c[1], c[2]);
    for (const tz of allZones()) if (tz.toLowerCase().replace(/_/g, ' ').includes(q)) push(cityName(tz), tz, tz);
    return out.slice(0, limit || 8);
  }

  root.Hourbridge = {
    version: '1.0.0', parse, describe, partsIn, offsetAt, wallToUtc, abbrAt, fmtTime, fmtDate, fmtOffset, fmtDiff,
    isDst, localZone, canonical, cityName, validTz, allZones, searchPlaces, CITIES, ABBR, dayNum,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
