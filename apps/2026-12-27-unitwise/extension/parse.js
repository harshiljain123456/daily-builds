/* Unitwise parser: turns text like "Whole wheat atta 5 kg ₹245 MRP ₹290" or "12 x 70 g (840 g) Rs. 168"
 * into a price, a total quantity and a price per kg / litre / piece. Pure functions, no network, no DOM.
 * Shared by the extension (chip, page badges, popup) and the landing page demo. */
(function (root) {
  'use strict';
  if (root.Unitwise) return;

  // ---------- units ----------
  // dim: m = mass (base gram), v = volume (base millilitre), c = count (base piece)
  const UNIT_DEFS = [
    ['m', 0.001, ['mg', 'mgs', 'milligram', 'milligrams']],
    ['m', 1, ['g', 'gm', 'gms', 'gr', 'grm', 'grms', 'gram', 'grams', 'gramme', 'grammes']],
    ['m', 1000, ['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms', 'kilogramme']],
    ['m', 28.3495, ['oz', 'ounce', 'ounces']],
    ['m', 453.592, ['lb', 'lbs', 'pound', 'pounds']],
    ['v', 1, ['ml', 'mls', 'millilitre', 'millilitres', 'milliliter', 'milliliters']],
    ['v', 10, ['cl']],
    ['v', 1000, ['l', 'ltr', 'ltrs', 'lt', 'litre', 'litres', 'liter', 'liters']],
    ['v', 29.5735, ['fl oz', 'fl. oz', 'fl.oz', 'floz']],
    ['c', 1, ['pc', 'pcs', 'piece', 'pieces', 'nos', 'units', 'unit', 'count', 'ct', 'tablet', 'tablets', 'tabs',
      'capsule', 'capsules', 'caps', 'softgels', 'sheet', 'sheets', 'roll', 'rolls', 'pod', 'pods', 'tea bags', 'teabags',
      'bags', 'sachet', 'sachets', 'wipe', 'wipes', 'pair', 'pairs', 'egg', 'eggs', 'diapers', 'nappies', 'pads', 'bars',
      'cans', 'bottles', 'packets', 'pouches', 'servings', 'tissues', 'napkins']],
  ];
  const UNITS = {};
  const COUNT_NOUN = { pc: 'piece', pcs: 'piece', piece: 'piece', pieces: 'piece', nos: 'piece', units: 'piece', unit: 'piece',
    count: 'piece', ct: 'piece', tablet: 'tablet', tablets: 'tablet', tabs: 'tablet', capsule: 'capsule', capsules: 'capsule',
    caps: 'capsule', softgels: 'capsule', sheet: 'sheet', sheets: 'sheet', roll: 'roll', rolls: 'roll', pod: 'pod', pods: 'pod',
    'tea bags': 'bag', teabags: 'bag', bags: 'bag', sachet: 'sachet', sachets: 'sachet', wipe: 'wipe', wipes: 'wipe',
    pair: 'pair', pairs: 'pair', egg: 'egg', eggs: 'egg', diapers: 'diaper', nappies: 'nappy', pads: 'pad', bars: 'bar',
    cans: 'can', bottles: 'bottle', packets: 'packet', pouches: 'pouch', servings: 'serving', tissues: 'tissue', napkins: 'napkin' };
  for (const [dim, f, names] of UNIT_DEFS) for (const n of names) UNITS[n] = { dim, f };
  const unitAlt = Object.keys(UNITS).sort((a, b) => b.length - a.length)
    .map(u => u.replace(/[.]/g, '\\.').replace(/ /g, '\\s?')).join('|');
  const NUM = '(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:[.,]\\d+)?|\\.\\d+)';
  const SIZE_SRC = NUM + '\\s?-?\\s?(' + unitAlt + ")(?![a-z])";
  // "30's" / "30 s" (medicine strips, tea bags) = 30 pieces
  const APOS_SRC = "(\\d{1,4})\\s?['’]s(?![a-z])";

  function num(s) {
    s = String(s);
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return parseFloat(s.replace(/,/g, ''));
    if (/^\d+,\d{1,2}$/.test(s)) return parseFloat(s.replace(',', '.')); // European decimal comma: 2,5 kg
    return parseFloat(s.replace(/,/g, ''));
  }
  function unitOf(u) {
    const k = String(u).toLowerCase().replace(/\s+/g, ' ').replace(/\.(?=\s?oz)/, '. ');
    return UNITS[k] || UNITS[k.replace(/\s/g, '')] || UNITS[k.replace(/\. /, '.')] || UNITS[k.replace('. ', ' ')] || null;
  }

  // ---------- money ----------
  const CUR = [
    { code: 'INR', sym: '₹', re: '₹|rs\\.?|inr|rupees?' },
    { code: 'USD', sym: '$', re: 'us\\$|usd|\\$' },
    { code: 'EUR', sym: '€', re: '€|eur' },
    { code: 'GBP', sym: '£', re: '£|gbp' },
    { code: 'AED', sym: 'AED ', re: 'aed|dhs?' },
  ];
  const CUR_ALT = CUR.map(c => c.re).join('|');
  const MONEY_NUM = '(\\d{1,3}(?:,\\d{2,3})+(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?|\\d+,\\d{2}(?!\\d))';
  const PRICE_BEFORE = new RegExp('(' + CUR_ALT + ')\\s?' + MONEY_NUM, 'gi');
  const PRICE_AFTER = new RegExp('(?<![\\d.,])' + MONEY_NUM + '\\s?(/-|₹|€|£|inr|rs\\.?|rupees|usd|eur|gbp|aed)(?![a-z])', 'gi');

  function curFrom(tok) {
    const t = String(tok).toLowerCase();
    if (t === '/-') return CUR[0];
    for (const c of CUR) if (new RegExp('^(?:' + c.re + ')$', 'i').test(t)) return c;
    return CUR[0];
  }
  function moneyNum(s) {
    s = String(s);
    if (/^\d+,\d{2}$/.test(s)) return parseFloat(s.replace(',', '.'));
    return parseFloat(s.replace(/,/g, ''));
  }

  function findPrices(text) {
    const out = [];
    const push = (m, curTok, numStr) => {
      const value = moneyNum(numStr);
      if (!(value > 0) || value > 1e8) return;
      const start = m.index, end = m.index + m[0].length;
      if (out.some(p => start < p.end && end > p.start)) return;
      const before = text.slice(Math.max(0, start - 28), start).toLowerCase();
      const after = text.slice(end, end + 22).toLowerCase();
      const cur = curFrom(curTok);
      const p = { value, cur: cur.code, sym: cur.sym, start, end, raw: m[0].trim(), kind: 'price' };
      if (/m\.?\s?r\.?\s?p\.?[^\d₹]{0,14}$|list price[^\d]{0,6}$|was[:\s]*$|original[^\d]{0,8}$|m\.r\.p/.test(before) && !/\boffer|deal price|sale price|you pay|now[:\s]*$/.test(before.slice(-12))) p.kind = 'mrp';
      if (/(save|saving|off on|discount|cashback|coupon|up ?to|extra|flat|get|worth|delivery|shipping|fee|emi|from)[^\d₹$€£]{0,10}$/.test(before)) p.kind = 'other';
      if (/^\s?(off|discount|cashback|saved|less)\b/.test(after)) p.kind = 'other';
      if (/^\s?(\/|per)\s?(month|mo|m\b|year|yr|week)|^\s?(p\.?m\.?|a month)\b|^\s?x\s?\d+\s?(months|m\b)/.test(after)) p.kind = 'other';
      // site's own unit price like "(₹49/100 g)" or "₹4.90 per kg": not the pack price
      if (new RegExp('^\\s?(/|per\\b)\\s?(\\d+(?:\\.\\d+)?\\s?)?(' + unitAlt + ')(?![a-z])', 'i').test(after)) p.kind = 'unit';
      out.push(p);
    };
    let m;
    PRICE_BEFORE.lastIndex = 0;
    while ((m = PRICE_BEFORE.exec(text))) {
      // "Rs 5 kg"-style false positives: a currency word followed by a size isn't a price
      const tail = text.slice(m.index + m[0].length, m.index + m[0].length + 6);
      if (new RegExp('^\\s?-?\\s?(' + unitAlt + ')(?![a-z])', 'i').test(tail) && !/^\s?\/-/.test(tail)) continue;
      push(m, m[1], m[2]);
    }
    PRICE_AFTER.lastIndex = 0;
    while ((m = PRICE_AFTER.exec(text))) push(m, m[2], m[1]);
    return out.sort((a, b) => a.start - b.start);
  }

  function pickPrice(prices) {
    const real = prices.filter(p => p.kind === 'price');
    const mrp = prices.filter(p => p.kind === 'mrp');
    const pool = real.length ? real : mrp;
    if (!pool.length) return null;
    // Sale price is the lowest real price shown; strikethrough "was" prices are higher.
    const best = pool.reduce((a, b) => (b.value < a.value ? b : a));
    const distinct = [...new Set(pool.map(p => p.value))];
    return { best, usedMrp: !real.length, ignoredMrp: real.length ? mrp : [], distinct, others: distinct.filter(v => v !== best.value) };
  }

  // ---------- sizes ----------
  function findSizes(text, prices) {
    const toks = [];
    const inPrice = i => prices.some(p => i >= p.start && i < p.end);
    const re = new RegExp(SIZE_SRC, 'gi');
    let m;
    while ((m = re.exec(text))) {
      const start = m.index, end = start + m[0].length;
      if (inPrice(start)) continue;
      const raw = m[0];
      const unitTok = m[2];
      // "5G", "4G" network labels, "2L" isn't that ambiguous so keep it
      if (/^[2-6]G$/.test(raw.replace(/\s/g, '')) && /^G$/.test(unitTok)) continue;
      const u = unitOf(unitTok);
      if (!u) continue;
      const before = text.slice(Math.max(0, start - 6), start).toLowerCase();
      const isPerUnit = /(\/|\bper)\s?$/.test(before); // "/100 g", "per kg"
      const n = num(m[1]);
      if (!(n > 0)) continue;
      toks.push({ start, end, n, unit: unitTok.toLowerCase().replace(/\s+/g, ' '), dim: u.dim, base: n * u.f, perUnit: isPerUnit,
        noun: u.dim === 'c' ? (COUNT_NOUN[unitTok.toLowerCase().replace(/\s+/g, ' ')] || 'piece') : null, raw });
    }
    const re2 = new RegExp(APOS_SRC, 'gi');
    while ((m = re2.exec(text))) {
      if (toks.some(t => m.index < t.end && m.index + m[0].length > t.start)) continue;
      const n = parseInt(m[1], 10);
      if (n > 0) toks.push({ start: m.index, end: m.index + m[0].length, n, unit: "'s", dim: 'c', base: n, perUnit: false, noun: 'piece', raw: m[0] });
    }
    return toks.sort((a, b) => a.start - b.start);
  }

  function fmtQty(dim, base, noun) {
    const r = v => (Math.round(v * 100) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
    if (dim === 'm') return base >= 1000 ? r(base / 1000) + ' kg' : base < 1 ? r(base * 1000) + ' mg' : r(base) + ' g';
    if (dim === 'v') return base >= 1000 ? r(base / 1000) + ' L' : r(base) + ' ml';
    const nn = noun || 'piece';
    return r(base) + ' ' + (base === 1 ? nn : plural(nn));
  }
  function plural(n) { return n === 'pouch' ? 'pouches' : n === 'nappy' ? 'nappies' : n + 's'; }
  function tokLabel(t) {
    if (t.unit === "'s") return t.n + ' pieces';
    const u = /^(l|ltr|ltrs|lt|litre|litres|liter|liters)$/.test(t.unit) ? 'L' : t.unit;
    return (Math.round(t.n * 1000) / 1000) + ' ' + u;
  }

  // Decide the total quantity in the text. Returns { dim, base, noun, label, notes[], alts[] } or null.
  function pickQuantity(text, toks) {
    const lower = text.toLowerCase();
    const notes = [];
    const used = new Set();
    const cands = [];
    const sizeToks = toks.filter(t => !t.perUnit);

    // multipacks: "12 x 70 g", "3×200ml", "70 g x 12", "2 * 1 L"
    for (const t of sizeToks) {
      const before = text.slice(Math.max(0, t.start - 12), t.start);
      const after = text.slice(t.end, t.end + 12);
      let mult = null, m;
      if ((m = /(\d{1,3})\s?(?:x|×|\*)\s?$/i.exec(before))) mult = +m[1];
      else if ((m = /^\s?(?:x|×|\*)\s?(\d{1,3})(?![\d.,]*\s?-?\s?[a-z])/i.exec(after))) mult = +m[1];
      else if ((m = /^\s?(?:x|×|\*)\s?(\d{1,3})\s?(?:pack|pcs|units|nos|pieces|packs)\b/i.exec(after))) mult = +m[1];
      if (mult && mult > 0 && mult < 500) {
        used.add(t);
        cands.push({ dim: t.dim, base: t.base * mult, noun: t.noun, label: mult + ' × ' + tokLabel(t), start: t.start, sure: true });
      }
    }
    // "+ 500 g free", "plus 100 ml extra"
    const bonuses = [];
    for (const t of sizeToks) {
      if (used.has(t)) continue;
      const before = text.slice(Math.max(0, t.start - 8), t.start);
      const after = text.slice(t.end, t.end + 10).toLowerCase();
      if (/(\+|plus|&)\s?$/i.test(before) && /^\s?(free|extra)\b/.test(after) || /\bfree\s?$/i.test(before) && /\+/.test(before)) {
        used.add(t); bonuses.push(t);
      }
    }
    const rest = sizeToks.filter(t => !used.has(t));
    // drop restatements of a multipack total: "12 x 70 g (840 g)"
    const rest2 = rest.filter(t => !cands.some(c => c.dim === t.dim && Math.abs(c.base - t.base) / c.base < 0.02));

    // pack-of N
    let packN = null, m;
    const packRe = /\b(?:pack|set|combo|box|case|bundle|carton|tray)\s?(?:of|-)\s?(\d{1,3})\b|\b(\d{1,3})\s?-?\s?(?:pack|pk|pkt|packs)\b(?!\s?of)|\bpack\s?(?:size|qty)?\s?[:\-]?\s?(\d{1,3})\b/i;
    if ((m = packRe.exec(lower))) packN = +(m[1] || m[2] || m[3]);
    if (packN === 1) packN = null;

    if (!cands.length) {
      const mv = rest2.filter(t => t.dim !== 'c');
      const cnt = rest2.filter(t => t.dim === 'c');
      let primary = null;
      // medicines: "500 mg, 15 tablets" — mg is strength, the count is what you buy
      if (cnt.length && (!mv.length || mv.every(t => t.base < 5 && t.unit.startsWith('mg') || t.unit === 'mg'))) primary = cnt[0];
      else if (mv.length) primary = mv[0];
      else if (cnt.length) primary = cnt[0];

      if (primary) {
        const sameDim = rest2.filter(t => t.dim === primary.dim && t !== primary);
        const otherVals = [...new Set(sameDim.map(t => t.base))].filter(b => Math.abs(b - primary.base) / primary.base > 0.02);
        let base = primary.base, label = tokLabel(primary);
        if (packN && primary.dim !== 'c' || packN && primary.dim === 'c' && !cnt.some(t => t.base === packN)) {
          const total = base * packN;
          const stated = otherVals.find(v => Math.abs(v - total) / total < 0.02);
          const each = /\beach\b|\bper (pack|pc|piece|unit)\b/.test(lower);
          // "Combo 1 kg (pack of 2)": if a larger size appears equal to N × smaller, it's confirmed. Otherwise assume per-pack size.
          if (stated) { base = total; label = packN + ' × ' + tokLabel(primary); otherVals.splice(otherVals.indexOf(stated), 1); }
          else if (!/\btotal\b|\bnet\s?(wt|weight|qty|quantity|vol)/.test(lower)) {
            base = total; label = packN + ' × ' + tokLabel(primary);
            if (!each) notes.push('Read “pack of ' + packN + '” as ' + packN + ' × ' + tokLabel(primary) + ' = ' + fmtQty(primary.dim, total, primary.noun) + '. If ' + tokLabel(primary) + ' is already the total, change it.');
          }
        }
        cands.push({ dim: primary.dim, base, noun: primary.noun, label, start: primary.start, sure: true });
        if (otherVals.length) notes.push('Several sizes found (' + [tokLabel(primary)].concat(sameDim.filter(t => otherVals.includes(t.base)).map(tokLabel)).slice(0, 4).join(', ') + '). Used the first — select just one product to be sure.');
      } else if (packN) {
        cands.push({ dim: 'c', base: packN, noun: 'piece', label: 'pack of ' + packN, start: 0, sure: false });
      }
    } else if (cands.length > 1) {
      const distinct = [...new Set(cands.map(c => c.dim + c.base))];
      if (distinct.length > 1) notes.push('Several pack sizes found (' + cands.slice(0, 4).map(c => c.label).join(', ') + '). Used the first — select just one product to be sure.');
    }
    if (!cands.length) return null;
    const main = cands[0];
    for (const b of bonuses) {
      if (b.dim === main.dim) { main.base += b.base; main.label += ' + ' + tokLabel(b) + ' free'; }
    }
    if (/\b\d{1,3}\s?%\s?(extra|more|free)\b/.test(lower)) notes.push('“% extra” offers are not added. Check the pack’s net quantity.');
    // alternatives in another dimension (e.g. tea: 100 bags and 200 g)
    const alts = [];
    const seen = new Set([main.dim]);
    for (const t of rest2.concat(cands.slice(1))) {
      if (seen.has(t.dim)) continue;
      if (t.dim === 'm' && t.base < 5 && main.dim === 'c') continue; // tablet strength
      seen.add(t.dim);
      alts.push({ dim: t.dim, base: t.base, noun: t.noun, label: t.label || tokLabel(t) });
    }
    return { dim: main.dim, base: main.base, noun: main.noun, label: main.label, notes, alts };
  }

  // ---------- unit price ----------
  const DEFAULT_PREFS = { mass: 'kg', volume: 'L' };
  function unitPrice(price, dim, base, noun, prefs) {
    prefs = Object.assign({}, DEFAULT_PREFS, prefs || {});
    if (!(price > 0) || !(base > 0)) return null;
    if (dim === 'm') return prefs.mass === '100g' ? { value: price / base * 100, per: '100 g' } : { value: price / base * 1000, per: 'kg' };
    if (dim === 'v') return prefs.volume === '100ml' ? { value: price / base * 100, per: '100 ml' } : { value: price / base * 1000, per: 'L' };
    return { value: price / base, per: noun || 'piece' };
  }
  // a single comparable number per dimension (₹ per g / ml / piece) for ranking
  function rankValue(price, base) { return price / base; }

  function money(v, sym, code) {
    sym = sym == null ? '₹' : sym;
    const loc = code === 'INR' || !code ? 'en-IN' : 'en-US';
    const digits = v >= 1000 ? 0 : v >= 100 ? 1 : 2;
    let s = v.toLocaleString(loc, { minimumFractionDigits: v >= 100 ? 0 : 2, maximumFractionDigits: digits });
    if (v < 0.1 && v > 0) s = v.toLocaleString(loc, { maximumFractionDigits: 3 });
    return sym + s;
  }
  function fmtUnit(u, sym, code) { return u ? money(u.value, sym, code) + ' / ' + u.per : ''; }

  function parse(text, prefs) {
    text = String(text || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 4000);
    if (!text) return { ok: false, error: 'Nothing selected. Select a product’s name, size and price, then try again.' };
    const prices = findPrices(text);
    const pp = pickPrice(prices);
    const toks = findSizes(text, prices);
    const q = pickQuantity(text, toks);
    if (!pp && !q) return { ok: false, error: 'No price or pack size found. Select text that shows both, e.g. “Basmati rice 5 kg ₹649”.' };
    if (!pp) return { ok: false, partial: true, qty: q, error: 'Found the size (' + fmtQty(q.dim, q.base, q.noun) + ') but no price. Include the price in your selection, or type it in.' };
    if (!q) return { ok: false, partial: true, price: pp.best, error: 'Found the price (' + money(pp.best.value, pp.best.sym, pp.best.cur) + ') but no pack size like 500 g, 1 L or 6 pcs. Include it in your selection, or type it in.' };
    const notes = q.notes.slice();
    if (pp.usedMrp) notes.push('Only an MRP was shown, so the MRP was used.');
    else if (pp.ignoredMrp.length) notes.push('Used the selling price ' + money(pp.best.value, pp.best.sym, pp.best.cur) + ', not the MRP ' + money(pp.ignoredMrp[0].value, pp.ignoredMrp[0].sym, pp.ignoredMrp[0].cur) + '.');
    else if (pp.others.length) notes.push('Several prices found; used the lowest, ' + money(pp.best.value, pp.best.sym, pp.best.cur) + '.');
    const price = pp.best.value;
    const u = unitPrice(price, q.dim, q.base, q.noun, prefs);
    const alts = q.alts.map(a => ({ label: a.label, unit: unitPrice(price, a.dim, a.base, a.noun, prefs), dim: a.dim, base: a.base, noun: a.noun }));
    return {
      ok: true, price, cur: pp.best.cur, sym: pp.best.sym,
      dim: q.dim, base: q.base, noun: q.noun, qtyLabel: q.label, qtyTotal: fmtQty(q.dim, q.base, q.noun),
      unit: u, unitText: fmtUnit(u, pp.best.sym, pp.best.cur), notes, alts,
    };
  }

  // Product name guess: strip prices/sizes/noise from the selection.
  function guessName(text) {
    let t = String(text || '').split(/\n/).map(s => s.trim()).filter(s => s.length > 2 && !/^(?:₹|rs\.?|mrp|\$|€|£|\d)/i.test(s) && !/^(add|buy|save|\d+% off|off|sponsored|bestseller|deal|limited|free delivery|in stock|out of stock)/i.test(s))[0] || String(text || '');
    t = t.replace(/\s+/g, ' ').replace(new RegExp('(?:' + CUR_ALT + ')\\s?' + MONEY_NUM, 'gi'), '').replace(/\bm\.?r\.?p\.?:?/gi, '').replace(/\s{2,}/g, ' ').trim();
    if (t.length > 70) t = t.slice(0, 67).replace(/\s\S*$/, '') + '…';
    return t.replace(/^[\s,|:–-]+|[\s,|:–-]+$/g, '');
  }

  // Manual entry: price + amount + unit + packs
  function fromManual(price, amount, unit, packs, prefs) {
    const u = unitOf(unit);
    price = +price; amount = +amount; packs = +packs || 1;
    if (!u) return { ok: false, error: 'Pick a unit.' };
    if (!(price > 0)) return { ok: false, error: 'Enter the price you pay for the whole pack.' };
    if (!(amount > 0)) return { ok: false, error: 'Enter the size of one pack, e.g. 500 for 500 g.' };
    if (!(packs >= 1) || packs !== Math.floor(packs)) return { ok: false, error: 'Number of packs must be a whole number, 1 or more.' };
    const base = amount * u.f * packs;
    const noun = u.dim === 'c' ? (COUNT_NOUN[String(unit).toLowerCase()] || 'piece') : null;
    const un = unitPrice(price, u.dim, base, noun, prefs);
    return { ok: true, price, dim: u.dim, base, noun, unit: un, qtyLabel: (packs > 1 ? packs + ' × ' : '') + amount + ' ' + (unit === 'l' ? 'L' : unit), qtyTotal: fmtQty(u.dim, base, noun) };
  }

  root.Unitwise = { parse, findPrices, findSizes, unitPrice, rankValue, money, fmtUnit, fmtQty, guessName, fromManual, unitOf, CUR };
})(typeof globalThis !== 'undefined' ? globalThis : this);
