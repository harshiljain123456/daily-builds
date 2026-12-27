# Ovenbook — orders, costing & fair prices for home bakers

**Know what to charge. Never lose an order.** Ovenbook is a free, offline order book and price calculator for home bakers,
cloud kitchens and home food sellers. It's India-first (₹, UPI, WhatsApp) and works anywhere.

Live: https://harshiljain123456.github.io/daily-builds/apps/2026-12-28-ovenbook/ · Landing page: `launch.html`

## What it does
- **Price it**: build each item from your pantry prices (per gram/ml/piece, worked out from pack size and price), plus packaging,
  gas/electricity per batch and **your time** at your hourly rate. You choose a profit as **% of the selling price**, and the app
  shows the equivalent markup on cost. It suggests a price rounded up to ₹1/5/10/50/100, and the breakdown visibly adds up.
  Enter what you charge today to see what you really keep, or what you lose on each one.
- **Orders**: grouped by day (overdue, today, tomorrow…), with status (enquiry → confirmed → ready → delivered / cancelled), notes (cake
  message, eggless), delivery charge, discount in ₹, advance received and the balance due. One tap records the balance as paid.
- **WhatsApp**: confirmation, "ready", payment reminder and thank-you messages, with the amount and your UPI ID, plus a UPI QR for pickup.
- **Shopping list**: adds up every ingredient for confirmed orders due today / 2 / 3 / 7 days out (enquiries optional), with packs to buy and cost.
  You can tick items, share the list on WhatsApp, copy it or print it.
- **Money**: monthly sales, collected, still to collect, estimated profit (on top of your wages) and best sellers.
- **Data**: JSON backup/restore, orders CSV, sample bakery, erase all. Everything is in localStorage, and nothing leaves the device.

## Who it's for
Home bakers on Instagram/WhatsApp, cake decorators, cloud kitchens, tiffin services, and pickle/chocolate/mithai makers: anyone selling
batch-made food who prices by guesswork and tracks advances in chats.

## How to use
1. **Pantry**: add what you buy ("Butter · 500 g · ₹285").
2. **Price it**: create an item, add ingredients for one batch, set the box, gas and minutes, and see the price.
3. **Orders**: add orders as they come in, then send the confirmation on WhatsApp.
4. Before shopping, open **Shopping**. At month end, check **Money**.
Keyboard: press `n` for a new order, item or ingredient (depending on the tab). Every control is reachable by Tab.

## Tech notes
- Vanilla HTML/CSS/JS, no build step. `vendor/qrcode.js` (MIT, Kazuhiko Arase) is used for the UPI QR.
- PWA: `manifest.json` + `sw.js` (network-first pages, cache-first assets), so it works offline after the first visit.
- Units: g/kg, ml/L/tsp/tbsp/cup, pc/dozen. Ingredients are priced per base unit, and a recipe line must use the same kind of unit
  (weight vs volume vs pieces), with a live warning otherwise.
- Pricing maths: `price = cost / (1 − profit%)`, rounded up to the chosen step. Parts are rounded to paise, so profit = price − cost exactly.
- Dates use the device's local time (IST for Indian users).

## Ideas for v2
- Per-ingredient density (cups → grams for flour and sugar).
- A customer list with order history and birthdays/anniversaries for repeat-order nudges.
- A shareable menu/price list image for Instagram, and a festival batch planner.
- Ingredient stock on hand, deducted after delivery, with low-stock alerts.
- GST invoice PDF and encrypted multi-device sync (Pro).
