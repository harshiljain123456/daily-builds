# Plainly: understand any letter, bill or notice

Paste a confusing electricity bill, insurance renewal, income-tax intimation, bank letter, legal notice or suspicious SMS, or photograph it. Plainly tells you, in plain words:

- **what it is** and how urgent it is
- **key dates**, with days left. It handles DD/MM vs MM/DD (you choose) and works out "within 15 days" deadlines from the day you got the letter
- **the money**: amount to pay, arrears, late fees, refunds, premiums
- **what to do**, as a checklist you can tick off
- **jargon explained** (~100 terms: arrears, NCB, co-payment, 143(1), TDS, lock-in, NACH…)
- **whether it looks like a scam** (OTP/PIN requests, odd links, "disconnect tonight", personal mobile numbers, AnyDesk, "digital arrest"…), with the 1930 helpline

Save letters to **My letters** to keep upcoming deadlines in one place, and export them to your calendar (.ics with reminders 2 days and the evening before).

## Who it's for
Anyone who gets official paperwork and isn't sure what it means: salaried people, renters, first-time taxpayers, small shop owners, and the family member everyone forwards letters to. India-first (₹, Rs./-, consumer numbers, PAN, 1930), but it works anywhere.

## How to use
1. Open the page (it works offline after the first visit, and you can install it as an app).
2. Paste the text, or tap a sample. Set the date you received it.
3. Tap **Decode it**. Save it if you want to track the deadline.
4. Optional: in **AI & settings**, paste your own Anthropic API key. Claude then writes a real summary, reads photos and PDFs, explains in Hindi, Hinglish, Tamil, Marathi or Bengali, lists traps and questions to ask, and drafts a reply.

## Tech notes
- Static vanilla HTML/CSS/JS, no build step. PWA with manifest and service worker.
- The offline decoder is rule-based (`analyze()` in `app.js`): regexes for dates (numeric, ISO, "5th Jan 2027", "January 5, 2027", relative and working days), amounts (₹/Rs./INR/$/"/-"/lakh/crore) with context labels, reference numbers, a glossary, urgency words, weighted scam rules and document-type keyword scoring.
- AI mode: a direct browser call to `api.anthropic.com/v1/messages` with `anthropic-dangerous-direct-browser-access: true`, model `claude-haiku-5-5` (or `claude-sonnet-5-5`), and a strict JSON response contract. Images are downscaled in the browser to ≤1800px JPEG. PDFs are sent as document blocks.
- Data: `localStorage` (`plainly.v1` for letters/settings, `plainly.apikey` for the key). Attached files are never stored. JSON export/import.

## Ideas for v2
- On-device OCR (Tesseract.js) so photos work without a key
- Web Share Target, so you can share an SMS or email straight into Plainly
- Per-letter notes and "I called them on…" log
- More languages for the offline decoder; state-specific bill knowledge (slabs, subsidy)
