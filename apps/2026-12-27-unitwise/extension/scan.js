/* Unitwise page badges. Injected only when you click "Badge this page" in the popup (activeTab).
 * Finds product tiles that show both a price and a pack size, adds a small "₹/kg" badge next to each price,
 * colours the best value green, and opens a panel listing the cheapest per unit. Reads the page, sends nothing. */
(function () {
  'use strict';
  const U = globalThis.Unitwise, S = globalThis.UWStore;
  if (!U || !S) return;
  if (globalThis.__unitwiseScan) { globalThis.__unitwiseScan.run(); return; }

  const PRICE_RE = /(₹|rs\.?\s?\d|inr\s?\d|\$\s?\d|€\s?\d|£\s?\d|\d\s?\/-)/i;
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'SVG', 'UNITWISE-BADGE', 'UNITWISE-PANEL', 'UNITWISE-CARD']);
  let panelHost = null, prefs = { mass: 'kg', volume: 'L' };

  const BADGE_CSS = `:host{all:initial;display:inline-block;vertical-align:middle;margin:2px 4px}
    b{display:inline-block;font:800 11.5px/1.2 ui-rounded,"Segoe UI",system-ui,sans-serif;padding:3px 7px;border-radius:99px;
      background:#eef2e6;color:#14261c;border:1px solid #cfd8c3;white-space:nowrap;font-variant-numeric:tabular-nums;letter-spacing:0}
    b.best{background:#1d7a46;color:#fff;border-color:#1d7a46} b.good{background:#dff1e5;color:#135a33;border-color:#a9d8b9}
    b.dear{background:#fbe7e2;color:#8a2a17;border-color:#f0c2b6} b.flash{outline:3px solid #f2c14e;outline-offset:2px}`;
  const PANEL_CSS = `:host{all:initial}
    .p{position:fixed;right:14px;bottom:14px;z-index:2147483646;width:330px;max-width:calc(100vw - 28px);max-height:min(70vh,520px);overflow:auto;box-sizing:border-box;
      font:13px/1.45 ui-rounded,"Segoe UI",system-ui,-apple-system,Roboto,sans-serif;background:#fbfaf4;color:#14261c;border:1px solid #d9e0cf;border-radius:16px;padding:12px 14px;
      box-shadow:0 16px 40px rgba(10,30,18,.25)}
    .top{display:flex;justify-content:space-between;align-items:center}
    .brand{font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#1d7a46}
    .x{all:unset;cursor:pointer;width:26px;height:26px;display:grid;place-items:center;border-radius:8px;font-size:18px;opacity:.7}
    .x:hover,.x:focus-visible{opacity:1;background:rgba(29,122,70,.14)}
    h3{font-size:12px;margin:10px 0 4px;color:#4f6357;text-transform:uppercase;letter-spacing:.05em}
    ol{margin:0;padding:0;list-style:none}
    li button{all:unset;cursor:pointer;display:grid;grid-template-columns:1fr auto;gap:8px;width:100%;box-sizing:border-box;padding:6px 8px;border-radius:10px}
    li button:hover,li button:focus-visible{background:#eef2e6}
    .n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap} .u{font-weight:800;font-variant-numeric:tabular-nums}
    li:first-child .u{color:#1d7a46}
    .muted{color:#4f6357;font-size:12px} .row{display:flex;gap:6px;margin-top:10px}
    .btn{all:unset;cursor:pointer;font-weight:700;font-size:12px;padding:5px 10px;border-radius:99px;border:1.5px solid #d9e0cf}
    .btn:hover,.btn:focus-visible{border-color:#1d7a46}
    @media (max-width:560px){.p{right:8px;left:8px;bottom:8px;width:auto;max-height:42vh}}
    @media (prefers-color-scheme:dark){.p{background:#13201a;color:#e8f1ea;border-color:#2a3d32}.muted,h3{color:#a6bbad}li button:hover,li button:focus-visible{background:#1b2c23}.btn{border-color:#2a3d32}.brand,li:first-child .u{color:#5fd08f}}`;

  function clear() {
    document.querySelectorAll('unitwise-badge').forEach(b => b.remove());
    if (panelHost) { panelHost.remove(); panelHost = null; }
  }
  function visible(el) {
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }
  function struck(el) {
    for (let e = el, i = 0; e && i < 3; e = e.parentElement, i++) {
      if (/^(DEL|S|STRIKE)$/.test(e.tagName)) return true;
      if (getComputedStyle(e).textDecorationLine.includes('line-through')) return true;
    }
    return false;
  }

  function findTiles() {
    const scope = globalThis.__unitwiseRoot || document.body;
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || SKIP.has(p.tagName) || p.closest('unitwise-badge,unitwise-panel,unitwise-card,[contenteditable="true"]')) return NodeFilter.FILTER_REJECT;
        return PRICE_RE.test(n.nodeValue) || /^\s*\d[\d,.]*\s*$/.test(n.nodeValue) && /₹|rs|\$|€|£/i.test((p.previousSibling && p.previousSibling.textContent || '') + (p.textContent || '')) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      },
    });
    const priceEls = [];
    let n, guard = 0;
    while ((n = walker.nextNode()) && guard++ < 1500) {
      const p = n.parentElement;
      if (!priceEls.includes(p) && visible(p) && !struck(p)) priceEls.push(p);
    }
    const tiles = new Map(); // tile element -> { priceEl, result, text }
    for (const pe of priceEls) {
      let el = pe;
      for (let d = 0; d < 9 && el && el !== document.body && el !== scope.parentElement; d++, el = el.parentElement) {
        const t = el.innerText || '';
        if (t.length > 900) break;
        if (t.length < 6) continue;
        const r = U.parse(t, prefs);
        if (r.ok) {
          if (!tiles.has(el)) tiles.set(el, { el, priceEl: pe, r, text: t });
          break;
        }
      }
    }
    // keep innermost tiles only (a grid wrapper that contains several tiles isn't a product)
    const list = [...tiles.values()];
    return list.filter(a => !list.some(b => b !== a && a.el.contains(b.el)));
  }

  function badge(tile, cls) {
    const h = document.createElement('unitwise-badge');
    const sh = h.attachShadow({ mode: 'open' });
    sh.innerHTML = '<style>' + BADGE_CSS + '</style>';
    const b = document.createElement('b');
    b.className = cls;
    b.textContent = U.money(tile.r.unit.value, tile.r.sym, tile.r.cur) + '/' + tile.r.unit.per;
    b.title = 'Unitwise: ' + tile.r.unitText + ' (' + U.money(tile.r.price, tile.r.sym, tile.r.cur) + ' for ' + tile.r.qtyTotal + ')';
    sh.appendChild(b);
    h.setAttribute('role', 'note');
    h.setAttribute('aria-label', 'Price per unit ' + tile.r.unitText);
    tile.priceEl.insertAdjacentElement('afterend', h);
    tile.badge = b;
  }

  function nameOf(tile) {
    const h = tile.el.querySelector('h1,h2,h3,h4,h5,[class*="title" i],[class*="name" i],[itemprop="name"]');
    const ht = h && (h.innerText || '').trim();
    if (ht && ht.length > 3 && !PRICE_RE.test(ht)) return ht.replace(/\s+/g, ' ').slice(0, 80);
    const lines = tile.text.split('\n').map(s => s.trim()).filter(Boolean);
    const good = lines.filter(s => s.length > 3 && !PRICE_RE.test(s) && !/^(add|buy|sponsored|bestseller|\d+% off|deal|save|only \d|free delivery|get it|in stock|out of stock|limited|combo deal)/i.test(s));
    const score = s => s.length - (U.findSizes(s, []).length ? 60 : 0);
    return (good.sort((a, b) => score(b) - score(a))[0] || U.guessName(tile.text) || 'Product').slice(0, 80);
  }

  // Only compare like with like: group tiles whose names share most of their words ("whole wheat atta" vs "atta 5 kg").
  const STOP = new Set(['the', 'and', 'with', 'for', 'pack', 'packs', 'of', 'combo', 'offer', 'new', 'fresh', 'pure', 'premium', 'value', 'free', 'buy', 'get', 'each', 'set', 'pcs', 'count', 'strip', 'jar', 'pouch', 'bottle', 'box', 'family', 'mega', 'saver', 'super', 'best', 'deal', 'add', 'cart']);
  function words(name) {
    return new Set(String(name).toLowerCase().replace(/[^a-z\u0900-\u097f ]+/g, ' ').split(/\s+/).filter(w => w.length >= 3 && !STOP.has(w) && !U.unitOf(w)));
  }
  function similar(a, b) {
    if (!a.size || !b.size) return false;
    let inter = 0; a.forEach(w => { if (b.has(w)) inter++; });
    const min = Math.min(a.size, b.size);
    return inter / min >= 0.5 && inter >= Math.min(2, min);
  }
  function cluster(tiles) {
    const groups = [];
    for (const t of tiles) {
      t.name = nameOf(t); t.words = words(t.name);
      const g = groups.find(g => g.dim === t.r.dim && g.cur === t.r.cur && g.tiles.some(o => similar(o.words, t.words)));
      if (g) g.tiles.push(t); else groups.push({ dim: t.r.dim, cur: t.r.cur, tiles: [t] });
    }
    groups.forEach(g => {
      g.tiles.sort((a, b) => U.rankValue(a.r.price, a.r.base) - U.rankValue(b.r.price, b.r.base));
      if (g.tiles.length > 1) {
        const common = [...g.tiles[0].words].filter(w => g.tiles.every(t => t.words.has(w)));
        const order = g.tiles[0].name.toLowerCase().replace(/[^a-z\u0900-\u097f ]+/g, ' ').split(/\s+/);
        common.sort((x, y) => order.indexOf(x) - order.indexOf(y));
        g.title = common.slice(0, 4).join(' ');
      }
    });
    return groups;
  }

  function run() {
    clear();
    const tiles = findTiles();
    const groups = cluster(tiles);
    for (const g of groups) {
      const best = U.rankValue(g.tiles[0].r.price, g.tiles[0].r.base);
      g.tiles.forEach((t, i) => {
        const v = U.rankValue(t.r.price, t.r.base);
        const cls = g.tiles.length < 2 ? '' : i === 0 ? 'best' : v <= best * 1.1 ? 'good' : v >= best * 1.5 ? 'dear' : '';
        badge(t, cls);
      });
    }
    panel(tiles, groups);
    return tiles.length;
  }

  function panel(tiles, groups) {
    panelHost = document.createElement('unitwise-panel');
    const sh = panelHost.attachShadow({ mode: 'open' });
    sh.innerHTML = '<style>' + PANEL_CSS + '</style>';
    const p = document.createElement('div'); p.className = 'p'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Unitwise: best value on this page');
    const top = document.createElement('div'); top.className = 'top';
    const brand = document.createElement('div'); brand.className = 'brand'; brand.textContent = 'Unitwise · best value here';
    const x = document.createElement('button'); x.className = 'x'; x.textContent = '×'; x.setAttribute('aria-label', 'Close panel (badges stay)');
    x.onclick = () => { panelHost.remove(); panelHost = null; };
    top.append(brand, x); p.appendChild(top);
    const sum = document.createElement('div'); sum.className = 'muted';
    if (!tiles.length) {
      sum.textContent = 'No products with both a price and a pack size (like 500 g, 1 L, 6 pcs) were found on this page. Scroll to load more products and press Rescan, or select one product’s text and right-click → “Price per unit”.';
      p.appendChild(sum);
    } else {
      sum.textContent = tiles.length + ' product' + (tiles.length > 1 ? 's' : '') + ' badged. Similar products are ranked together: green is the best value per unit, red costs 50% or more extra. Tap one to jump to it.';
      p.appendChild(sum);
      const DIM = { m: 'By weight', v: 'By volume', c: 'By count' };
      const DIMW = { m: 'by weight', v: 'by volume', c: 'by count' };
      const multi = groups.filter(g => g.tiles.length > 1).sort((a, b) => b.tiles.length - a.tiles.length);
      const singles = groups.filter(g => g.tiles.length === 1);
      if (!multi.length) { const m2 = document.createElement('p'); m2.className = 'muted'; m2.textContent = 'No two products here look alike, so there is nothing to rank yet. Each badge still shows its own price per unit.'; p.appendChild(m2); }
      multi.forEach(grp => {
        const g = grp.tiles;
        const h = document.createElement('h3'); h.textContent = (grp.title || DIM[grp.dim]) + ' · ' + g.length + ' ' + DIMW[grp.dim]; p.appendChild(h);
        const ol = document.createElement('ol');
        g.slice(0, 6).forEach(t => {
          const li = document.createElement('li'); const b = document.createElement('button');
          const n = document.createElement('span'); n.className = 'n'; n.textContent = t.name + ' · ' + t.r.qtyTotal;
          const u = document.createElement('span'); u.className = 'u'; u.textContent = U.money(t.r.unit.value, t.r.sym, t.r.cur) + '/' + t.r.unit.per;
          b.title = t.name + ': ' + U.money(t.r.price, t.r.sym, t.r.cur) + ' for ' + t.r.qtyTotal;
          b.append(n, u);
          b.onclick = () => {
            t.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            if (t.badge) { t.badge.classList.add('flash'); setTimeout(() => t.badge && t.badge.classList.remove('flash'), 1600); }
          };
          li.appendChild(b); ol.appendChild(li);
        });
        p.appendChild(ol);
      });
      if (multi.length && singles.length) { const o = document.createElement('p'); o.className = 'muted'; o.textContent = singles.length + ' other product' + (singles.length > 1 ? 's have' : ' has') + ' no look-alike on this page, so ' + (singles.length > 1 ? 'they are' : 'it is') + ' badged but not ranked.'; p.appendChild(o); }
    }
    const row = document.createElement('div'); row.className = 'row';
    const re = document.createElement('button'); re.className = 'btn'; re.textContent = 'Rescan'; re.onclick = () => run();
    const rm = document.createElement('button'); rm.className = 'btn'; rm.textContent = 'Remove badges'; rm.onclick = clear;
    row.append(re, rm); p.appendChild(row);
    sh.appendChild(p);
    document.documentElement.appendChild(panelHost);
  }

  globalThis.__unitwiseScan = { run: () => S.load().then(s => { prefs = s.prefs; return run(); }), clear };
  globalThis.__unitwiseScan.run();
})();
