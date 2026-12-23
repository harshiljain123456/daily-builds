# Feeroll — tuition fee & attendance book

**What it does:** a pocket register for people who teach. For any month it shows who has paid, who paid only part, and who still owes, with *Expected = Collected + Pending* always adding up. Tap **Remind** to open WhatsApp with a polite message (English or Hindi) that includes the exact amount and your UPI ID. You can also show a UPI QR with the amount filled in. Record a payment and you get a numbered receipt you can print, save as PDF or send on WhatsApp. You can mark attendance by batch, and students who pay per class are billed from it automatically.

**Who it's for:** home tutors, coaching-class owners, music/dance/yoga/art teachers and sports coaches with roughly 5–100 students, who now track fees in a notebook or a WhatsApp chat. It is built India-first (₹, UPI, +91, Hindi template) but works anywhere.

## How to use
1. Open the app (or tap **Try with sample data** to explore first).
2. **Settings:** add your name/class name and UPI ID. You can also add batches such as "Class 10 · 6 pm".
3. **Add students:** name, parent, WhatsApp number, and a *monthly fee* or *fee per class*, plus the month fees start.
4. When a parent pays, tap **+ Payment**. Pick the month it's for; the box below shows live what is left.
5. Tap **Remind** for anyone pending. Earlier unpaid months are included automatically.
6. Back up from **Settings → Export backup** (JSON). You can also export payments or this month's dues as CSV.

Discounts or skipped months: record a payment as **Waived / discount**. Students who leave: **Edit → Stopped coming** (their history stays).

## Tech notes
- Static files only: `index.html`, `styles.css`, `app.js`, `vendor/qrcode.js` (MIT, Kazuhiko Arase). No build step and no network calls.
- Data is kept in `localStorage` (`feeroll.v1`) and syncs between tabs through the `storage` event.
- Installable PWA (`manifest.json` + `sw.js`). It works offline after the first visit.
- Money logic: the fee for a month is the fixed fee, or rate × unique attended dates. *Collected* is capped at the fee, and anything over the fee shows as advance. A student's balance is all fees billed up to now minus all payments.
- Input parsing accepts `1500`, `1,500`, `₹1500`, `Rs 1500` and `1.5k`, and rejects `%` and letters with a plain message. 10-digit Indian mobiles get +91 added for `wa.me` links.
- `launch.html` is the landing page. `index.html?sample=1` opens straight into a demo class.

## Ideas for v2
- Optional end-to-end encrypted sync, plus a read-only parent link that shows fees and attendance.
- "Remind all pending" queue that steps through WhatsApp chats one by one.
- Yearly fee statement per student (for parents' tax or records), plus GST invoices for registered classes.
- Fee revisions with an effective month (for example a fee rise in April) and sibling discounts.
- Late-fee rules and due-date settings.
