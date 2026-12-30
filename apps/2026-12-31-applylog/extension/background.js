// Applylog background worker: keeps the toolbar badge showing how many jobs need you today.
import { badgeCount, isoDay } from './logic.js';
import { loadJobs } from './store.js';

async function refreshBadge() {
  const n = badgeCount(await loadJobs(), isoDay());
  await chrome.action.setBadgeBackgroundColor({ color: '#e0892b' });
  await chrome.action.setBadgeText({ text: n ? String(n) : '' });
  await chrome.action.setTitle({ title: n ? `Applylog: ${n} job${n === 1 ? '' : 's'} need you today` : 'Applylog: save this job' });
}

chrome.runtime.onInstalled.addListener(details => {
  chrome.alarms.create('badge', { periodInMinutes: 60 });
  refreshBadge();
  if (details.reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('board.html') });
});
chrome.runtime.onStartup.addListener(refreshBadge);
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'badge') refreshBadge(); });
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local') refreshBadge(); });
