# Ideas log

Every night's candidates, scores (1–5 on usefulness / zero-signup / one-night quality / audience clarity / differentiation) and the pick.


## 2026-12-21

Research: news.ycombinator.com, betalist.com were unreachable from the build sandbox (network allowlist); used web search instead.
Signal: a run of Show HN / Product Hunt launches for local-first, privacy-first personal finance tools
(Finsight, Budgetist, Fungible, FinFortress) — people want money tools with no cloud and no login.

| Candidate | Use | Zero-signup | One-night | Audience | Diff | Total |
|---|---|---|---|---|---|---|
| **Hisaab** — group expense splitter with min-payment settle-up + UPI links/QR, data in share link | 5 | 5 | 5 | 5 | 4 | **24** |
| Subscription & renewal tracker with ₹ monthly burn + calendar export | 4 | 5 | 5 | 4 | 3 | 21 |
| Bank-statement CSV analyzer (local, categorises spends) | 4 | 5 | 3 | 4 | 3 | 19 |
| GST invoice generator for freelancers | 4 | 5 | 4 | 4 | 2 | 19 |

**Pick: Hisaab (web-app).** Splitwise-style apps now push paywalls and signups; nothing free does
"fewest payments + one-tap UPI + no account" in one place. Type: web-app (first build).

## 2026-12-22

Research: web search (Product Hunt daily/weekly leaderboards Dec 2026, Show HN productivity launches). Direct fetches of
betalist/HN/jsdelivr are blocked by the sandbox network policy.
Signal: Product Hunt's Dec 2026 leaders are AI tools that *complete work* (marketing agents, finance agents) rather than chat;
meanwhile the best-known resume/ATS scanners are paywalled and need you to upload your resume. Last night was a web-app for
friend groups, so tonight rotates to `ai-tool` and a different audience (job seekers).

| Candidate | Use | Zero-signup | One-night | Audience | Diff | Total |
|---|---|---|---|---|---|---|
| **Shortlist** — resume ↔ job-post keyword match + resume checks + BYO-key tailored rewrites + tracker | 5 | 5 | 4 | 5 | 4 | **23** |
| Meeting notes → action items & follow-up email (BYO key) | 4 | 5 | 5 | 4 | 2 | 20 |
| "Explain this bill/notice" — paste a confusing letter, get plain-language summary + deadlines | 4 | 5 | 4 | 4 | 3 | 20 |
| Fridge-to-meal planner with Indian pantry staples (BYO key) | 3 | 5 | 4 | 4 | 3 | 19 |

**Pick: Shortlist (ai-tool).** Useful every time someone applies for a job, and the non-AI part (keyword match + checks)
is genuinely valuable on its own, so it works fully without a key. Privacy angle (no upload) beats paid scanners.

## 2026-12-23

Research: web search (Show HN Dec 2026 extension launches — e.g. HN Power Tools; Product Hunt chrome-extension category —
focus/tab/meeting tools dominate). Direct fetches of HN/betalist are blocked by the sandbox network policy.
Signal: browser extensions that remove a small, repeated annoyance where you already are keep launching and getting upvoted.
Last two nights were web-app (friend groups) and ai-tool (job seekers), so tonight rotates to `chrome-extension` and a new
audience: remote workers/freelancers dealing with other time zones.

| Candidate | Use | Zero-signup | One-night | Audience | Diff | Total |
|---|---|---|---|---|---|---|
| **Hourbridge** — select a time on any page → your time (DST-honest), popup world clocks + who's-awake planner | 5 | 5 | 5 | 5 | 4 | **24** |
| Clean-link copier (strips utm/fbclid/si= tracking from copied URLs) | 4 | 5 | 5 | 3 | 2 | 19 |
| Mindful site gate — pause screen + daily minute budget for distracting sites | 4 | 5 | 4 | 4 | 2 | 19 |
| “Worth it?” — shows prices on shopping sites as hours of your work | 3 | 5 | 4 | 4 | 3 | 19 |

**Pick: Hourbridge (chrome-extension).** Daily pain for anyone with overseas clients; search-engine converters mean leaving
the page and miss DST labels, ranges and day flips. Needs no permissions to read sites by default (activeTab), no network at all.

## 2026-12-24

Research: web search (TrustMRR listings and micro-SaaS idea roundups; Show HN / Indie Hackers small-business launches like TaliiVue's
single-file freelancer revenue dashboard, BUS Core local-first shop ops). Direct fetches of HN/betalist are still blocked by the sandbox.
Signal: idea lists price tutor-management tools at $15–39/month (people pay for this). Meanwhile local-first, no-login small-business tools
keep launching. The last three nights were web-app, ai-tool and chrome-extension, so tonight is `micro-saas`, for a new audience: tutors and small class owners.

| Candidate | Use | Zero-signup | One-night | Audience | Diff | Total |
|---|---|---|---|---|---|---|
| **Feeroll**: tuition fee + attendance book, WhatsApp/UPI reminders, receipts, per-class billing | 5 | 5 | 5 | 5 | 4 | **24** |
| GST invoice & quotation maker for small businesses (CGST/SGST/IGST, UPI QR, PDF) | 4 | 5 | 4 | 4 | 3 | 20 |
| Subscription & renewal tracker with ₹ monthly burn + cancel-reminder calendar | 4 | 5 | 5 | 3 | 3 | 20 |
| Kirana udhaar (credit) ledger with WhatsApp nudges | 4 | 5 | 5 | 4 | 2 | 20 |

**Pick: Feeroll (micro-saas).** Recurring monthly pain for a huge, under-served Indian audience. Institute apps are heavy, paid and need
logins, and udhaar apps don't understand months, part-payments, per-class billing or attendance. Clear free/pro story for launch.

## 2026-12-25

Research: web search (Product Hunt Dec 2026 daily leaderboards; health launches like PlanEat AI, PeakRoutine and Vora Health; Show HN /
Indie Hackers local-first PWAs like Plika and LOCAMO single-file apps). Direct fetches of HN/betalist are still blocked by the sandbox.
Signal: health apps keep launching, but they are AI- and wearable-heavy, need accounts and target fitness. The everyday family job of
"did Papa take his BP tablet, and when do we need to buy more strips?" is still handled on paper and in WhatsApp. The last four nights were
web-app, ai-tool, chrome-extension and micro-saas, so the cycle restarts with `web-app`, for a new audience: people caring for parents and family.

| Candidate | Use | Zero-signup | One-night | Audience | Diff | Total |
|---|---|---|---|---|---|---|
| **Dosebook**: family medicine schedule, tick-off doses, stock countdown ("runs out Thu"), chemist refill list, calendar reminders, printable chart | 5 | 5 | 5 | 5 | 4 | **24** |
| Document expiry tracker (insurance, PUC, passport, licence, warranty) with .ics reminders | 4 | 5 | 5 | 4 | 3 | 21 |
| Electricity bill slab estimator by state + appliance usage | 3 | 5 | 3 | 4 | 3 | 18 |
| Shared grocery list with pantry "running low" memory | 4 | 4 | 4 | 4 | 2 | 18 |

**Pick: Dosebook (web-app).** It is used every day, several times a day. Pill-reminder apps need signups, show ads or are built for one
person. None of them handles a family's mix of strips (10/15), half tablets, "after food" timing and refills from the chemist in one place.
The days-left maths and the WhatsApp refill list are the differentiators.

## 2026-12-26

Research: web search (Product Hunt weekly roundup 2026-12-10, "AI agents move from chat to action"; Dec 9 daily leaderboard; BYOK browser
key wallets like Byoky and Keyquill showing that bring-your-own-key browser AI is now a normal pattern). Direct fetches of HN/betalist are still blocked by the sandbox.
Signal: AI launches are generic assistants that need accounts. Meanwhile everyone still forwards confusing bank, insurance, tax and electricity
letters to a "knowledgeable" relative and asks "what does this mean, and do I have to do anything?". Fake KYC/disconnection SMS scams are an
everyday Indian problem. The last four nights were web-app, ai-tool, chrome-extension, micro-saas and web-app, so tonight is `ai-tool`, for a new audience:
ordinary adults dealing with paperwork (salaried people, renters, small shop owners, first-time taxpayers).

| Candidate | Use | Zero-signup | One-night | Audience | Diff | Total |
|---|---|---|---|---|---|---|
| **Plainly**: paste or photograph any letter/bill/notice/SMS → plain-language summary, deadlines with days left, amounts, to-do list, jargon explained, scam check, reply draft; offline rule-based decoder without a key | 5 | 5 | 5 | 5 | 4 | **24** |
| Fridge-to-meal planner with Indian pantry staples (BYO key) | 3 | 5 | 4 | 4 | 3 | 19 |
| Meeting notes → action items & follow-up email (BYO key) | 4 | 5 | 5 | 4 | 2 | 20 |
| Complaint letter writer (consumer forum / bank ombudsman / airline) with escalation timeline | 3 | 5 | 4 | 4 | 4 | 20 |

**Pick: Plainly (ai-tool).** Everyone gets these letters every month. The offline mode is useful on its own: it finds dates (DD/MM aware),
"within 15 days" deadlines, ₹ amounts, reference numbers and ~80 jargon terms, and it flags scams. With a key, Claude reads photos and PDFs too.
Letters are saved with deadlines and can be added to the calendar as .ics files.

## 2026-12-27

Research: web search (Product Hunt's Chrome-extensions topic and the Dec 22, 2026 daily selection, which featured a shopping-honesty extension
that surfaces honest reviews on merchant sites). Direct fetches of HN/betalist are still blocked by the sandbox.
Signal: shopping-trust extensions keep launching, but they need accounts or servers. Meanwhile, Indian grocery and quick-commerce apps
show pack prices, with ₹/kg tiny or missing, and "combo/family packs" are often dearer per kg. The last four nights were chrome-extension, micro-saas, web-app and ai-tool,
so tonight is `chrome-extension`, for a new audience: everyday online shoppers. Yesterday's was adults dealing with paperwork.

| Candidate | Use | Zero-signup | One-night | Audience | Diff | Total |
|---|---|---|---|---|---|---|
| **Unitwise**: price per kg/L/piece on any shop page (selection card + whole-page badges ranked among similar products), multipack/MRP/free-extra aware parser, cross-shop compare list | 5 | 5 | 5 | 5 | 4 | **24** |
| Form-filler for repetitive Indian forms (address, PAN-free profile, college applications) | 3 | 5 | 4 | 4 | 3 | 19 |
| Reading-focus extension: strip clutter, show reading time + "resume where you left" per article | 3 | 5 | 5 | 3 | 2 | 18 |
| Tab-budget extension: caps open tabs, parks extras into a searchable list | 3 | 5 | 5 | 3 | 2 | 18 |

**Pick: Unitwise (chrome-extension).** Used every time someone shops online, which for most households means weekly. Existing unit-price
helpers are site-specific, abandoned or US-only, and none understands MRP vs selling price, "2 kg + 500 g free" or medicine strips.
It needs no network and only `activeTab`, so it is private by design.

## 2026-12-28

Research: web search (TrustMRR micro-SaaS analysis, which finds business tools reach $1,000 MRR more often than consumer ones; Product Hunt
invoicing/quote launches, a saturated space; home-baker costing tools). Paid "home baker business kits" (costing sheet + order tracker + P&L) sell
in India via creator storefronts, and iOS cake-costing apps exist. But none is a free web/PWA that works with ₹, WhatsApp orders, advance payments,
UPI and a combined shopping list. Direct fetches of HN/betalist are still blocked by the sandbox.
The last four nights were micro-saas, web-app, ai-tool and chrome-extension, so tonight is `micro-saas`, for a new audience: home bakers and home food sellers.
Yesterday's was online shoppers.

| Candidate | Use | Zero-signup | One-night | Audience | Diff | Total |
|---|---|---|---|---|---|---|
| **Ovenbook**: recipe costing → fair price (ingredients, packaging, gas, your time, profit; breakdown that adds up), order book with advances/balance, WhatsApp confirmation + UPI QR, shopping list for upcoming orders, monthly profit | 5 | 5 | 5 | 5 | 4 | **24** |
| Small-landlord rent book (rent due, deposit, agreement expiry, rent receipts) | 4 | 5 | 5 | 4 | 3 | 21 |
| Salon/parlour appointment book with WhatsApp reminders | 4 | 5 | 4 | 4 | 3 | 20 |
| Quote/estimate maker for contractors (painters, carpenters) | 3 | 5 | 5 | 4 | 2 | 19 |

**Pick: Ovenbook (micro-saas).** Home bakers, cloud kitchens and tiffin sellers ask "what should I charge?" for every new item, and they take orders
on WhatsApp with advances they can't keep track of. The costing maths (cost per gram/ml/piece from pack price, profit as % of price, shown both ways),
plus a shopping list built from upcoming orders, is the differentiator. There is a clear free/pro story.

## 2026-12-29

Research: a web search of Product Hunt New Year launches found the habit/resolution trackers that crowd every late December (Resolutions, HaBucket, many "habit tracker" launches),
a saturated space. Direct fetches of HN/betalist are still blocked by the sandbox. Signal: early January is when people "get their life in order", but what actually costs
households money is the dates they forget, like a lapsed PUC (fine), insurance after expiry (no-claim bonus lost, inspection needed), warranties that end just before a fault,
and AC/RO services skipped. These live on paper and in memory, and generic to-do apps don't understand "every 6 months from last done" or "1 year from purchase".
The last four nights were micro-saas, chrome-extension, ai-tool and web-app, so tonight is `web-app`, for a new audience: households and vehicle owners. Yesterday's was home bakers.

| Candidate | Use | Zero-signup | One-night | Audience | Diff | Total |
|---|---|---|---|---|---|---|
| **Nextdue**: household renewals/services/warranties: expires-once vs repeats, purchase-date + validity maths, mark done/renewed with history, 12-month ₹ renewal budget, .ics reminders, WhatsApp share | 5 | 5 | 5 | 5 | 4 | **24** |
| New-year habit tracker | 4 | 5 | 5 | 4 | 1 | 19 |
| Small-landlord rent book (rent due, deposit, agreement expiry, receipts) | 4 | 5 | 5 | 3 | 3 | 20 |
| Annual subscriptions audit (what you pay for, cancel-by dates) | 4 | 5 | 5 | 4 | 3 | 21 |

**Pick: Nextdue (web-app).** Every household has these dates, and missing one costs real money. The "what will renewals cost this year" view turns it from a reminder list into a budget.

## 2026-12-30

Research: a web search of Product Hunt study-tool launches found a crowded field of "notes → flashcards/quiz" AI apps (Infinite Study AI, Masterly, StudyMAX, Learnee).
All of them need an account and most sell a subscription. None knows when your exam is, and none works offline. Direct fetches of HN/betalist are still blocked by the sandbox.
Signal: late December to February is revision season in India (CBSE/state board pre-boards and boards in Feb–Mar, JEE Main in Jan, semester exams).
Students revise from notes and textbook pages, but they re-read instead of testing themselves, and spaced-repetition apps (Anki-style) feel too hard to set up.
The last four nights were web-app, micro-saas, chrome-extension and ai-tool, so tonight is `ai-tool`, for a new audience: school, college and competitive-exam students.
Yesterday's was households.

| Candidate | Use | Zero-signup | One-night | Audience | Diff | Total |
|---|---|---|---|---|---|---|
| **Recallpad**: notes or a textbook photo → flashcards and MCQs (Claude BYOK; an offline rule-based card maker handles "Term: definition", "X is called Y", dates and numbers, and lists), with exam-date-aware spaced repetition, a daily target to finish before the exam, a sample deck, and CSV/JSON import and export | 5 | 5 | 5 | 5 | 4 | **24** |
| Meeting notes → action items and follow-up email (AI) | 3 | 5 | 5 | 3 | 2 | 18 |
| Fridge photo → 3 dinner ideas with what to buy (AI) | 3 | 5 | 5 | 4 | 2 | 19 |
| WhatsApp customer-reply drafter for small shops (AI) | 4 | 5 | 4 | 4 | 3 | 20 |

**Pick: Recallpad (ai-tool).** Students use it every day during exam season. The offline card maker makes it useful without a key.
The exam date drives the scheduler: no review is ever set after the exam, and it shows "N cards/day to be ready".
These are the gaps in the subscription study apps.

## 2026-12-31

Research: a web search of Product Hunt's Chrome-extensions topic found late-2026 launches dominated by AI new-tab workspaces (BaseTab AI), in-line AI writing assistants (ClarifierAI) and time trackers/site blockers, which are saturated. Direct fetches of HN/betalist are still blocked by the sandbox.
Signal: January–April is peak job-switch season in India (post-appraisal moves, campus placements, continuing tech layoffs). Job seekers apply across LinkedIn, Naukri, Indeed and careers pages, then lose track of what they applied to and never follow up. Existing trackers (Huntr/Teal-style) need an account, push paid plans and are US-centric (no LPA, no Naukri).
The last four nights were chrome-extension, micro-saas, web-app and ai-tool, so tonight is `chrome-extension`, for a new audience: job seekers. Yesterday's was students.

| Candidate | Use | Zero-signup | One-night | Audience | Diff | Total |
|---|---|---|---|---|---|---|
| **Applylog**: one-click save of any job posting (schema.org JobPosting + title heuristics), status pipeline with dated history, follow-up reminders + drafted note, interview .ics, "no reply in 21 days", LPA/₹-month salary checks, badge count, CSV/JSON, web/PWA version | 5 | 5 | 5 | 5 | 4 | **24** |
| Reading-time/"read later" queue with highlights | 3 | 5 | 4 | 3 | 2 | 17 |
| Form autofill for repetitive job application fields | 4 | 5 | 3 | 4 | 3 | 19 |
| Meeting-link timezone converter on any page | 3 | 5 | 5 | 3 | 2 | 18 |

**Pick: Applylog (chrome-extension).** During a search, job seekers use it daily. It reads structured data that job pages already publish, so saving is one click with only `activeTab`. The follow-up nudges and the "no reply" closure are things spreadsheets never do.

## 2027-01-01

Research: a web search for Indian rent and PG management apps found RentOk, PG Manager, TrackMyPG (₹299/month), UrbanRento and Bhada.
All of them are account-based, most are subscriptions, and most target PG operators with many beds. Direct fetches of HN/betalist are still blocked by the sandbox.
Signal: January to March is when salaried tenants must submit HRA rent receipts to their employer for tax proofs, so landlords get "please send receipts for Apr–Dec" messages.
A small landlord with 1–6 rooms or flats tracks rent, sub-meter electricity readings and deposits in a notebook, does the meter maths by hand, and forgets when the 11-month agreement ends.
The last four nights were chrome-extension, ai-tool, web-app and micro-saas, so tonight is `micro-saas`, for a new audience: small landlords and PG owners.
Yesterday's was job seekers.

| Candidate | Use | Zero-signup | One-night | Audience | Diff | Total |
|---|---|---|---|---|---|---|
| **Kirayabook**: small-landlord rent book with monthly bills (rent + sub-meter electricity from readings × ₹/unit + water/maintenance, a breakdown that adds up), part payments with a running balance, a WhatsApp reminder with a UPI link and QR, printable rent receipts (HRA-ready, financial-year range, PAN rule), deposit and 11-month agreement-expiry alerts, CSV/JSON | 5 | 5 | 5 | 5 | 4 | **24** |
| Salon/parlour appointment book with WhatsApp reminders | 4 | 5 | 4 | 4 | 3 | 20 |
| Quote/estimate maker for contractors (painters, carpenters, electricians) | 3 | 5 | 5 | 4 | 3 | 20 |
| Society maintenance collection tracker (RWA treasurer) | 4 | 5 | 4 | 3 | 3 | 19 |

**Pick: Kirayabook (micro-saas).** It is used every month, it is timed for HRA-receipt season, and the electricity sub-meter maths is the step landlords do by hand and argue about.
It has a clear pro tier (tenant links, auto-reminders, sync).

## 2027-01-02

Research: a web search of Show HN personal-finance launches (Trackm, Budgetist, Treasury, Canopy Wealth) found mostly full budgeting and expense apps. Several need bank linking (Plaid) or an account, and none is India-aware.
A search of Product Hunt habit-tracker launches found a saturated field: a dozen near-identical habit trackers since December 2025, so a New Year habit tracker would be crowded.
Signal: the first week of January is when people set money resolutions ("save for the Goa trip", "build an emergency fund", "stop the annual insurance premium being a shock").
These are target-by-a-date goals. Budget apps track past spending but don't answer "how much do I put aside each month, and can I afford all my goals at once?". People keep separate RDs or mental "jars" and lose track.
The last four nights were web-app, ai-tool, chrome-extension and micro-saas, so tonight is `web-app`, for a new audience: young salaried earners and couples making New Year savings plans. Yesterday's was small landlords.

| Candidate | Use | Zero-signup | One-night | Audience | Diff | Total |
|---|---|---|---|---|---|---|
| **Goaljar**: savings jars with a target and a date, a steady monthly instalment (this month: planned / put in / to go), "was ₹X/month, now ₹Y" drift status, a monthly budget check that fills jars in priority order and shows realistic finish dates when you can't fund everything (the totals add up), a payday checklist, a deposit/withdrawal log, yearly-repeat jars (insurance, school fees), an amount parser ("1.5 lakh", "50k"), CSV/JSON | 5 | 5 | 5 | 5 | 4 | **24** |
| New-year habit tracker | 4 | 5 | 5 | 4 | 1 | 19 |
| Weekly Indian meal planner + grocery list | 4 | 5 | 4 | 4 | 3 | 20 |
| Old vs new tax regime + investment-proof planner | 4 | 5 | 3 | 4 | 3 | 19 (slab facts for FY 2026-27 uncertain) |
| Subscriptions audit (cancel-by dates, yearly total) | 4 | 5 | 5 | 4 | 2 | 20 (overlaps Nextdue) |

**Pick: Goaljar (web-app).** It is timed for New Year money resolutions, used on every payday, and answers the question budget apps skip: "can I afford all my goals by their dates, and if not, when will each be ready?"
