# Dosebook — family medicine schedule & refill tracker

**What it does:** gives you one simple daily checklist for every medicine in the family. Tap **Taken** or **Skip** for each dose. The stock count goes down by itself, and Dosebook tells you the exact day each strip runs out ("4 days left — runs out Monday, 28 Dec, 8:00 am dose"). One tap sends the chemist a refill list on WhatsApp, with how many strips to buy for 15/30/60/90 days. You can print a weekly tick-box chart for the fridge or a helper, and download calendar reminders that ring on your phone even when the app is closed.

**Who it's for:** people who manage medicines for their parents, their children or themselves. That includes adult children looking after a parent's BP, sugar or thyroid tablets, caregivers and home nurses, and anyone on a short antibiotic course. It is built India-first (strips of 10/15, half tablets, "after food", ₹-agnostic WhatsApp sharing) but works anywhere.

## How to use
1. Open the app, or tap **Try with a sample family** to explore first (`index.html?sample=1` does the same).
2. **+ Add medicine:** name, who takes it, the amount per dose (½, 1/2 and 0.5 all work), the times (tap Morning/Lunch/Evening/Night or add your own), before or after food, which days (every day, some weekdays, or once every N days) and an optional course end date.
3. *Optional:* enter how many tablets you have and the strip size. The box at the bottom of the form shows live how long they will last.
4. Each day, open **Today** and tick doses as **Taken** or **Skip**. Tap a tick to undo it. Use ‹ › to fix yesterday.
5. **Stock** lists every medicine by days left. Tap **+ Bought more** after a chemist visit (strips + loose tablets, or the exact count). Use the **Refill list** to send it on WhatsApp.
6. **Chart:** print a week (A4 landscape) or save it as PDF.
7. **☰ menu:** download reminders (.ics), rename or recolour people, export/import a JSON backup, export dose history as CSV.

## Tech notes
- Static files only: `index.html`, `styles.css`, `app.js`, `manifest.json`, `sw.js`, `icons/`. No build step, no dependencies, no network calls (WhatsApp opens through a `wa.me` link).
- Data is kept in `localStorage` (`dosebook.v1`) and syncs between tabs through the `storage` event.
- **Days-left maths:** the app walks forward dose by dose from now. It respects weekday and interval schedules and course end dates, and skips doses already ticked today. It doesn't just divide stock by an average, so a weekly sachet or a 5-day course is counted correctly.
- Ticking **Taken** subtracts the dose from stock, and undoing it adds it back. Stopped medicines keep their history; deleting a medicine removes its history.
- Reminders are a standard iCalendar file with `RRULE` (DAILY, WEEKLY;BYDAY or DAILY;INTERVAL, with UNTIL) and a `VALARM` at dose time, in the device's local time.
- Installable PWA, works offline after the first visit. Light/dark themes, keyboard-navigable tabs (← →), native `<dialog>` forms, print stylesheet.

## Ideas for v2
- Share a read-only "today" view with a sibling through a link or QR, with no server (data in the URL fragment).
- Optional in-app notifications through the Notification Triggers API where it is supported.
- Prescription photo attached to each medicine; doctor-visit and lab-test reminders.
- Weekly adherence summary to send the doctor ("missed 2 of 14 doses").
- Hindi/regional-language interface and large-text mode for elderly users.

*Dosebook is a memory aid, not medical advice.*
