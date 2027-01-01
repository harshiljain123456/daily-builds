# Goaljar: savings jars with a date

Give every money goal its own jar: an emergency fund, a Goa trip, a new phone, next year's car-insurance premium, April school fees, Diwali.
Say how much you need and by when. Goaljar tells you **exactly how much to put in this month** and warns you if you're slipping behind.
It also checks whether **your monthly budget can fill every jar at once**, and gives honest new dates if it can't.

## Who it's for
Young salaried earners, couples and families making New Year money plans, especially in India (₹ with lakh formatting, "1.5 lakh"/"50k" input, RD/liquid-fund "kept in" notes, yearly premiums and school fees). It works in any currency.

## How to use
1. **+ New jar**, or tap a starter (Emergency fund, Trip, Insurance…). Type the total ("60k", "1.5 lakh", "1,50,000" all work, and the amount is echoed back), pick the month you need it, and add what you've already saved.
   The preview shows the monthly (and weekly) amount before you save.
2. **This month** shows what's planned, what's put in and what's to go, and *planned = put in + to go* always adds up.
3. Add your **monthly budget for goals**. If it's short, the jars at the top of your list get filled first (reorder with ▲ ▼), and lower jars show "ready by Apr 2028 at this pace instead of Oct 2027".
4. On payday, open **Payday** and tick each jar as you move the money (or use "I've put it all in"). Tick again to undo.
5. **+ Add money / Take out** for bonuses, gifts or when you spend it. When a jar is full, **Mark done**. Yearly jars start next year's jar automatically, and any extra carries over.
6. **History** shows every entry by month. You can delete mistakes there.
7. **More** lets you share progress on WhatsApp, download CSVs of the jars and the money log, back up or restore JSON, change currency, load example jars or delete everything.

## How the maths works
- Monthly instalments run from this month up to the month *before* the month you need the money. For example, needed by Dec 2027 means Jan–Nov 2027, 11 instalments.
- This month's plan = (target − saved before this month) ÷ instalments left, rounded up. Money you add during the month doesn't change this month's plan. It lowers next month's.
- **Behind / Ahead** compares today's monthly plan with the plan when you made (or last edited) the jar. Example: "was ₹9,231/month, now ₹9,800".
- The budget is shared out in list order. A jar that gets less than its plan shows a projected date, assuming it keeps getting that amount.
- Interest isn't included, so these are planning numbers.

## Tech notes
- Static vanilla HTML, CSS and JS, with no build step and no dependencies. The data is stored in `localStorage` under `goaljar:v1`.
- It's an installable PWA (`manifest.json`, with an `sw.js` that is network-first for pages and cache-first for assets) and works offline.
- Light and dark mode follow the system. It is keyboard-accessible (tabs with arrow keys, native `<dialog>`, an emoji radiogroup) and mobile-first.

## Ideas for v2
- Optional interest or expected return per jar (RD/FD/SIP), with a "you need less because of interest" figure.
- Shared jars for couples via an export link or QR, and a monthly .ics payday reminder.
- Smarter re-allocation: when a high-priority jar fills, move its share to the next jar automatically in the projections.
- A round-up / no-spend challenge that feeds a jar.
