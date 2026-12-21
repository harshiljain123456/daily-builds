# Hisaab — split group expenses, settle with UPI

**Live:** https://harshiljain123456.github.io/daily-builds/apps/2026-12-21-hisaab/

Hisaab keeps the running tab for a trip, a shared flat or a dinner out, then works out the
**fewest payments** needed to settle everyone — with one-tap **UPI pay links** and **QR codes**.
No signup, no server, works offline. Everything stays in your browser.

## Who it's for
Friends on trips, flatmates splitting rent and groceries, colleagues splitting lunches, couples —
especially in India, where everyone settles over UPI anyway, but the "who owes whom" maths still
happens in a WhatsApp thread.

## How to use
1. **Create a group** — add people, and optionally their UPI IDs (e.g. `priya@okaxis`).
2. **Add expenses** as they happen. Split **equally**, **by %** (must total 100%), **by shares** (e.g. 2 shares for someone who
   rode twice), or by **exact amounts**. The amount box does maths: `450+120+80`, `3*80`.
   - **🧾 Items** — for restaurant bills: add each dish and its price, tap who had it (or *Everyone*),
     then add service charge %, GST %, tip and discount. Each person pays for exactly what they had,
     plus a fair, proportional share of service, GST and tip. GST is applied on food + service charge,
     as on Indian bills. Everything is calculated in paise and always adds up exactly to the bill.
3. Open **Settle up**: Hisaab shows the minimum set of payments (never more than people − 1).
   - **Pay via UPI** opens any UPI app (GPay, PhonePe, Paytm, BHIM…) with payee, amount and note pre-filled.
   - Or show the **QR** so the payer scans it from their own phone.
   - **Send request** shares a ready-to-paste message with the pay link.
   - **Mark as paid** records the settlement so balances update.
4. **Share summary** copies a clean text summary for the group chat.
5. **Send group to a friend** creates a link that carries the group's data inside it (compressed,
   in the URL fragment — never sent to any server) so they can import their own copy.

Keyboard: `n` / `a` add expense or group · `1` `2` `3` switch tabs · `Esc` back.

## Your data
- Stored only in `localStorage` on this device.
- Menu → **Back up everything (JSON)** / **Import backup**; per-group **CSV export** for spreadsheets.
- Deleting an expense has a 6-second **Undo**.

## Tech notes
- Vanilla HTML/CSS/JS, no build step. ~30 KB of app code.
- Money is stored as integer paise/cents; equal and share splits use largest-remainder rounding so
  shares always add up to the exact total.
- Settlement: net balances → greedy match of largest debtor with largest creditor (≤ n−1 transfers).
- UPI deep links follow the NPCI `upi://pay?pa=&pn=&am=&cu=INR&tn=` format.
- QR codes: vendored [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT) in `vendor/`.
- Share links: `CompressionStream('deflate-raw')` + base64url in the `#fragment`; imports are sanitised.
- PWA: `manifest.json` + `sw.js` (network-first for the page, cache-first for assets) → installable, offline.
- Light/dark via `prefers-color-scheme`; tested at 390 px and 1280 px with Playwright.

## Ideas for v2
- Recurring expenses (rent, Wi-Fi, maid) for flats.
- Multi-currency trips with a manual exchange rate per expense.
- Receipt photo attachment (IndexedDB) and itemised bill splitting ("I didn't have the drinks").
- Optional end-to-end-encrypted sync between friends' devices.
- "Who's paying next?" suggestion to keep things even without settling.
