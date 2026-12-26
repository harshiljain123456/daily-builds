# Unitwise: the real price per kg, litre or piece

A free Chrome extension (Manifest V3) that shows the **price per kg, litre or piece** on any shopping site. It colours the best-value pack green and keeps a compare list across shops. No account, no network requests; everything stays on your device.

**Live page + install steps:** `index.html` (served at `/apps/2026-12-27-unitwise/`)

## Who it's for
Everyday online shoppers, India-first: people buying groceries on quick-commerce and grocery apps, household essentials, nappies, medicines and pet food. It also helps anyone who has wondered whether the "family pack" or the "combo offer" is really cheaper.

## What it does
- **Select → right-click → "Price per unit"** (or <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>U</kbd>): a card on the page shows ₹/kg (and ₹/100 g), ₹/L or ₹/piece. It also shows the pack price and maths, a yellow note explaining every assumption, and how the item compares with your list. Use **Fix numbers** to correct anything.
- **Badge a whole page** (toolbar button → "Badge unit prices on this page", or right-click the page): every product tile that shows a price and a size gets a unit-price badge. *Similar* products (grouped by shared name words) are ranked together: green is the best value, light green is within 10 %, red is 50 %+ dearer. A panel lists the cheapest per group, and you can jump to each one.
- **Quick check** in the popup: paste or type "₹245 for 5 kg" or "2 x 500 ml Rs 90", or fill in price, pack size, unit and number of packs. A live, plain-language result appears, for example "₹245 for 5 kg = **₹49.00** per kg".
- **Compare list** across shops: ranked by unit price, with "Best value", "+27 %" and a sentence saying how much less the best option costs per unit. Export as CSV or JSON, and import JSON.
- **Settings:** show weight per kg or per 100 g, and liquids per litre or per 100 ml.

## What the parser understands
- Prices: ₹ / Rs / Rs. / INR / `249/-`, $, €, £, AED; Indian digit grouping (1,00,000). It ignores MRP, "was", struck-through prices, "Save ₹40", "₹200/month" EMIs and the site's own "(₹30/100 g)". When it ignores something, it says so.
- Sizes: mg, g, kg, oz, lb, ml, cl, L, fl oz, pieces/pcs/nos/count/ct, tablets, capsules, sachets, rolls, sheets, pods, tea bags, wipes, pairs, eggs, nappies and `30's`.
- Packs: `12 x 70 g` (and drops the "(840 g)" restatement), `70 g × 12`, `5 kg × 2`, `2 kg + 500 g free`, `pack of 3`, `6-pack 200 ml each` and `Pack of 2 · 40 pcs each`. "Pack of N" next to a size is read as N × size, with a note asking you to check it.
- Medicines: "500 mg, 15 tablets" is priced per tablet, because mg is the strength. When a pack has both a count and a weight, both unit prices are shown.
- If a selection contains several sizes or prices, it uses the first size or the lowest price and tells you to select a single product.

## Tech notes
- `extension/parse.js`: the pure parsing and maths engine (no DOM). The landing page uses it too.
- `extension/chip.js`: the on-page card (closed shadow DOM).
- `extension/scan.js`: page badges and panel (TreeWalker over price text, then it climbs to the smallest ancestor whose text parses).
- `extension/popup.*`: popup. It also runs as a full tab (`?full`, used for file import, because file pickers close popups) and embedded on the landing page (`?embed`, localStorage).
- `extension/store.js`: `chrome.storage.local` in the extension, `localStorage` on the web page.
- Permissions: `activeTab`, `scripting`, `contextMenus`, `storage`. No host permissions, no content scripts on page load, no network.
- `extension.zip` is a zip of the `extension/` folder. Rebuild it with `cd extension && zip -r ../extension.zip .`.

## Ideas for v2
- An optional "always on" mode for chosen shop domains (optional host permission), with badges appearing automatically as you scroll.
- Price history per product on the device, with "lowest you've seen" alerts.
- Per-wash, per-sheet and per-serving modes (detergent doses, tissue sheet counts, protein per ₹).
- Read sizes from structured data (JSON-LD `Product`) when the size is only in an image.
- A Firefox build, and a share card ("This combo is 8 % dearer than two singles") for WhatsApp.
