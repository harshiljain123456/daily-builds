# Applylog: a private job application tracker for Chrome

**What it does:** you save any job posting in one click. Title, company, location, salary and closing date are read from the page, using the schema.org `JobPosting` data that job sites publish for search engines, or guessed from the page title. Then you track every application from *Saved* to *Applied*, *Interviewing* and *Offer*, or to *Rejected*, *No reply* or *Withdrawn*. Applylog reminds you to follow up and drafts the message. It flags interviews, closing dates and roles that have gone quiet.

**Who it's for:** anyone in a job search, especially Indian job seekers applying across LinkedIn, Naukri, Indeed, Instahyre, Wellfound and company careers pages: freshers, people switching jobs after appraisal season, and laid-off professionals sending dozens of applications.

## How to use
1. Install it: download `extension.zip`, unzip it, open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and pick the `extension` folder. Pin it.
2. On a job page, click the Applylog button (or press `Alt+Shift+J`), check the details and press **Save**.
3. Mark it **Applied**: a follow-up date is set a week out. The toolbar badge counts the jobs that need you today.
4. Open the tracker (**Open tracker** in the popup) to see stats, the **Needs you** list, filters, search, edit, follow-up notes, `.ics` interview invites and backups.

You can also use the tracker without the extension: the web version is at `extension/board.html`, and it installs as a PWA and works offline. It stores its data in that browser's `localStorage`.

## Details
- **Statuses and history:** every status change is dated, so "Applied 15 Dec (15 days ago)" and the stats come from real dates.
- **Nudges:** follow-ups due today or overdue, interviews in the next 14 days, saved jobs closing within 3 days, and "No reply in N days" after 21 days in Applied with no follow-up planned.
- **Salary:** you choose the unit (₹ LPA, ₹/month, ₹/hour, $/year, $/hour) and see a live conversion. Mismatches such as "85000 LPA" or "₹12 a month" are flagged in plain language.
- **Stats that add up:** "heard back" means applied jobs that reached Interviewing, Offer or Rejected, shown as "3 of 6 applied". Status tab counts sum to *All*.
- **Import/export:** CSV with a spreadsheet-friendly BOM, and a full JSON backup with history. Importing merges by id, so re-importing updates jobs instead of duplicating them. A CSV from your own sheet works if it has columns like Role/Title, Company/Employer, Stage/Status or Link/URL.

## Tech notes
- Manifest V3. Permissions are `activeTab` + `scripting` (it reads the current page only when you open the popup), `storage` and `alarms` (to refresh the badge hourly). There are no host permissions and no network calls.
- `extract.js` is injected on demand and is read-only. It parses JSON-LD (including `@graph`), salary ranges, remote jobs and `validThrough`, and it captures any text you selected (added to Notes). Descriptions are parsed with `DOMParser`, so nothing in them runs.
- `logic.js` holds pure functions (statuses, agenda, stats, salary checks, CSV/JSON import and export, title heuristics, sample data) shared by the popup, the tracker and the module service worker. `store.js` uses `chrome.storage.local` in the extension and `localStorage` on the web.
- Plain HTML/CSS/ES modules, no build step. Light and dark themes, keyboard shortcuts on the tracker (`/` to search, `n` for a new job), and dialogs use `<dialog>`.

## Ideas for v2
- Optional sync between the extension and the phone (a QR-code transfer of the JSON backup).
- A résumé-version field per application, and "which CV got replies" stats.
- An interview prep checklist per round, with questions asked saved for next time.
- Weekly goal ("apply to 10 this week") with a streak.
- An AI add-on (bring your own key) to tailor a cover note from the saved description.
