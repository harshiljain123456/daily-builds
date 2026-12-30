// Applylog storage: chrome.storage.local inside the extension, localStorage on the web version.
const KEY = 'applylog.jobs.v1';
const chromeStore = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local ? chrome.storage.local : null;
export const inExtension = !!chromeStore;

export async function loadJobs() {
  try {
    if (chromeStore) {
      const got = await chromeStore.get(KEY);
      return Array.isArray(got[KEY]) ? got[KEY] : [];
    }
    const raw = localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (e) {
    console.warn('Applylog: could not read saved jobs', e);
    return [];
  }
}

export async function saveJobs(jobs) {
  if (chromeStore) await chromeStore.set({ [KEY]: jobs });
  else localStorage.setItem(KEY, JSON.stringify(jobs));
}

export function onJobsChanged(cb) {
  if (chromeStore && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes[KEY]) cb(changes[KEY].newValue || []); });
  } else if (typeof window !== 'undefined') {
    window.addEventListener('storage', e => { if (e.key === KEY) loadJobs().then(cb); });
  }
}
