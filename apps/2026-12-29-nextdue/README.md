# Nextdue: renewals, services & warranties in one list

**Live:** https://harshiljain123456.github.io/daily-builds/apps/2026-12-29-nextdue/

Vehicle insurance, PUC, AC service, RO filter, pest control, phone and appliance warranties, passport, rent agreement…
Every household has 15–30 dates like these. They live on scraps of paper, in SMS and in someone's memory, and you find out
when a fine arrives, a claim is refused or the AC dies a week after the warranty ended. Nextdue keeps them all in one list
that shows what's overdue and what's coming up. It also puts reminders in your phone's calendar.

## Who it's for
Households and young families, flat owners and renters, car and bike owners, and the person in every family who "handles the paperwork".
India-first (PUC, RO filters, rent agreements of 11 months, ₹), but works anywhere.

## How to use
1. Tap **+ Add** and pick a quick-start (e.g. *Vehicle insurance*, *AC service*, *Phone warranty*) or type your own.
2. Choose how the date works:
   - **Expires once**: you renew it (insurance, PUC, passport). Enter the expiry date, or the purchase date plus how long it's
     valid (e.g. bought 14 Mar 2026 + 1 year). A live line confirms: "Expires Sun, 14 Mar 2027 (1 year after 14 Mar 2026): in about 2 months."
   - **Repeats regularly**: AC service every 6 months, pest control every 3 months. Enter when it was last done, **or** when it's next due.
3. Set *Remind me N days before* and, optionally, the usual cost in ₹.
4. When you've done it, tap **✓ Mark done** (the next date moves forward) or **↻ Renewed** (enter the new expiry date. It is pre-filled
   from the old expiry plus the usual period). The history is kept.
5. **Year ahead ₹** shows what renewals will cost month by month for the next 12 months. Repeating items are counted each time they
   come round, and month totals add up to the shown total. It also suggests how much to set aside each month.
6. **More** menu: add everything to your calendar (.ics with alarms at 9 AM N days before), share what's due on WhatsApp,
   download CSV, back up or restore JSON, load an example list, delete everything.

## Tech notes
- Static HTML/CSS/vanilla JS, no build step, no dependencies. Data lives in `localStorage` (`nextdue.v1`).
- Dates are stored as `YYYY-MM-DD` calendar days and calculated in UTC, so time zones and daylight saving can't shift them. Month maths caps at the
  end of the month (31 Jan + 1 month = 28 Feb).
- PWA: manifest plus a service worker (network-first for the page, cache-first for assets) means it works offline and can be installed.
- The app badge shows the overdue count where the browser supports it.

## Ideas for v2
- Photo of the invoice/certificate stored in IndexedDB per item.
- Odometer-based reminders (service every 10,000 km).
- Shared family list via a sync file / QR transfer between phones.
- Web Push reminders without the calendar step.
