/* Landing page demo: runs the real extension scripts (parse.js, store.js, chip.js, scan.js) on a sample shelf. */
(function () {
  'use strict';
  const shelf = document.getElementById('shelf');
  const hint = document.getElementById('tryHint');
  let lastSel = '';

  document.addEventListener('selectionchange', () => {
    const s = window.getSelection();
    if (s && s.rangeCount && shelf.contains(s.anchorNode) && String(s).trim()) lastSel = String(s);
  });

  document.getElementById('badgeShelf').addEventListener('click', () => {
    globalThis.__unitwiseRoot = shelf;
    if (globalThis.__unitwiseScan) { globalThis.__unitwiseScan.run(); }
    else { const sc = document.createElement('script'); sc.src = 'extension/scan.js'; document.body.appendChild(sc); }
    shelf.scrollIntoView({ behavior: 'smooth', block: 'start' });
    hint.textContent = 'Badges added. Green = best value per unit, red = 50% or more dearer.';
  });

  const checkBtn = document.getElementById('checkSel');
  checkBtn.addEventListener('mousedown', e => e.preventDefault()); // keep the selection when the button is pressed
  checkBtn.addEventListener('click', () => {
    const live = String(window.getSelection() || '').trim();
    const text = live || lastSel;
    if (!text) { hint.textContent = 'First select a product’s text on the shelf, from its name to its price.'; return; }
    hint.textContent = '';
    globalThis.__unitwiseChip.show(text);
  });

  // example buttons fill the embedded panel
  const frame = document.getElementById('popupFrame');
  document.querySelectorAll('.ex').forEach(b => b.addEventListener('click', () => {
    try {
      const d = frame.contentDocument, p = d && d.getElementById('paste');
      if (!p) return;
      p.value = b.dataset.q;
      p.dispatchEvent(new Event('input', { bubbles: true }));
      frame.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (e) { /* iframe not ready */ }
  }));
})();
