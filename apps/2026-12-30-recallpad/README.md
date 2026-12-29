# Recallpad

**Notes → flashcards → revised before your exam.** Paste notes, or photograph a textbook page, and Recallpad turns them into flashcards,
fill-in-the-blanks and MCQs. Then revise a few minutes a day: spaced repetition shows only the cards you're about to forget, and it plans
around your exam date.

## Who it's for
- School students revising for boards, pre-boards and unit tests (CBSE/ICSE/state boards)
- College students before semester exams
- Aspirants for JEE, NEET, UPSC, CA and banking exams who need to retain lots of facts
- Anyone learning facts: languages, GK, medicine, law

## How to use
1. **Make cards** → pick a deck (or create one with an optional **exam date**).
   - *From notes*: paste notes, then tap **Make cards (offline)**. The rule-based maker understands `Term: meaning`, `Term – meaning`,
     `X is called Y`, `X is a/the …`, sentences with dates/numbers (→ fill-in-the-blank), `Q: … / A: …` pairs and bullet lists under a heading.
     Uncertain "guesses" are left unticked for you to check.
   - *With AI*: tap **✨ Make cards with AI** for better questions and MCQs (choose count, level and language: English, Hindi or Hinglish).
   - *From a photo*: AI reads a textbook page or handwritten notes.
   - *Type my own*: `question | answer` per line (Tab works too, so you can paste from a spreadsheet).
2. **Today**: tap **Start revising**. Show the answer (Space), then rate it **Forgot / Hard / Got it / Easy** (keys 1–4). Each button shows when the card will come back.
   **U** undoes, **E** edits, **Esc** stops.
3. **Decks**: progress bars (strong / learning / new), exam countdown, plan ("about N new a day to see them all by …"), search, edit and CSV export.

## Exam-aware scheduling
- A simplified SM-2 scheduler: an ease factor per card, with intervals growing as you answer correctly. "Forgot" re-queues the card in the same session.
- **No review is ever scheduled after the exam date.** Intervals are capped so the last review lands the day before, and labelled "pre-exam".
- New cards per day = max(your setting, unseen ÷ days left before the exam), so every card gets seen in time.
- Changing a deck's exam date pulls back any reviews that would now fall after it.

## AI (bring your own key)
- Paste your Anthropic API key in **AI & settings**. It is stored only in this browser's localStorage and sent only to `api.anthropic.com`,
  with the `anthropic-dangerous-direct-browser-access` header. Default model `claude-haiku-5-5`; `claude-sonnet-5-5` is optional.
- AI features: make cards from notes or a photo (photos are downscaled to 1600 px JPEG first), and **Explain this** on any card
  (a short explanation plus a memory trick, cached on the card).
- Without a key, everything else works offline.

## Data
- Everything lives in `localStorage` (`recallpad:v1`). JSON backup/restore (it merges), CSV import (Quizlet/Anki tab-separated text works) and per-deck CSV export.
- Installable PWA with an offline service worker.

## Tech
Vanilla HTML/CSS/JS, no build step, no dependencies. Files: `index.html`, `styles.css`, `app.js`, `sw.js`, `manifest.json`, `icons/`.

## Ideas for v2
- Image occlusion (hide labels on diagrams)
- Share a deck as a link (compressed in the URL hash) for classmates
- AI "check my typed answer" mode, and voice answers
- Hindi UI, and syllabus-wise starter decks
- Heatmap calendar of study days
