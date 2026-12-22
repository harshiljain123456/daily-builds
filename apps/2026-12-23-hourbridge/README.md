# Hourbridge — see any time in your time

A free, private **Chrome extension** (Manifest V3). Select “3pm PST” — or “10–11am ET Fri”, “14:00 UTC”, “noon London time” — on any web page and instantly see it in your own time zone, with the right date. The popup adds world clocks and a meeting planner that shows who’s at work and who’s asleep.

**Live page + demo:** https://harshiljain123456.github.io/daily-builds/apps/2026-12-23-hourbridge/

## Who it’s for
- Remote workers, freelancers and support/sales teams in India (or anywhere) working with clients in the US, UK, EU, Gulf, Singapore, Australia.
- Anyone who reads webinar invites, launch announcements, job posts, sports/esports schedules or deadlines written in someone else’s time zone.

## How to use
1. Install (below). A settings tab opens once — check your time zone.
2. On any page, select a time → right-click → **Convert “…” to my time**, or press **Alt+Shift+H**.
3. Click the toolbar icon (or **Alt+Shift+J**) for the popup:
   - **Convert a time** — paste or type any time text.
   - **Your clocks** — add cities (“Dubai”, “PST”, “UTC+4”). Drag the slider or tap an hour on a strip to plan a meeting; every clock moves together.
   - **Copy** — one line for invites: `Thu 24 Dec, 11:30 PM IST (India) · 1:00 PM EST (New York) · 6:00 PM GMT (London)`.
4. Optional: Settings → **Convert as soon as I select a time** (asks Chrome for access to all sites; off by default).

### Install (Load unpacked)
1. Download `extension.zip` from the page and unzip it (you get an `extension` folder — keep it somewhere permanent).
2. Open `chrome://extensions`, switch on **Developer mode** (top-right).
3. Click **Load unpacked** and choose the `extension` folder (the one containing `manifest.json`).
4. Pin Hourbridge from the puzzle-piece menu.

## What it understands
- Times: `3pm`, `3:30 p.m.`, `10.30am`, `15:00`, `14h00`, `1400 hrs`, `noon`, `midnight`, ranges `9–11am`, `11-1pm`, `2pm to 4pm`.
- Zones: PT/PST/PDT, ET/EST/EDT, CT, MT, UTC/GMT, BST, CET/CEST, EET, IST, PKT, NPT, GST, SGT, HKT, JST, KST, AEST/AEDT, NZST, SAST, … , offsets `UTC+5:30` / `GMT-8`, “Pacific time”, and 90+ city names (“London time”, “in New York”).
- Dates: `Jan 5`, `5 January 2027`, `2027-01-05`, `Friday`, `next Monday`, `today`, `tomorrow`. Numeric dates like `5/1` are deliberately ignored (US vs India order is ambiguous).
- Ambiguity rules, always explained on the card: “PST” in summer → converted as Pacific time (PDT) with a note; IST = India by default (Israel/Ireland in Settings); CST = US Central by default (China in Settings); no date → today in the written zone; no zone → your own time.

## Tech notes
- No build step, no dependencies, **no network requests**. Time zone maths uses the browser’s `Intl` API (IANA database) — DST-correct for any date.
- `extension/parse.js` — the parser + zone maths (plain script shared by popup, options, content script and the landing demo).
- `extension/store.js` — settings in `chrome.storage.sync`, falls back to `localStorage` so the popup also runs as a normal web page (that’s the live demo on the landing page).
- `extension/chip.js` — on-page card in a closed Shadow DOM, injected on demand via `activeTab` + `scripting`; registered as a dynamic content script only if the user opts into auto mode (`optional_host_permissions`).
- `extension/background.js` — context menu + keyboard command.
- Settings export/import as JSON in the options page.

## Ideas for v2
- Detect and underline times on a page automatically (opt-in), with hover cards.
- “Find a slot” — suggest the best overlapping hour for all clocks.
- Calendar export (.ics) of a converted time; Google Calendar quick-add link.
- Reorder / rename clocks; per-clock working hours.
- Firefox build (MV3 is nearly identical) and Chrome Web Store listing.
