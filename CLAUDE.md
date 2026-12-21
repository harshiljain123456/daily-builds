# Daily Builds — nightly playbook

This repo ships **one new, genuinely useful, everyday tool per night**. The nightly cloud agent
starts with no memory: everything it needs is in this file, `builds.json` and `apps/`.
Work fully autonomously. Do not ask questions or wait for approval. Finish end to end.

## 1. Pick tonight's idea (≈15% of effort)

1. Read `builds.json` and `docs/ideas-log.md`. Never repeat an idea, and don't ship the same
   `type` or the same audience three nights in a row.
2. Research what's in demand right now (use web search / fetch if available):
   - https://betalist.com (new startups), https://trustmrr.com (startups with verified revenue — what people pay for),
     https://www.producthunt.com, https://news.ycombinator.com/show, r/SideProject, r/InternetIsBeautiful.
   - Everyday pain points: money, time, health, cooking, study, work, travel, home, parenting,
     small business, freelancers, students, creators, developers, Indian users (UPI, GST, IST, ₹).
3. Score 3–5 candidates on: daily usefulness, works with zero signup, can be excellent in one night,
   clear audience, not already a free best-in-class tool (or clearly better / more focused than it).
   Pick the winner. Append all candidates + scores + the pick to `docs/ideas-log.md`.
4. Rotate types across nights: `web-app`, `ai-tool`, `chrome-extension`, `micro-saas`.

Never build a copy of a specific existing product (its name, branding, look). Build an original take.
Nothing that collects real credentials/payments, impersonates anyone, or targets real people.

## 2. Build it (≈65% of effort)

Folder: `apps/YYYY-MM-DD-<slug>/` (date in Asia/Kolkata).

Hard requirements for every type:
- **Works instantly from GitHub Pages**: static files only, no build step needed to run.
  Vanilla HTML/CSS/JS or ES modules from a CDN (esm.sh / jsdelivr) are fine. No backend.
- Data stays on the device (localStorage / IndexedDB), with export/import (JSON or CSV) where there is data.
- Mobile-first, responsive, light + dark mode, keyboard accessible, real empty states, no lorem ipsum.
- Installable PWA when it's a tool people return to (manifest.json + small service worker for offline).
- Polished, distinctive visual design — not a default template. Fast: no heavy frameworks unless needed.
- `README.md` in the folder: what it does, who it's for, how to use, tech notes, ideas for v2.

Per type:
- `web-app` — a complete single-purpose tool (`index.html` at the folder root).
- `ai-tool` — bring-your-own-key: user pastes their own Anthropic (or OpenAI) API key, stored only in
  localStorage, clearly explained. For Anthropic browser calls use header
  `anthropic-dangerous-direct-browser-access: true` and model `claude-haiku-5-5` (cheap) or `claude-sonnet-5-5`.
  Must also have a useful non-AI fallback / demo mode so it works without a key.
- `chrome-extension` — Manifest V3 source in `extension/`, plus `extension.zip` of that folder,
  plus an `index.html` landing page with screenshots/explanation and step-by-step "Load unpacked" install.
- `micro-saas` — the working tool **plus** `launch.html`: landing page with hero, problem, features,
  pricing idea (free / pro tiers in ₹ and $), FAQ. Add `LAUNCH.md`: target audience, where to find them,
  BetaList/Product Hunt blurb, 5 social posts, monetization notes.

Every app also gets `LAUNCH.md` with: one-line pitch, audience, 3 places to share it.

## 3. Verify (≈10% of effort)

- Open the page headlessly if a browser is available (`npx playwright` or similar) and check there are
  no console errors and the main flow works. Otherwise at least lint the JS with `node --check` on
  extracted scripts and validate JSON files.
- **Think like a non-technical user, not the developer.** For every input, ask "what would a normal
  person type here, and what do they expect to see?" Inputs whose meaning is ambiguous (ratios vs %,
  units, currency, time zones) must be labelled explicitly and validated with a live, plain-language
  status (e.g. "65.5% over — must total 100%"). Totals shown to the user must visibly add up.
  (Lesson from Hisaab: users typed percentages into a "shares" field and thought the maths was wrong.)
- Click through every button in both "new" and "edit" states; check `hidden` elements are actually hidden.
- Check every link and asset path is relative and works under `https://<user>.github.io/daily-builds/`.

## 4. Publish (≈10% of effort)

1. Prepend an entry to `builds.json` (keep valid JSON):
   ```json
   {"date":"YYYY-MM-DD","slug":"...","name":"...","type":"web-app|ai-tool|chrome-extension|micro-saas",
    "tagline":"one line","audience":"who it's for","path":"apps/YYYY-MM-DD-slug/","inspiration":"what research led here"}
   ```
2. Commit with message `build: <name> (YYYY-MM-DD)` and push.
   - First try `git push origin HEAD:main`.
   - If pushing to main is refused, push your branch as-is (`claude/...`). The `auto-merge` workflow
     merges `claude/**` branches into main and deploys. Do not open a PR.
3. Deployment and the Telegram/Discord notification are done by GitHub Actions — not by you.

## 5. Final report

End with a short summary: the idea, why it was picked, who it's for, and the live URL
`https://<owner>.github.io/<repo>/apps/YYYY-MM-DD-slug/` (owner/repo from `git remote get-url origin`).
