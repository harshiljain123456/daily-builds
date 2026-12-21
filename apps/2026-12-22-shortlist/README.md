# Shortlist — resume ↔ job match, on your device

**What it does:** paste a job post and your resume (or upload a PDF). In under a second Shortlist shows:

- **Keyword match score** — how many of the job's key skills, tools and phrases appear in your resume, with the maths shown
  (`found ÷ total = 5 ÷ 14 = 36%`). Must-have vs nice-to-have terms are tagged from the post's own sections.
- **Missing terms** (must-haves first) with a one-tap *Copy list*, and what's already covered.
- **"Not relevant" ×** on any term to drop a false positive from the score; restore any time.
- **Resume checks** — length, contact details, profile link, standard headings, % of lines with numbers, action verbs,
  weak phrases ("responsible for"), clichés, first-person words, and years of experience vs what the job asks.
- **Write it for me** — tailored summary, sharper bullets (before/after), cover letter, interview prep.
  - *Template mode (no key, offline):* drafts built from your own resume + match results, with `[placeholders]`.
  - *AI mode (bring your own Anthropic key):* fully tailored rewrites from Claude Haiku 5.5 (or Sonnet 5.6), told never to invent experience.
- **Application tracker** — save each job with its score, missing skills, link, notes and status
  (Saved → Applied → Interviewing → Offer / Rejected). Export JSON/CSV, import JSON.

**Who it's for:** job seekers — especially freshers and early-career people in India sending dozens of applications on
Naukri, LinkedIn and company sites — who want to tailor each resume without paying for a "resume scanner" or uploading
their personal details to one.

## How to use
1. Paste the full job description (title, responsibilities, requirements, nice-to-haves).
2. Paste your resume or upload a text-based PDF. Tick *Remember my resume* so you only do this once.
3. Press **Check my match**. Add missing skills you genuinely have — using the job's exact wording.
4. Use **Write it for me** for drafts; **Save to tracker** to keep the job.
5. Optional: add your Anthropic API key on the **AI key** tab for AI-written versions.

## Privacy
Everything runs in the browser. Resume, drafts, tracker and API key live in `localStorage` on this device.
The only network call is the optional, explicit AI request straight from your browser to `api.anthropic.com`.

## Tech notes
- Vanilla HTML/CSS/ES modules, no build step. `analyzer.js` is pure and runs in Node too.
- Keyword extraction: ~250-entry skills dictionary with synonyms (JS ↔ JavaScript, k8s ↔ Kubernetes, PowerBI ↔ Power BI),
  context rules for ambiguous words (Go, R, Word, REST, PR), capitalised tool names, and repeated 1–2-word phrases.
  Lines are tagged must / nice / other from headings ("Requirements", "Nice to have", "About us") and words ("must", "preferred").
- PDF text extraction with bundled [pdf.js](https://mozilla.github.io/pdf.js/) 4.4.168 (Apache-2.0), lazy-loaded and cached for offline use.
- AI: Anthropic Messages API from the browser with `anthropic-dangerous-direct-browser-access: true`.
- PWA: manifest + service worker (network-first for the page, cache-first for assets).

## Ideas for v2
- .docx import; side-by-side resume view with missing keywords highlighted where they'd fit.
- Per-field skill packs (nursing, teaching, CA/finance, civil engineering).
- Follow-up reminders (.ics) for applications; "applied this week" streaks.
- Multiple saved resume versions and "which version fits this job best".
