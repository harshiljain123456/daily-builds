/* Unitwise service worker: right-click menu + keyboard shortcut. No network access at all. */
'use strict';
const MENU_ID = 'unitwise-unit-price';
const MENU_SCAN = 'unitwise-scan';
const FILES = ['parse.js', 'store.js', 'chip.js'];

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_ID, title: 'Price per unit of “%s”', contexts: ['selection'] });
    chrome.contextMenus.create({ id: MENU_SCAN, title: 'Unitwise: badge prices on this page', contexts: ['page'] });
  });
});

async function showChip(tabId, text) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: FILES });
    await chrome.scripting.executeScript({
      target: { tabId },
      args: [text == null ? null : String(text)],
      func: t => {
        const c = globalThis.__unitwiseChip; if (!c) return;
        const live = String(window.getSelection() || ''); // keeps line breaks, unlike the menu's copy
        c.show(live.trim() ? live : (t || ''));
      },
    });
  } catch (e) {
    // Chrome blocks extensions on chrome:// pages, the Web Store and some PDFs: open the popup instead.
    try { await chrome.action.openPopup(); } catch (e2) { /* not available in every Chrome version */ }
  }
}
async function scan(tabId) {
  try { await chrome.scripting.executeScript({ target: { tabId }, files: ['parse.js', 'store.js', 'scan.js'] }); } catch (e) { /* restricted page */ }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || tab.id == null) return;
  if (info.menuItemId === MENU_ID) showChip(tab.id, info.selectionText || '');
  if (info.menuItemId === MENU_SCAN) scan(tab.id);
});
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'unit-price-selection' && tab && tab.id != null) showChip(tab.id, null);
});
