# Kirayabook: rent book for small landlords

**Kirayabook** (*kiraya* = rent) replaces the landlord's notebook. It makes monthly rent bills with sub-meter electricity maths and tracks part payments with a running balance.
It sends WhatsApp reminders with a UPI pay link and QR, and prints a whole financial year of **HRA rent receipts** in one go. Offline, no signup, data stays on the device.

**Who it's for:** landlords with 1–20 rooms, flats, PG beds or shops, often retired parents or homemakers in Indian cities, who still use a diary and do the meter maths by hand.
It also suits the adult children who manage it for them.

## How to use
1. **Add a tenant**: room/flat, rent, due day (1–28), deposit, agreement dates (the end date defaults to 11 months), and how electricity is charged (sub-meter with a rate per unit, a fixed amount, or included).
2. **This month → Make bill**: the last meter reading is filled in. Type today's and the units × rate, water, maintenance and any one-off charge add up live. A reading that goes down is blocked.
3. **View & share**: send the breakdown on WhatsApp with a UPI link, or show the QR code. Add your UPI ID in Settings first.
4. **Record payment**: part payments are fine. The live status says "₹X will still be due" or "kept as advance". Payments clear the oldest bill first.
5. **Receipts**: choose the tenant and the range ("This financial year"), preview, then **Print / Save PDF**. Months before you started using the app can use the monthly rent.
6. **Settings**: your name, address, UPI ID and PAN, JSON backup and restore, and the ledger as CSV.

The top of "This month" always shows **Collected + Pending = Billed**, plus alerts for agreements ending within 60 days and for a missing PAN when rent is over ₹1 lakh a year.

## Tech notes
- Static vanilla HTML/CSS/JS with no build step. `vendor/qrcode.js` (MIT, Kazuhiko Arase) draws the UPI QR codes.
- Data is one JSON object in `localStorage` (`kirayabook.v1`): `settings`, `tenants`, `bills`, `payments`. Money is summed in integer paise to avoid float drift.
- Balances use FIFO allocation of payments to bills, which gives each bill's paid/due status and the payment date and mode for receipts.
- Receipts use print CSS (A4, cards that don't split across pages). Amounts in words use the Indian system (lakh/crore).
- It is a PWA: `manifest.json` plus `sw.js` (network-first for pages, cache-first for assets).
- Light and dark mode via `prefers-color-scheme`. Bottom tab bar on mobile, pills on desktop. Native `<dialog>`, labelled inputs and live status regions.

## Ideas for v2
- A tenant-facing read-only link (encoded in the URL hash) showing their bill history and receipts.
- Yearly rent increase (e.g. 5% on renewal), with a prompt at agreement end.
- A rent-agreement draft generator, and a police verification checklist.
- Splitting a common meter between rooms (PG beds).
- An annual "income from house property" summary (30% standard deduction) for ITR.
- Hindi interface.
