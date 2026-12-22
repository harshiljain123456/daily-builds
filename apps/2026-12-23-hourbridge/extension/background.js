/* Hourbridge service worker: right-click menu + keyboard shortcut. No network access at all. */
'use strict';
const MENU_ID = 'hourbridge-convert';
const FILES = ['parse.js', 'store.js', 'chip.js'];

chrome.runtime.onInstalled.addListener(details => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_ID, title: 'Convert “%s” to my time', contexts: ['selection'] });
  });
  if (details.reason === 'install') chrome.runtime.openOptionsPage();
});

async function showChip(tabId, text) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: FILES });
    await chrome.scripting.executeScript({
      target: { tabId },
      args: [text == null ? null : String(text)],
      func: t => { const c = window.__hourbridgeChip; if (c) c.show(t == null ? String(window.getSelection() || '') : t); },
    });
  } catch (e) {
    // Chrome blocks extensions on chrome:// pages, the Web Store and some PDFs — open the popup instead.
    try { await chrome.action.openPopup(); } catch (e2) { /* not available in all Chrome versions */ }
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_ID && tab && tab.id != null) showChip(tab.id, info.selectionText || '');
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'convert-selection' && tab && tab.id != null) showChip(tab.id, null);
});
