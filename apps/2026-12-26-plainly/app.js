/* Plainly: understand any letter, bill or notice. All logic runs in the browser. */
(() => {
'use strict';

// ---------- tiny helpers ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const todayISO = () => isoOf(new Date());
const addDays = (iso, n) => { const d = dateOf(iso); d.setDate(d.getDate() + n); return isoOf(d); };
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MON3 = MONTHS.map(m => m.slice(0, 3));
const fmtDate = iso => dateOf(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const daysBetween = (a, b) => Math.round((dateOf(b) - dateOf(a)) / 86400000);
function leftLabel(iso) {
  const n = daysBetween(todayISO(), iso);
  if (n < 0) return { text: n === -1 ? 'yesterday (passed)' : `${-n} days ago (passed)`, cls: 'past' };
  if (n === 0) return { text: 'today', cls: 'soon' };
  if (n === 1) return { text: 'tomorrow', cls: 'soon' };
  if (n <= 3) return { text: `in ${n} days`, cls: 'soon' };
  if (n <= 10) return { text: `in ${n} days`, cls: 'near' };
  return { text: `in ${n} days`, cls: 'far' };
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600);
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied'); }
  catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('Copied'); }
}

// ---------- storage ----------
const KEY_STORE = 'plainly.apikey';
const DATA_STORE = 'plainly.v1';
function load() {
  try { const d = JSON.parse(localStorage.getItem(DATA_STORE)); if (d && Array.isArray(d.letters)) return d; } catch {}
  return { letters: [], settings: { dateOrder: 'dmy', lang: 'simple English', model: 'claude-haiku-5-5', wantReply: true } };
}
let db = load();
const save = () => { try { localStorage.setItem(DATA_STORE, JSON.stringify(db)); } catch { toast('Could not save: storage is full'); } };
const getKey = () => localStorage.getItem(KEY_STORE) || '';

// ---------- knowledge ----------
const GLOSSARY = [
  ['arrears', 'Money you owed earlier that is still unpaid, carried into this bill.'],
  ['outstanding', 'The amount still unpaid right now.'],
  ['overdue', 'The due date has passed and it is still unpaid.'],
  ['due date', 'The last day to pay without a late fee.'],
  ['grace period', 'Extra days after the due date when you can still pay, usually without losing cover or service.'],
  ['late payment surcharge', 'An extra charge added because the bill was paid late.'],
  ['LPS', 'Late payment surcharge: an extra charge for paying late.'],
  ['surcharge', 'An extra charge added on top of the normal amount.'],
  ['disconnection', 'They plan to cut the supply or service.'],
  ['reconnection charges', 'A fee to restore the service after it was cut.'],
  ['security deposit', 'Refundable money held by the company in case you don’t pay.'],
  ['consumer number', 'Your account number with the electricity/water/gas company. Needed to pay online.'],
  ['sanctioned load', 'The maximum electricity (in kW) your connection is approved for.'],
  ['fixed charges', 'A monthly charge you pay even if you use nothing.'],
  ['minimum amount due', 'The smallest payment that avoids a late fee. Interest is still charged on the rest, so pay the total if you can.'],
  ['total amount due', 'Everything you owe on this statement. Paying this avoids interest.'],
  ['statement date', 'The day this bill was made. Spending after this goes into next month’s bill.'],
  ['billing cycle', 'The period of days this bill covers.'],
  ['finance charges', 'Interest charged because the full amount wasn’t paid.'],
  ['EMI', 'Equated monthly instalment: the fixed amount you pay every month on a loan.'],
  ['foreclosure', 'Paying off the whole loan early. There may be a charge for this.'],
  ['prepayment', 'Paying part of a loan back early to reduce interest.'],
  ['NACH', 'An auto-debit mandate that lets a company take money from your bank account on a schedule.'],
  ['ECS', 'Electronic clearing service: an older form of automatic bank debit.'],
  ['auto-debit', 'Money taken from your account automatically on a set date.'],
  ['bounce charges', 'A fee because an auto-debit or cheque failed for lack of balance.'],
  ['penal interest', 'Extra interest charged as a penalty for late or missed payments.'],
  ['penal charges', 'A penalty fee for breaking the terms, e.g. paying late.'],
  ['moratorium', 'A period when you are allowed to pause payments (interest usually still adds up).'],
  ['CIBIL', 'Your credit score bureau. Late payments lower your score and make future loans harder.'],
  ['credit score', 'A number (300–900) that shows lenders how reliably you repay.'],
  ['re-KYC', 'Re-confirming your identity documents with the bank. Done in the branch or the official app, never via an SMS link.'],
  ['KYC', 'Know Your Customer: proving your identity (Aadhaar, PAN etc.) to a bank or company.'],
  ['nominee', 'The person who receives the money or benefit if the account/policy holder dies.'],
  ['premium', 'The amount you pay for insurance cover.'],
  ['sum insured', 'The maximum the insurer will pay in a policy year.'],
  ['sum assured', 'The amount a life insurance policy pays out.'],
  ['deductible', 'The part of a claim you pay yourself before insurance pays.'],
  ['co-payment', 'A fixed share (e.g. 10%) of every claim that you must pay yourself.'],
  ['waiting period', 'Time after buying a policy before certain illnesses are covered.'],
  ['no claim bonus', 'A reward (more cover or a lower premium) for not claiming in a year. Lost if the policy lapses.'],
  ['NCB', 'No claim bonus: a reward for not claiming, lost if you renew late.'],
  ['lapse', 'The policy stops being active because the premium wasn’t paid in time.'],
  ['revival', 'Restarting a lapsed policy, usually with a fee and sometimes a medical check.'],
  ['free-look period', 'Days after buying a policy when you can cancel it for a refund.'],
  ['TPA', 'Third-party administrator: the company that processes health insurance claims for the insurer.'],
  ['cashless', 'The insurer pays the hospital directly, so you don’t pay upfront (for covered costs).'],
  ['reimbursement', 'You pay first, then claim the money back with bills.'],
  ['exclusions', 'Things the policy does not cover.'],
  ['intimation', 'An official notice that informs you of something (e.g. the result of tax processing).'],
  ['143(1)', 'Income-tax section: the automatic check of your return. It shows if you owe tax, get a refund, or are all square.'],
  ['demand notice', 'An official letter saying you must pay an amount.'],
  ['TDS', 'Tax deducted at source: tax already cut from your salary or payment and paid to the government for you.'],
  ['Form 16', 'Certificate from your employer showing salary and TDS for the year.'],
  ['26AS', 'Your tax credit statement: every TDS and tax paid against your PAN.'],
  ['AIS', 'Annual Information Statement: what the tax department knows about your income, interest and big spends.'],
  ['ITR', 'Income tax return: the yearly form where you report income and tax.'],
  ['assessment year', 'The year after the financial year in which income is taxed (FY 2025-26 → AY 2026-27).'],
  ['financial year', 'April 1 to March 31 in India.'],
  ['rectification', 'A request to correct a mistake in a tax order or return.'],
  ['PAN', 'Permanent Account Number: your 10-character tax ID.'],
  ['GSTIN', 'A business’s 15-character GST registration number.'],
  ['input tax credit', 'GST already paid on purchases that a business can subtract from GST it owes.'],
  ['show cause notice', 'You are asked to explain in writing why action should not be taken against you. Reply before the deadline.'],
  ['adjudication', 'An official decision on a dispute or case.'],
  ['hereinafter', 'From now on in this document (“hereinafter called the Tenant” = we’ll just say “Tenant”).'],
  ['aforesaid', 'Mentioned earlier.'],
  ['notwithstanding', 'Even though / regardless of.'],
  ['without prejudice', 'Said to try to settle; can’t be used as an admission in court.'],
  ['legal notice', 'A formal warning before someone goes to court. Talk to a lawyer and reply in time.'],
  ['lessor', 'The owner who gives the property on lease (landlord).'],
  ['lessee', 'The person who takes the property on lease (tenant).'],
  ['licensor', 'The owner giving permission to use the property (landlord, in leave & licence agreements).'],
  ['licensee', 'The person allowed to use the property (tenant, in leave & licence agreements).'],
  ['lock-in period', 'A minimum time you can’t leave without paying a penalty.'],
  ['notice period', 'How much warning you must give before leaving or ending the agreement.'],
  ['escalation', 'A planned increase (e.g. rent goes up 5% each year), or raising a complaint to a higher level.'],
  ['indemnify', 'You agree to pay for losses or claims caused by you.'],
  ['liable', 'Legally responsible (usually to pay).'],
  ['jurisdiction', 'Which court or city’s courts handle disputes.'],
  ['pro rata', 'Proportionally: only for the part of the period used.'],
  ['accrued', 'Built up over time (e.g. interest accrued).'],
  ['waiver', 'Giving up a charge or right (e.g. late fee waiver).'],
  ['remittance', 'Money sent/transferred.'],
  ['beneficiary', 'The person or account receiving money.'],
  ['UTR', 'Unique transaction reference: the ID of a bank transfer. Quote it when a payment goes missing.'],
  ['chargeback', 'Asking your bank/card to reverse a payment you dispute.'],
  ['full and final settlement', 'Your last payment from an employer after you leave: salary, leave encashment, etc.'],
  ['gratuity', 'A lump sum employers pay after 5+ years of service.'],
  ['relieving letter', 'A letter from your employer confirming you have left and handed over.'],
  ['probation', 'A trial period at a new job.'],
  ['CTC', 'Cost to company: your total pay package including things you don’t get as cash.'],
  ['UAN', 'Universal account number for your provident fund (PF).'],
  ['ombudsman', 'A free, independent official who handles complaints if the company doesn’t fix them.'],
  ['grievance officer', 'The company person you must complain to before going to the ombudsman.'],
  ['acknowledgement', 'Proof that something was received (keep it).'],
  ['encl.', 'Enclosure: documents attached with the letter.'],
  ['e-challan', 'An electronic traffic fine. Check and pay only on the official Parivahan/state site.'],
  ['DIN', 'Document identification number: proves a tax notice is genuine. Verify it on the e-filing site.'],
  ['u/s', '“Under section”: which law section the letter is using.'],
  ['ex-gratia', 'A payment made as goodwill, not because it is legally owed.'],
  ['bona fide', 'Genuine, in good faith.'],
  ['subject to', 'Only if / depending on the condition that follows.']
];
const GLOSS_RE = GLOSSARY.map(([t, m]) => {
  const body = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[- ]/g, '[- ]?');
  const caseSensitive = /^[A-Z0-9]{2,5}$/.test(t);
  return { term: t, meaning: m, re: new RegExp(`(?<![\\w-])${body}(?![\\w])`, caseSensitive ? 'g' : 'gi') };
});

const URGENT = ['final notice', 'final reminder', 'last reminder', 'last date', 'disconnection', 'disconnected', 'legal action', 'legal proceedings', 'penalty', 'late fee', 'overdue', 'suspended', 'blocked', 'summons', 'show cause', 'demand notice', 'recovery proceedings', 'repossession', 'will lapse', 'terminated', 'termination', 'warrant', 'immediately', 'urgent', 'deactivated'];
const URGENT_RE = new RegExp(`\\b(${URGENT.map(w => w.replace(/ /g, '\\s+')).join('|')})\\b`, 'gi');

const KINDS = [
  { id: 'power', label: 'Electricity / utility bill', words: ['electricity', 'kwh', 'units consumed', 'consumer no', 'consumer number', 'meter', 'discom', 'power supply', 'sanctioned load', 'water bill', 'gas bill', 'bescom', 'msedcl', 'tata power', 'adani electricity', 'bses'], tips: ['Pay only through the official app/website, a bank UPI app using the biller list, or the office counter.'] },
  { id: 'phone', label: 'Phone / internet bill', words: ['broadband', 'postpaid', 'mobile number', 'data usage', 'airtel', 'jio', 'vodafone', 'bsnl', 'recharge', 'plan'], tips: ['Check the plan and any add-ons you didn’t ask for before paying.'] },
  { id: 'card', label: 'Credit card statement', words: ['credit card', 'minimum amount due', 'total amount due', 'statement date', 'card ending', 'credit limit', 'finance charges', 'reward points'], tips: ['Pay the total amount due, not just the minimum, to avoid ~40% yearly interest.'] },
  { id: 'loan', label: 'Bank / loan letter', words: ['loan', 'emi', 'account number', 'a/c', 'savings account', 'nach', 'ecs', 'bounce', 'penal', 'branch', 'kyc', 'ifsc', 'overdraft'], tips: ['Keep enough balance before the EMI date to avoid bounce charges.'] },
  { id: 'insurance', label: 'Insurance letter', words: ['policy', 'premium', 'insurer', 'insured', 'sum insured', 'sum assured', 'renewal', 'claim', 'no claim bonus', 'ncb', 'tpa', 'nominee', 'lapse'], tips: ['Renew before the expiry/grace date or you may lose your no-claim bonus and waiting-period benefits.'] },
  { id: 'tax', label: 'Income-tax / GST notice', words: ['income tax', 'income-tax', 'assessment year', 'pan', 'itr', '143(1)', 'tds', 'refund', 'demand', 'cpc', 'e-filing', 'gst', 'gstin', 'section 139', 'din'], tips: ['Log in to the official e-filing/GST portal yourself to see the notice. Don’t use links from SMS or email.'] },
  { id: 'legal', label: 'Legal notice', words: ['legal notice', 'advocate', 'my client', 'hereinafter', 'court', 'litigation', 'without prejudice', 'under instructions', 'cause of action', 'summons', 'plaintiff', 'respondent'], tips: ['Talk to a lawyer before replying, and reply within the time given.'] },
  { id: 'rent', label: 'Rent / housing letter', words: ['rent', 'landlord', 'tenant', 'lease', 'licensor', 'licensee', 'lock-in', 'society', 'maintenance charges', 'flat no', 'premises', 'vacate'], tips: ['Check what your rent/leave & licence agreement actually says before agreeing to changes.'] },
  { id: 'job', label: 'Job / HR letter', words: ['employee', 'employment', 'salary', 'ctc', 'notice period', 'probation', 'appraisal', 'relieving', 'full and final', 'gratuity', 'uan', 'pf ', 'hr department', 'offer letter'], tips: ['Get anything about money or your last day confirmed in writing (email is fine).'] },
  { id: 'medical', label: 'Hospital / medical bill', words: ['hospital', 'patient', 'admission', 'discharge', 'doctor', 'diagnosis', 'pharmacy', 'ipd', 'opd', 'uhid'], tips: ['Ask for an itemised bill and check it against what was actually done.'] },
  { id: 'school', label: 'School / college notice', words: ['school', 'student', 'parent', 'fee', 'tuition', 'examination', 'semester', 'admission', 'principal', 'term fee'], tips: ['Note the fee/form deadline and ask the office for a receipt.'] },
  { id: 'govt', label: 'Government / municipal notice', words: ['municipal', 'corporation', 'property tax', 'challan', 'e-challan', 'traffic', 'rto', 'aadhaar', 'passport', 'ward', 'tehsil', 'collector'], tips: ['Verify on the department’s official website (ends in .gov.in) before paying.'] },
  { id: 'parcel', label: 'Delivery / parcel message', words: ['parcel', 'courier', 'delivery', 'shipment', 'tracking', 'consignment', 'customs', 'india post'], tips: ['Track it on the courier’s own website using the order details from the shop.'] }
];

for (const k of KINDS) k.res = k.words.map(w => new RegExp(`(?<![\\w])${w.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')}(?![\\w])`, 'i'));

const SCAM_RULES = [
  { re: /\b(otp|one[- ]time password|cvv|upi pin|atm pin|m-?pin|net ?banking password)\b[\s\S]{0,80}\b(share|send|tell|provide|give|enter|reply)\b|\b(share|send|tell|provide|give|reply with)\b[\s\S]{0,40}\b(otp|cvv|pin|password)\b/i, w: 4, why: 'Asks for an OTP, PIN, CVV or password. Real banks and companies never ask for these.' },
  { re: /\b(anydesk|teamviewer|quick ?support|rustdesk|airdroid)\b/i, w: 4, why: 'Asks you to install a screen-sharing app. Scammers use these to control your phone and empty your account.' },
  { re: /\b(digital arrest|arrest warrant|narcotics|drugs (were )?found|cbi officer|police officer)\b/i, w: 4, why: 'Threatens arrest by phone or message. Police don’t do “digital arrests” or ask for money on calls.' },
  { re: /(bit\.ly|tinyurl|cutt\.ly|rb\.gy|is\.gd|shorturl|t\.ly|tiny\.cc|ow\.ly)\//i, w: 2, why: 'Uses a shortened link that hides where it really goes.' },
  { re: /https?:\/\/[^\s]+\.(xyz|top|click|info|online|site|live|buzz|icu|shop|vip|cc|tk)\b/i, w: 2, why: 'The link goes to an unusual web address, not the company’s official site.' },
  { re: /\b(kyc|pan|aadhaar|account|card|sim)\b[\s\S]{0,60}\b(block|blocked|suspend|suspended|deactivat\w*|expire[sd]?|closed)\b[\s\S]{0,120}(https?:\/\/|www\.|click|link|call)/i, w: 3, why: 'Says your account/KYC/card will be blocked unless you click a link or call. This is the most common bank scam.' },
  { re: /\b(disconnect\w*|cut off)\b[\s\S]{0,80}\b(tonight|today|within \d+ ?(hours?|hrs?)|9[:.]30\s?pm|10[:.]30\s?pm)\b|\b(tonight|today)\b[\s\S]{0,60}\bdisconnect\w*/i, w: 3, why: 'Threatens to cut your electricity within hours. Real power companies give written notice days in advance.' },
  { re: /\b(call|contact|whatsapp|message)\b[\s\S]{0,40}(\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/i, w: 2, why: 'Tells you to call or WhatsApp a personal mobile number instead of an official helpline.' },
  { re: /\b(you have won|lucky draw|lottery|jackpot|prize money|cash prize|selected for a reward)\b/i, w: 3, why: 'Says you won a prize you never entered for.' },
  { re: /\b(gift ?card|google play (card|code)|amazon (pay )?voucher|steam card)\b/i, w: 3, why: 'Asks for payment in gift cards. No real company or government office does this.' },
  { re: /\b(work from home|part[- ]time (job|work)|like (youtube )?videos)\b[\s\S]{0,80}\b(earn|daily|per day|income)\b/i, w: 3, why: 'An “easy money” job offer. These often end by asking you for a deposit.' },
  { re: /\b(refund|cashback|reward points?)\b[\s\S]{0,80}\b(click|link|claim|redeem|expire)/i, w: 2, why: 'Offers a refund or reward if you click a link. That is a common way to steal card details.' },
  { re: /\b(pay|transfer|send)\b[\s\S]{0,40}\b(processing|registration|release|clearance|customs) (fee|charge)/i, w: 3, why: 'Asks for a small “fee” to release money, a parcel or a prize.' },
  { re: /\bdear (customer|user|sir\/madam|valued customer)\b/i, w: 0.5, why: 'Generic greeting with no name. Real bills usually name you.' }
];

// ---------- the offline decoder ----------
const NUMWORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, sixty: 60, ninety: 90, fortnight: 14 };
const DEADLINE_WORDS = /(due|by|before|last date|on or before|deadline|expir\w*|valid (till|until|upto)|renew\w*|pay(able)?|no later than|latest by|till|until|ends?|lapse|disconnect\w*|reply|respond|submit|appear|hearing|within)\W*$/i;

function validYMD(y, m, d) { if (m < 1 || m > 12 || d < 1 || d > 31) return false; const t = new Date(y, m - 1, d); return t.getMonth() === m - 1 && t.getDate() === d; }
function monthIndex(s) { const i = MON3.indexOf(s.slice(0, 3).toLowerCase()); return i < 0 ? 0 : i + 1; }
function lineAround(text, start, end) {
  const a = Math.max(text.lastIndexOf('\n', start - 1) + 1, start - 90);
  let b = text.indexOf('\n', end); if (b < 0) b = text.length; b = Math.min(b, end + 90);
  return text.slice(a, b).replace(/\s+/g, ' ').trim();
}

function findDates(text, order, received) {
  const out = [];
  const push = (m, y, mo, d, how) => {
    if (y < 100) y += 2000;
    if (!validYMD(y, mo, d)) return;
    out.push({ start: m.index, end: m.index + m[0].length, iso: `${y}-${pad(mo)}-${pad(d)}`, raw: m[0], how });
  };
  let m;
  const num = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4}|\d{2})\b/g;
  while ((m = num.exec(text))) {
    let a = +m[1], b = +m[2], y = +m[3];
    let d, mo, how = 'exact';
    if (a > 12 && b <= 12) { d = a; mo = b; }
    else if (b > 12 && a <= 12) { d = b; mo = a; }
    else if (order === 'mdy') { mo = a; d = b; if (a !== b) how = 'order'; }
    else { d = a; mo = b; if (a !== b) how = 'order'; }
    push(m, y, mo, d, how);
  }
  const iso = /\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/g;
  while ((m = iso.exec(text))) push(m, +m[1], +m[2], +m[3], 'exact');
  const mon = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  const dMy = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-]+(?:of\\s+)?${mon}\\.?[\\s,\\-']+(\\d{4}|\\d{2})\\b`, 'gi');
  while ((m = dMy.exec(text))) push(m, +m[3], monthIndex(m[2]), +m[1], 'exact');
  const Mdy = new RegExp(`\\b${mon}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'gi');
  while ((m = Mdy.exec(text))) push(m, +m[3], monthIndex(m[1]), +m[2], 'exact');
  // relative: "within 15 days", "in seven working days"
  const rel = /\b(within|in|next|of)\s+(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|sixty|ninety|a fortnight)\s*(?:\(\d+\)\s*)?(working |business |calendar |clear )?(days?|weeks?|months?|hours?|hrs?)?\b/gi;
  while ((m = rel.exec(text))) {
    if (!m[4] && !/fortnight/i.test(m[2])) continue;
    const word = m[2].toLowerCase().replace('a ', '');
    let n = /^\d+$/.test(word) ? +word : NUMWORDS[word];
    if (!n) continue;
    let unit = (m[4] || 'days').toLowerCase();
    if (/fortnight/.test(word)) unit = 'days';
    if (/^h/.test(unit)) { n = Math.max(1, Math.ceil(n / 24)); unit = 'days'; }
    if (m[1].toLowerCase() === 'of' && !/date of|receipt/i.test(text.slice(m.index + m[0].length, m.index + m[0].length + 40))) continue;
    let iso2;
    if (/^w/.test(unit)) iso2 = addDays(received, n * 7);
    else if (/^m/.test(unit)) { const d = dateOf(received); d.setMonth(d.getMonth() + n); iso2 = isoOf(d); }
    else if (m[3] && /working|business/i.test(m[3])) { let d = dateOf(received), k = 0; while (k < n) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0 && d.getDay() !== 6) k++; } iso2 = isoOf(d); }
    else iso2 = addDays(received, n);
    out.push({ start: m.index, end: m.index + m[0].length, iso: iso2, raw: m[0], how: 'relative', relative: true });
  }
  // dedupe overlapping (keep first/longest)
  out.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept = []; let lastEnd = -1;
  for (const d of out) { if (d.start >= lastEnd) { kept.push(d); lastEnd = d.end; } }
  for (const d of kept) {
    const before = text.slice(Math.max(0, d.start - 70), d.start);
    d.deadline = d.relative || DEADLINE_WORDS.test(before.replace(/[:\-–—,(]+\s*$/, ' ').trimEnd() + ' ') || /due|last date|deadline|expir|pay by|valid till/i.test(before.slice(-45));
    d.context = lineAround(text, d.start, d.end);
  }
  return kept;
}

function parseAmount(s) { const n = parseFloat(s.replace(/[^\d.]/g, '')); return isFinite(n) ? n : 0; }
function findAmounts(text) {
  const out = []; let m;
  const re = /(?:(₹|rs\.?|inr|\$|usd|us\$)\s?(-?[\d,]+(?:\.\d{1,2})?)(?:\s?(\/-|lakh|lakhs|crore|cr|k)\b)?)|(?:\b([\d,]+(?:\.\d{1,2})?)\s?(\/-|rupees|rs\.?|inr)(?![a-z]))/gi;
  while ((m = re.exec(text))) {
    const cur = (m[1] || m[5] || '').toLowerCase();
    const numStr = m[2] || m[4];
    let val = parseAmount(numStr);
    if (!val) continue;
    const mult = (m[3] || '').toLowerCase();
    if (/lakh/.test(mult)) val *= 1e5; else if (/^(crore|cr)$/.test(mult)) val *= 1e7; else if (mult === 'k') val *= 1e3;
    const dollar = /\$|usd/.test(cur);
    const before = text.slice(Math.max(0, m.index - 60), m.index).toLowerCase();
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 30).toLowerCase();
    let label = 'Amount mentioned';
    const ctx = before + ' | ' + after;
    if (/reconnect/.test(before.slice(-40))) label = 'Reconnection fee';
    else if (/late (payment )?(fee|charge|surcharge)|penalty|penal|surcharge|bounce/.test(before.slice(-45) + after)) label = 'Late fee / penalty';
    else if (/minimum (amount )?due/.test(before)) label = 'Minimum due';
    else if (/refund/.test(ctx)) label = 'Refund to you';
    else if (/premium/.test(ctx)) label = 'Premium';
    else if (/(total|net|amount|bill|balance|sum)\s*(amount\s*)?(payable|due|outstanding)|outstanding|payable|amount due|total due|pay\b|demand|(charges|bill|dues|amount|fee|fees) of\s*$/.test(before)) label = 'Amount to pay';
    else if (/emi/.test(ctx)) label = 'EMI';
    else if (/deposit/.test(ctx)) label = 'Deposit';
    else if (/sum (insured|assured)|cover/.test(ctx)) label = 'Cover amount';
    else if (/(previous|last|arrears)/.test(before)) label = 'Earlier dues';
    else if (/paid|received/.test(before)) label = 'Already paid';
    const near = text.slice(Math.max(0, m.index - 45), Math.min(text.length, m.index + m[0].length + 30)).replace(/\s+/g, ' ').trim();
    out.push({ start: m.index, end: m.index + m[0].length, raw: m[0].trim(), value: val, dollar, label, context: '…' + near + '…' });
  }
  return out;
}
const money = (v, dollar) => dollar ? '$' + v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 2 });

function findRefs(text) {
  const out = []; const seen = new Set(); let m;
  const re = /\b(account|a\/c|acct|policy|ref(?:erence)?|consumer|customer|invoice|bill|loan|folio|case|notice|order|ticket|complaint|service request|sr|application|registration|ca|crn|uhid|din|challan|tracking|awb|claim|pan|gstin)\.?\s*(?:no\.?|number|num|id|#)?\s*[:\-#]?\s*([A-Z0-9][A-Z0-9\-\/]{3,}[0-9][A-Z0-9\-\/]*)/gi;
  while ((m = re.exec(text))) {
    const val = m[2].replace(/[\/\-]+$/, '');
    if (!/\d/.test(val) || seen.has(val)) continue;
    if (/^\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}$/.test(val)) continue;
    seen.add(val);
    const vs = m.index + m[0].lastIndexOf(m[2]);
    let label = m[1].toLowerCase();
    label = /^(pan|gstin|din|crn|uhid|awb|ca|sr|a\/c)$/.test(label) ? label.toUpperCase() : /^ref/.test(label) ? 'Reference' : label.replace(/^./, c => c.toUpperCase());
    out.push({ label, value: val, start: vs, end: vs + val.length });
  }
  return out.slice(0, 8);
}

function analyze(text, received, order) {
  const lower = text.toLowerCase();
  const dates = findDates(text, order, received);
  const amounts = findAmounts(text);
  const refs = findRefs(text);
  const terms = []; const termSpans = []; const seenT = new Set();
  for (const g of GLOSS_RE) {
    g.re.lastIndex = 0; let m;
    while ((m = g.re.exec(text))) {
      termSpans.push({ start: m.index, end: m.index + m[0].length, term: g.term, meaning: g.meaning });
      if (!seenT.has(g.term)) { seenT.add(g.term); terms.push({ term: g.term, meaning: g.meaning }); }
    }
  }
  // remove short terms already covered by longer ones (e.g. "KYC" inside "re-KYC")
  const flags = []; let m; URGENT_RE.lastIndex = 0;
  while ((m = URGENT_RE.exec(text))) flags.push({ start: m.index, end: m.index + m[0].length, word: m[0].toLowerCase() });
  const scamReasons = []; let scamScore = 0;
  for (const r of SCAM_RULES) { if (r.re.test(text)) { scamScore += r.w; scamReasons.push(r.why); } }
  const hasLink = /https?:\/\/|www\./i.test(text);
  const scam = scamScore >= 4 ? 'high' : scamScore >= 2 ? 'medium' : scamScore > 0 ? 'low' : 'none';
  // kind
  let best = null, bestScore = 0;
  for (const k of KINDS) {
    let s = 0; for (const r of k.res) if (r.test(text)) s += r.source.length > 12 ? 2 : 1;
    if (s > bestScore) { bestScore = s; best = k; }
  }
  const kind = bestScore >= 2 ? best : null;
  const today = todayISO();
  const deadlines = dates.filter(d => d.deadline);
  const upcoming = deadlines.filter(d => d.iso >= today).sort((a, b) => a.iso < b.iso ? -1 : 1);
  const next = upcoming[0];
  const uniqFlags = [...new Set(flags.map(f => f.word))];
  let urgency = 'low';
  const nextIn = next ? daysBetween(today, next.iso) : null;
  if (scam === 'high' || (nextIn !== null && nextIn <= 3) || uniqFlags.some(w => /legal|summons|show cause|warrant|disconnect|final/.test(w))) urgency = 'high';
  else if ((nextIn !== null && nextIn <= 14) || uniqFlags.length || deadlines.length) urgency = 'medium';
  // main amount
  const pay = amounts.filter(a => a.label === 'Amount to pay');
  const main = (pay.length ? pay : amounts.filter(a => !/Already paid|Cover amount|Refund/.test(a.label))).reduce((x, a) => (!x || a.value > x.value ? a : x), null);
  // actions
  const actions = [];
  if (scam === 'high' || scam === 'medium') actions.push('Don’t click links, call numbers or share any OTP from this message. Contact the company using the number on their official website, your card or an old bill.');
  if (main && next && scam !== 'high') actions.push(`Pay ${money(main.value, main.dollar)} by ${fmtDate(next.iso)} (${leftLabel(next.iso).text}). Check the amount in the official app or website first.`);
  else if (main && scam !== 'high' && main.label === 'Amount to pay') actions.push(`Check and pay ${money(main.value, main.dollar)} through the official app, website or counter.`);
  else if (next && scam !== 'high') actions.push(`Act before ${fmtDate(next.iso)} (${leftLabel(next.iso).text}): “${next.context.slice(0, 110)}”`);
  const refund = amounts.find(a => a.label === 'Refund to you');
  if (refund && scam === 'none') actions.push(`A refund of ${money(refund.value, refund.dollar)} is mentioned. Check that your bank account is validated on the official portal so it can be paid.`);
  if (/\b(submit|upload|furnish|produce|send us|provide)\b[\s\S]{0,60}\b(documents?|copy|copies|proof|certificate|details|statement|form)\b/i.test(text)) actions.push('Gather the documents they ask for and submit them before the deadline. Keep copies of everything you send.');
  if (/\b(reply|respond|response|explanation|objection|representation)\b/i.test(text) && scam !== 'high') actions.push('Reply in writing (email or letter) before the deadline and keep proof that you sent it.');
  if (/ignore (this|if)|if (you have )?already (been )?paid|please disregard/i.test(text)) actions.push('If you’ve already paid or done this, keep the receipt; you can ignore the reminder.');
  if (/auto[- ]?debit|nach|ecs|standing instruction/i.test(text)) actions.push('Keep enough balance in your bank account before the auto-debit date.');
  if (refs.length && scam !== 'high') actions.push(`Note your ${/^[A-Z\/]+$/.test(refs[0].label) ? refs[0].label : refs[0].label.toLowerCase()} number ${refs[0].value}. You’ll need it to pay, call or reply.`);
  if (kind && scam !== 'high') actions.push(...kind.tips);
  if (/legal notice|advocate|court|summons/i.test(text) && !(kind && kind.id === 'legal')) actions.push('This mentions legal steps: speak to a lawyer before you reply.');
  if (!actions.length) actions.push('Nothing here asks you to pay or reply. Read it once, save it and move on.');
  // spans for highlighting
  const spans = [
    ...flags.map(f => ({ ...f, cls: 'hl-flag', title: 'Urgent or warning word' })),
    ...dates.map(d => ({ start: d.start, end: d.end, cls: 'hl-date', title: `${fmtDate(d.iso)} · ${leftLabel(d.iso).text}` })),
    ...amounts.map(a => ({ start: a.start, end: a.end, cls: 'hl-money', title: a.label })),
    ...refs.map(r => ({ start: r.start, end: r.end, cls: 'hl-ref', title: `${r.label} number` })),
    ...termSpans.map(t => ({ start: t.start, end: t.end, cls: 'hl-term', title: `${t.term}: ${t.meaning}`, term: t.term }))
  ];
  const words = (text.match(/\S+/g) || []).length;
  return { kind, dates, deadlines, amounts, refs, terms, flags: uniqFlags, scam, scamScore, scamReasons, hasLink, urgency, main, next, actions, spans, words };
}

function highlight(text, spans) {
  const sorted = [...spans].sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  let html = '', pos = 0;
  for (const s of sorted) {
    if (s.start < pos) continue;
    html += esc(text.slice(pos, s.start));
    const t = s.term ? ` data-term="${esc(s.term)}" tabindex="0" role="button"` : '';
    html += `<mark class="${s.cls}" title="${esc(s.title)}"${t}>${esc(text.slice(s.start, s.end))}</mark>`;
    pos = s.end;
  }
  return html + esc(text.slice(pos));
}

function offlineSummary(a) {
  const parts = [];
  parts.push(a.scam === 'high' ? 'This looks like a <b>scam message</b> pretending to be official.' : a.kind ? `This looks like ${/^[aeiou]/i.test(a.kind.label) ? 'an' : 'a'} <b>${esc(a.kind.label.replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase()))}</b>.` : 'Plainly couldn’t tell exactly what kind of document this is.');
  if (a.scam === 'high') parts.push('Do not click, call or pay until you’ve checked with the company directly.');
  else if (a.scam === 'medium') parts.push('Some parts <b>look suspicious</b>, so check it with the sender before you act.');
  if (a.main) parts.push(`The main amount is <b>${money(a.main.value, a.main.dollar)}</b> (${esc(a.main.label.toLowerCase())}).`);
  if (a.next) parts.push(`The next deadline is <b>${fmtDate(a.next.iso)}</b>, ${leftLabel(a.next.iso).text}.`);
  else if (a.deadlines.length) parts.push('Its deadlines have already passed. Check whether it’s still open.');
  if (a.terms.length) parts.push(`${a.terms.length} jargon word${a.terms.length > 1 ? 's are' : ' is'} explained below.`);
  return parts.join(' ');
}

// ---------- AI ----------
function aiPrompt(text, received, order, lang, wantReply, hasFile) {
  return `Today is ${todayISO()}. The person received this ${hasFile ? 'document (attached)' : 'document'} on ${received}. Numeric dates like 03/04/2027 should be read as ${order === 'mdy' ? 'month/day/year' : 'day/month/year'} unless obvious otherwise.

You help ordinary people (often in India) understand confusing letters, bills, notices, emails and SMS. Explain in ${lang}. Be concrete, short and calm. Use the document's own numbers. Never invent facts that aren't in it; if something is unclear or missing, say so. If it looks like a scam (asks for OTP/PIN, odd links, threats within hours, personal mobile numbers, gift cards, "digital arrest"), say so clearly.

Return ONLY one JSON object, no markdown, with exactly these keys:
{
 "title": "short title, e.g. 'BESCOM bill: ₹2,340 due 5 Jan'",
 "kind": "what type of document this is",
 "from": "who sent it, or ''",
 "summary": "2-4 short sentences: what this is and what it means for me",
 "what_they_want": "one sentence: what they want me to do, or 'Nothing, just information'",
 "urgency": "low | medium | high",
 "urgency_reason": "short reason",
 "scam_risk": "none | low | medium | high",
 "scam_reason": "short reason, or ''",
 "deadlines": [{"date": "YYYY-MM-DD", "what": "what must happen by then"}],
 "amounts": [{"amount": "₹1,234", "meaning": "what this amount is"}],
 "actions": ["step-by-step things to do, most important first, max 6"],
 "watch_out": ["traps, fine print, things easy to miss, max 4"],
 "questions_to_ask": ["questions to ask the sender if unclear, max 3"],
 "glossary": [{"term": "jargon word from the document", "meaning": "plain meaning"}],
 "reply_draft": ${wantReply ? '"a short, polite reply/letter I could send if one is needed, else \'\'"' : '""'}
}
Text fields in ${lang}; keys, dates and enum values in English.${text ? `\n\nDOCUMENT TEXT:\n"""\n${text.slice(0, 30000)}\n"""` : ''}`;
}

async function callClaude({ text, file, received, order }) {
  const key = getKey();
  const s = db.settings;
  const content = [];
  if (file) {
    if (file.type === 'application/pdf') content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: file.data } });
    else content.push({ type: 'image', source: { type: 'base64', media_type: file.type, data: file.data } });
  }
  content.push({ type: 'text', text: aiPrompt(text, received, order, s.lang, s.wantReply, !!file) });
  let res;
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model: s.model, max_tokens: 2500, messages: [{ role: 'user', content }] })
    });
  } catch (e) {
    throw new Error(navigator.onLine ? 'Could not reach Anthropic. Check your connection or try again.' : 'You’re offline. The offline decoder still works; try AI again when you’re back online.');
  }
  if (!res.ok) {
    let msg = ''; try { msg = (await res.json()).error?.message || ''; } catch {}
    if (res.status === 401) throw new Error('Anthropic rejected the key. Check it in AI & settings.');
    if (res.status === 429) throw new Error('Rate limit reached on your key. Wait a minute and try again.');
    if (res.status === 529 || res.status >= 500) throw new Error('Anthropic is busy right now. Try again in a moment.');
    if (res.status === 400 && /credit|billing/i.test(msg)) throw new Error('Your Anthropic account has no credit left. Add credit at console.anthropic.com.');
    throw new Error(`AI request failed (${res.status}). ${msg}`.trim());
  }
  const data = await res.json();
  const out = (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  return parseAI(out);
}
function parseAI(raw) {
  let s = raw.replace(/```(?:json)?/g, '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('The AI reply wasn’t in the expected format. Try again.');
  const j = JSON.parse(s.slice(a, b + 1));
  const arr = v => Array.isArray(v) ? v : [];
  const lvl = v => ['none', 'low', 'medium', 'high'].includes(String(v).toLowerCase()) ? String(v).toLowerCase() : 'low';
  return {
    title: String(j.title || '').slice(0, 140), kind: String(j.kind || ''), from: String(j.from || ''),
    summary: String(j.summary || ''), what_they_want: String(j.what_they_want || ''),
    urgency: lvl(j.urgency) === 'none' ? 'low' : lvl(j.urgency), urgency_reason: String(j.urgency_reason || ''),
    scam_risk: lvl(j.scam_risk), scam_reason: String(j.scam_reason || ''),
    deadlines: arr(j.deadlines).filter(d => d && /^\d{4}-\d{2}-\d{2}$/.test(d.date) && validYMD(...d.date.split('-').map(Number))).map(d => ({ date: d.date, what: String(d.what || '') })),
    amounts: arr(j.amounts).map(x => ({ amount: String(x.amount || ''), meaning: String(x.meaning || '') })).filter(x => x.amount),
    actions: arr(j.actions).map(String).filter(Boolean), watch_out: arr(j.watch_out).map(String).filter(Boolean),
    questions_to_ask: arr(j.questions_to_ask).map(String).filter(Boolean),
    glossary: arr(j.glossary).filter(g => g && g.term).map(g => ({ term: String(g.term), meaning: String(g.meaning || '') })),
    reply_draft: String(j.reply_draft || '')
  };
}

// ---------- current decode ----------
let current = null; // { id?, text, file, fileName, received, order, ai, todoDone }
let pendingFile = null;

function buildModel(c) {
  const a = analyze(c.text || '', c.received, c.order);
  const ai = c.ai;
  const sev = ['none', 'low', 'medium', 'high'];
  const scam = ai ? sev[Math.max(sev.indexOf(ai.scam_risk), a.scam === 'high' ? 2 : sev.indexOf(a.scam) - 1, 0)] : a.scam;
  const urgency = ai ? (sev.indexOf(ai.urgency) >= sev.indexOf(a.urgency) || !c.text ? ai.urgency : a.urgency) : a.urgency;
  let deadlines;
  if (ai && ai.deadlines.length) deadlines = ai.deadlines.map(d => ({ date: d.date, what: d.what, src: 'ai' }));
  else deadlines = a.deadlines.map(d => ({ date: d.iso, what: d.context, src: d.relative ? 'relative' : d.how === 'order' ? 'order' : 'text', raw: d.raw }));
  // de-dupe by date
  const seen = new Set(); deadlines = deadlines.filter(d => !seen.has(d.date) && seen.add(d.date)).sort((x, y) => x.date < y.date ? -1 : 1);
  const title = ai?.title || (a.scam === 'high' ? '⚠ Suspicious message' : null) || (a.kind ? a.kind.label : 'Your document') + (a.main ? ` · ${money(a.main.value, a.main.dollar)}` : '') + (a.next ? ` · due ${dateOf(a.next.iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : '');
  const kindLabel = ai?.kind || (a.scam === 'high' ? `Claims to be: ${a.kind?.label || 'an official message'}` : a.kind?.label) || 'Document';
  const actions = ai?.actions.length ? ai.actions : a.actions;
  const gloss = [...(ai?.glossary || [])];
  const gseen = new Set(gloss.map(g => g.term.toLowerCase()));
  for (const t of a.terms) if (!gseen.has(t.term.toLowerCase())) { gseen.add(t.term.toLowerCase()); gloss.push(t); }
  return { a, ai, scam, urgency, deadlines, title, kindLabel, actions, gloss };
}

function render() {
  const out = $('#output');
  if (!current) { out.hidden = true; $('#emptyState').hidden = false; return; }
  const M = buildModel(current); current.model = M;
  const { a, ai } = M;
  const key = getKey();
  const U = { low: 'Low urgency', medium: 'Needs attention', high: 'Urgent' };
  const S = { none: '', low: 'Minor scam signs', medium: 'Looks suspicious', high: 'Likely scam' };
  const otherDates = ai ? [] : a.dates.filter(d => !d.deadline);
  let h = '';
  h += `<article class="card verdict u-${M.urgency}">
    <div class="kicker">${esc(M.kindLabel)}${ai?.from ? ' · from ' + esc(ai.from) : ''} · <span class="tagline-src">${ai ? 'AI explanation' : 'Offline decoder'}</span></div>
    <h2>${esc(M.title)}</h2>
    <div class="badges"><span class="badge ${M.urgency}">${U[M.urgency]}</span>${M.scam !== 'none' ? `<span class="badge ${M.scam === 'low' ? 'medium' : 'high'}">⚠ ${S[M.scam]}</span>` : `<span class="badge">No scam signs found</span>`}
    ${M.deadlines.length ? `<span class="badge">${M.deadlines.length} date${M.deadlines.length > 1 ? 's' : ''} to act on</span>` : ''}</div>
    <p class="summary">${ai ? esc(ai.summary) : offlineSummary(a)}</p>
    ${ai?.what_they_want ? `<p><b>What they want:</b> ${esc(ai.what_they_want)}</p>` : ''}
    ${ai?.urgency_reason ? `<p class="small muted">${esc(ai.urgency_reason)}</p>` : ''}
    <div class="actions-bar">
      <button class="btn primary small" data-act="save">${current.id ? '✓ Saved · update' : '💾 Save to My letters'}</button>
      ${M.deadlines.some(d => d.date >= todayISO()) ? '<button class="btn small" data-act="ics">📅 Add deadlines to calendar</button>' : ''}
      <button class="btn small ghost" data-act="copy">Copy summary</button>
      <button class="btn small ghost" data-act="wa">Share on WhatsApp</button>
      <button class="btn small ghost" data-act="print">Print</button>
    </div>
  </article>`;
  if (M.scam === 'medium' || M.scam === 'high') {
    const reasons = [...new Set([...(ai?.scam_reason ? [ai.scam_reason] : []), ...a.scamReasons])];
    h += `<section class="card scam-box"><h3>⚠ ${M.scam === 'high' ? 'This looks like a scam' : 'Be careful with this one'}</h3><ul>${reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
      <p class="small"><b>Safe move:</b> don’t reply, click or call from the message. Open the official app, or call the number printed on your card or bill. In India, report fraud at <b>1930</b> or cybercrime.gov.in, and suspicious SMS/calls on the Sanchar Saathi “Chakshu” portal.</p></section>`;
  }
  if (!ai) {
    if (current.aiError) h += `<section class="card ai-cta"><p class="err">${esc(current.aiError)}</p><button class="btn small" data-act="ai">Try AI again</button></section>`;
    else if (current.aiLoading) h += `<section class="card loading"><span class="spinner" aria-hidden="true"></span><span>Claude is reading it… (usually 5–15 seconds)</span></section>`;
    else if (key) h += `<section class="card ai-cta"><p>Want it in plain sentences${db.settings.lang !== 'simple English' ? ' in your language' : ''}, with traps to watch and a reply draft?</p><button class="btn primary small" data-act="ai">✨ Explain with AI</button></section>`;
    else h += `<section class="card ai-cta"><p><b>Want a real explanation?</b> Add your own Anthropic key to get a plain-language summary, Hindi/Hinglish, photo & PDF reading and a reply draft. It costs about ₹0.5 per letter. The offline decoder above is free and always on.</p><button class="btn small" data-act="gokey">Add key</button></section>`;
  }
  // dates
  h += `<section class="card sec"><h3>📅 Key dates</h3>`;
  if (M.deadlines.length) {
    h += `<ul class="dates">${M.deadlines.map(d => {
      const L = leftLabel(d.date); const dt = dateOf(d.date);
      const note = d.src === 'relative' ? `<br><span class="small muted">Worked out from “${esc(d.raw)}”, counted from the day you got it (${fmtDate(current.received)}).</span>` : d.src === 'order' ? `<br><span class="small muted">Read “${esc(d.raw)}” as ${current.order === 'mdy' ? 'month/day' : 'day/month'}. Change this in the form if that’s wrong.</span>` : '';
      return `<li><div class="cal${L.cls === 'past' ? ' soft' : ''}"><b>${MON3[dt.getMonth()]}</b><span>${dt.getDate()}</span><small>${dt.getFullYear()}</small></div>
        <div><span class="left ${L.cls}">${esc(L.text)}</span> · <span class="small muted">${dt.toLocaleDateString('en-IN', { weekday: 'long' })}</span><div class="ctx">${esc(d.what)}</div>${note}</div></li>`;
    }).join('')}</ul>`;
  } else h += `<p class="muted">No deadline found${a.dates.length ? '. The dates below are only mentioned, not deadlines' : ''}. If there should be one, look for words like “due”, “by” or “within”.</p>`;
  if (otherDates.length) h += `<p class="small muted mt">Other dates mentioned: ${otherDates.map(d => `${esc(d.raw)} (${fmtDate(d.iso)})`).join(' · ')}</p>`;
  h += `</section>`;
  // money
  const amts = ai?.amounts.length ? ai.amounts.map(x => ({ amt: x.amount, label: x.meaning })) : a.amounts.map(x => ({ amt: money(x.value, x.dollar), label: x.label + ` · “${x.context}”` }));
  if (amts.length) h += `<section class="card sec"><h3>💰 Money</h3><ul class="money">${amts.map(x => `<li><span class="small">${esc(x.label)}</span><b>${esc(x.amt)}</b></li>`).join('')}</ul></section>`;
  // actions
  const done = current.todoDone || {};
  h += `<section class="card sec"><h3>✅ What to do</h3><ol class="todo">${M.actions.map((t, i) => `<li><label><input type="checkbox" data-todo="${i}" ${done[i] ? 'checked' : ''}><span>${esc(t)}</span></label></li>`).join('')}</ol>
    ${a.refs.length ? `<p class="small muted mt">Reference numbers (tap to copy):</p><div class="refs">${a.refs.map(r => `<button type="button" data-copy="${esc(r.value)}" title="${esc(r.label)} number">${esc(r.label)}: ${esc(r.value)}</button>`).join('')}</div>` : ''}</section>`;
  if (ai?.watch_out.length || ai?.questions_to_ask.length) {
    h += `<section class="card sec">${ai.watch_out.length ? `<h3>👀 Watch out for</h3><ul>${ai.watch_out.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${ai.questions_to_ask.length ? `<h3 class="mt">❓ Ask them</h3><ul>${ai.questions_to_ask.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</section>`;
  }
  if (M.gloss.length) h += `<section class="card sec"><h3>📖 Words explained</h3><dl class="gloss">${M.gloss.map(g => `<div id="g-${esc(slug(g.term))}"><dt>${esc(g.term)}</dt><dd>${esc(g.meaning)}</dd></div>`).join('')}</dl></section>`;
  if (ai?.reply_draft) h += `<section class="card sec"><h3>✉️ Reply draft</h3><div class="reply" id="replyText">${esc(ai.reply_draft)}</div><div class="actions-bar mt"><button class="btn small" data-act="copyreply">Copy reply</button></div></section>`;
  if (current.text) h += `<section class="card sec"><h3>🖍 Your text, marked up</h3><div class="marked">${highlight(current.text, a.spans)}</div>
    <p class="small muted">Tap a <mark class="hl-term">yellow word</mark> to jump to its meaning. Orange = dates, green = money, red = warning words, blue = reference numbers.</p></section>`;
  else if (current.fileName) h += `<section class="card sec"><h3>📎 ${esc(current.fileName)}</h3><p class="small muted">Read by AI from the attached file. The file itself is not saved, only this explanation.</p></section>`;
  out.innerHTML = h; out.hidden = false; $('#emptyState').hidden = true;
}
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');

function summaryText() {
  const M = current.model; if (!M) return '';
  const lines = [`📄 ${M.title}`, ''];
  lines.push(M.ai ? M.ai.summary : offlineSummary(M.a).replace(/<[^>]+>/g, ''));
  if (M.scam === 'medium' || M.scam === 'high') lines.push('', '⚠ Looks suspicious: check with the company directly before acting.');
  if (M.deadlines.length) { lines.push('', 'Dates:'); M.deadlines.forEach(d => lines.push(`• ${fmtDate(d.date)} (${leftLabel(d.date).text}): ${d.what.slice(0, 120)}`)); }
  lines.push('', 'To do:'); M.actions.forEach((t, i) => lines.push(`${i + 1}. ${t}`));
  lines.push('', '— decoded with Plainly');
  return lines.join('\n');
}

// ---------- calendar ----------
function icsFor(items) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const e = s => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, m => '\\' + m);
  const fold = l => l.length <= 74 ? l : l.match(/.{1,73}/g).join('\r\n ');
  const ev = items.map(it => {
    const d = it.date.replace(/-/g, ''); const n = isoOf(new Date(dateOf(it.date).getTime() + 86400000)).replace(/-/g, '');
    return ['BEGIN:VEVENT', `UID:${it.uid}@plainly`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${n}`,
      fold(`SUMMARY:${e('⏰ ' + it.title)}`), fold(`DESCRIPTION:${e(it.desc)}`),
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P2D', `DESCRIPTION:${e(it.title)}`, 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15H', `DESCRIPTION:${e(it.title)}`, 'END:VALARM', 'END:VEVENT'].join('\r\n');
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Plainly//Daily Builds//EN', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].join('\r\n');
}

// ---------- letters ----------
function saveCurrent() {
  const M = current.model;
  const rec = {
    id: current.id || uid(), created: current.created || new Date().toISOString(), received: current.received, order: current.order,
    text: current.text, fileName: current.fileName || '', ai: current.ai || null, title: M.title, kind: M.kindLabel,
    urgency: M.urgency, scam: M.scam, deadlines: M.deadlines.map(d => ({ date: d.date, what: d.what })), todoDone: current.todoDone || {}, done: current.done || false
  };
  const i = db.letters.findIndex(l => l.id === rec.id);
  if (i >= 0) db.letters[i] = rec; else db.letters.unshift(rec);
  current.id = rec.id; current.created = rec.created;
  save(); renderLetters(); render(); toast('Saved to My letters');
}
function openLetter(id) {
  const l = db.letters.find(x => x.id === id); if (!l) return;
  current = { id: l.id, created: l.created, text: l.text, fileName: l.fileName, received: l.received, order: l.order, ai: l.ai, todoDone: { ...l.todoDone }, done: l.done };
  $('#letterText').value = l.text || ''; $('#receivedDate').value = l.received; $('#dateOrder').value = l.order;
  updateStats(); showTab('decode'); render(); $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function renderLetters() {
  const n = db.letters.length; const c = $('#letterCount'); c.textContent = n; c.hidden = !n;
  const list = $('#letterList'), up = $('#upcoming');
  $('#icsAllBtn').hidden = $('#exportBtn').hidden = !n;
  if (!n) {
    up.innerHTML = '';
    list.innerHTML = `<div class="empty-list"><p><b>No saved letters yet.</b></p><p>Decode a bill or notice and tap “Save to My letters”. Its deadlines will show up here so nothing slips.</p><button class="btn" data-go="decode">Decode something</button></div>`;
    return;
  }
  const today = todayISO();
  const items = [];
  db.letters.forEach(l => { if (!l.done) l.deadlines.forEach(d => { if (d.date >= addDays(today, -3)) items.push({ l, d }); }); });
  items.sort((x, y) => x.d.date < y.d.date ? -1 : 1);
  up.innerHTML = items.length ? `<div class="upcoming"><h3>Coming up</h3><ul>${items.slice(0, 8).map(({ l, d }) => { const L = leftLabel(d.date); return `<li><span><button class="link" data-open="${l.id}">${esc(l.title)}</button></span><span class="left ${L.cls}">${fmtDate(d.date)} · ${esc(L.text)}</span></li>`; }).join('')}</ul></div>` : '';
  list.innerHTML = db.letters.map(l => {
    const next = l.deadlines.filter(d => d.date >= today).sort((a, b) => a.date < b.date ? -1 : 1)[0];
    return `<div class="letter${l.done ? ' done' : ''}"><div><h3>${esc(l.title)}</h3>
      <div class="meta">${esc(l.kind)} · got it ${fmtDate(l.received)}${next && !l.done ? ` · next: <span class="left ${leftLabel(next.date).cls}">${fmtDate(next.date)} (${esc(leftLabel(next.date).text)})</span>` : ''}${l.done ? ' · ✓ handled' : ''}${l.scam === 'high' ? ' · ⚠ likely scam' : ''}</div></div>
      <div class="acts"><button class="btn small" data-open="${l.id}">Open</button><button class="btn small ghost" data-done="${l.id}">${l.done ? 'Undo' : 'Mark handled'}</button><button class="btn small ghost danger" data-del="${l.id}" aria-label="Delete ${esc(l.title)}">Delete</button></div></div>`;
  }).join('');
}

// ---------- UI wiring ----------
function showTab(name) {
  for (const t of ['decode', 'letters', 'settings']) {
    $('#tab-' + t).setAttribute('aria-selected', t === name); $('#view-' + t).hidden = t !== name;
  }
  if (name === 'letters') renderLetters();
}
$$('.tabs [role=tab]').forEach((b, i, all) => {
  b.addEventListener('click', () => showTab(b.id.slice(4)));
  b.addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const n = all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length]; n.focus(); n.click();
  });
});
document.addEventListener('click', e => {
  const t = e.target.closest('[data-go],[data-open],[data-done],[data-del],[data-copy],[data-act]');
  if (!t) return;
  if (t.dataset.go) showTab(t.dataset.go);
  else if (t.dataset.open) openLetter(t.dataset.open);
  else if (t.dataset.done) { const l = db.letters.find(x => x.id === t.dataset.done); l.done = !l.done; if (current?.id === l.id) current.done = l.done; save(); renderLetters(); }
  else if (t.dataset.del) {
    const l = db.letters.find(x => x.id === t.dataset.del);
    if (confirm(`Delete “${l.title}”? This can’t be undone.`)) { db.letters = db.letters.filter(x => x.id !== l.id); if (current?.id === l.id) current.id = null; save(); renderLetters(); toast('Deleted'); }
  }
  else if (t.dataset.copy) copyText(t.dataset.copy);
  else if (t.dataset.act) doAct(t.dataset.act);
});
document.addEventListener('keydown', e => {
  const m = e.target.closest?.('mark[data-term]');
  if (m && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); jumpTerm(m.dataset.term); }
});
document.addEventListener('click', e => { const m = e.target.closest('mark[data-term]'); if (m) jumpTerm(m.dataset.term); });
function jumpTerm(term) {
  const el = document.getElementById('g-' + slug(term)); if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600);
}
$('#output').addEventListener('change', e => {
  const i = e.target.dataset.todo; if (i === undefined) return;
  current.todoDone = { ...(current.todoDone || {}), [i]: e.target.checked };
  if (current.id) { const l = db.letters.find(x => x.id === current.id); if (l) { l.todoDone = current.todoDone; save(); } }
});

function doAct(act) {
  if (act === 'save') saveCurrent();
  else if (act === 'copy') copyText(summaryText());
  else if (act === 'wa') window.open('https://wa.me/?text=' + encodeURIComponent(summaryText()), '_blank', 'noopener');
  else if (act === 'print') window.print();
  else if (act === 'copyreply') copyText(current.ai.reply_draft);
  else if (act === 'gokey') { showTab('settings'); $('#apiKey').focus(); }
  else if (act === 'ai') runAI();
  else if (act === 'ics') {
    const M = current.model; const id = current.id || uid();
    const items = M.deadlines.filter(d => d.date >= todayISO()).map((d, i) => ({ uid: `${id}-${i}`, date: d.date, title: M.title, desc: `${d.what}\n\nTo do:\n${M.actions.map((a, k) => `${k + 1}. ${a}`).join('\n')}` }));
    download(`plainly-${slug(M.title).slice(0, 40)}.ics`, icsFor(items), 'text/calendar'); toast('Calendar file downloaded. Open it to add the reminders.');
  }
}

async function runAI() {
  if (!getKey()) { doAct('gokey'); return; }
  if (!current.text && !current.file) { toast('Paste the text or attach the file again to use AI'); return; }
  current.aiLoading = true; current.aiError = ''; render();
  try { current.ai = await callClaude(current); if (current.id) saveCurrent(); }
  catch (e) { current.aiError = e.message || String(e); }
  finally { current.aiLoading = false; render(); }
}

function updateStats() {
  const v = $('#letterText').value; const w = (v.match(/\S+/g) || []).length;
  $('#textStats').textContent = w ? `${w} words · about ${Math.max(1, Math.round(w / 200))} min to read yourself` : (pendingFile ? 'Text is optional when a file is attached (AI reads the file)' : 'Nothing pasted yet');
}
$('#letterText').addEventListener('input', updateStats);

$('#decodeForm').addEventListener('submit', e => {
  e.preventDefault();
  const text = $('#letterText').value.trim();
  const received = $('#receivedDate').value || todayISO();
  const order = $('#dateOrder').value;
  if (!text && !pendingFile) { toast('Paste some text first, or try a sample'); $('#letterText').focus(); return; }
  if (!text && pendingFile && !getKey()) {
    current = null; render();
    toast('Reading photos/PDFs needs your AI key. Add it in AI & settings, or type the text in.');
    return;
  }
  const sameAsSaved = current?.id && current.text === text && current.received === received && current.order === order;
  current = { id: sameAsSaved ? current.id : null, created: sameAsSaved ? current.created : null, text, file: pendingFile, fileName: pendingFile?.name || '', received, order, ai: sameAsSaved ? current.ai : null, todoDone: sameAsSaved ? current.todoDone : {} };
  db.settings.dateOrder = order; save();
  render();
  if (getKey() && !current.ai && (pendingFile || text)) runAI();
  if (matchMedia('(max-width: 939px)').matches) $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('#clearBtn').addEventListener('click', () => {
  $('#letterText').value = ''; clearFile(); current = null; render(); updateStats(); $('#letterText').focus();
});

// file attach
function clearFile() { pendingFile = null; $('#fileChip').hidden = true; $('#fileInput').value = ''; updateStats(); }
$('#fileRemove').addEventListener('click', clearFile);
$('#fileInput').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  if (f.type === 'text/plain' || /\.txt$/i.test(f.name)) { $('#letterText').value = await f.text(); clearFile(); updateStats(); toast('Text loaded'); return; }
  try {
    if (f.type === 'application/pdf') {
      if (f.size > 20 * 1024 * 1024) { toast('That PDF is over 20 MB. Try a smaller one.'); clearFile(); return; }
      pendingFile = { name: f.name, type: f.type, data: await toB64(f) };
    } else pendingFile = { name: f.name, type: 'image/jpeg', data: await shrinkImage(f) };
    $('#fileName').textContent = '📄 ' + f.name; $('#fileChip').hidden = false; updateStats();
    if (!getKey()) toast('Attached. Reading files needs your AI key (AI & settings).');
  } catch { toast('Could not read that file'); clearFile(); }
});
const toB64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(f); });
function shrinkImage(f) {
  return new Promise((ok, no) => {
    const img = new Image(); const url = URL.createObjectURL(f);
    img.onload = () => {
      const max = 1800; const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.85).split(',')[1]);
    };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error('bad image')); };
    img.src = url;
  });
}

// samples (dates are relative to today so they always look current)
function sampleText(kind) {
  const t = todayISO(); const d = n => dateOf(addDays(t, n));
  const dmy = n => { const x = d(n); return `${pad(x.getDate())}/${pad(x.getMonth() + 1)}/${x.getFullYear()}`; };
  const long = n => { const x = d(n); return `${x.getDate()} ${MONTHS[x.getMonth()].replace(/^./, c => c.toUpperCase())} ${x.getFullYear()}`; };
  const S = {
    power: `NOTICE FOR DISCONNECTION OF POWER SUPPLY

Consumer No.: 1100234987   Sub-division: Indiranagar
Bill Date: ${dmy(-12)}

Dear Consumer,
As per our records, electricity charges of Rs. 2,340/- (including arrears of Rs. 860) for 312 units consumed remain outstanding against the above consumer number, despite the due date ${dmy(-2)}.

You are hereby requested to pay the total amount payable on or before ${dmy(5)}. A late payment surcharge of Rs. 35 will be levied. If the dues are not cleared, the power supply will be disconnected without further notice under the relevant regulations and reconnection charges of Rs. 150 shall apply.

Please ignore if already paid. Pay online through the official portal or at any cash counter.

Assistant Executive Engineer (O&M)`,
    insurance: `Renewal Notice: Family Health Insurance

Policy No: FH/2219/00458812
Insured: Mr. R. Sharma and family (4 members)
Sum Insured: ₹5,00,000   No Claim Bonus: 20%

Your policy expires on ${long(12)}. To continue your cover without a break, please pay the renewal premium of ₹18,432 (incl. GST) on or before the expiry date.

A grace period of 30 days is available for payment, but no claims will be admissible for treatment taken during the grace period. If the premium is not received within the grace period, the policy will lapse and the waiting period for pre-existing diseases will start again. The cumulative no claim bonus will also be forfeited.

Co-payment of 10% applies to insured members above 60 years. Cashless facility is available at network hospitals through our TPA.

For queries, quote your policy number.`,
    scam: `Dear Customer, your SBI account KYC has expired and your account will be BLOCKED today. Update your PAN immediately at http://sbi-kyc-update.xyz/verify or call our officer on 98765 43210. Share the OTP received to complete verification.`,
    tax: `Intimation u/s 143(1) of the Income-tax Act, 1961
PAN: ABCPS1234K   Assessment Year: 2026-27
DIN: CPC/2627/G22/1987654321
Date: ${long(-3)}

The return of income filed by you has been processed. On comparison with the details furnished in your return, a demand of Rs. 4,210 has been determined due to a mismatch in TDS credit as per Form 26AS / AIS.

If you agree with the demand, please pay within 30 days from the date of receipt of this intimation. If you disagree, you may file a rectification request or submit your response online in the e-filing portal under "Pending Actions > Response to Outstanding Demand". Interest u/s 220(2) will be charged if the demand is not paid in time.

This is a computer generated intimation and does not require a signature.`
  };
  return S[kind];
}
$$('[data-sample]').forEach(b => b.addEventListener('click', () => {
  $('#letterText').value = sampleText(b.dataset.sample); clearFile();
  $('#receivedDate').value = todayISO(); $('#dateOrder').value = 'dmy'; updateStats();
  $('#decodeForm').requestSubmit();
}));

// settings
function refreshKeyUI() {
  const k = getKey();
  $('#keyStatus').textContent = k ? `Key saved (…${k.slice(-4)}). AI explanations are on.` : 'No key saved: offline mode.';
  $('#modePill').textContent = k ? 'AI mode' : 'Offline mode'; $('#modePill').classList.toggle('ai', !!k);
  $('#fileNote').textContent = k ? 'Photos and PDFs are read by Claude using your key.' : 'Photos and PDFs are read by AI (needs your key). Text files work offline.';
}
$('#keyForm').addEventListener('submit', e => {
  e.preventDefault(); const v = $('#apiKey').value.trim();
  if (!v) { toast('Paste your key first'); return; }
  if (!/^sk-ant-/.test(v)) { toast('That doesn’t look like an Anthropic key (it should start with sk-ant-)'); return; }
  localStorage.setItem(KEY_STORE, v); $('#apiKey').value = ''; refreshKeyUI(); toast('Key saved on this device'); if (current) render();
});
$('#forgetKey').addEventListener('click', () => { localStorage.removeItem(KEY_STORE); $('#apiKey').value = ''; refreshKeyUI(); toast('Key removed'); if (current) render(); });
$('#toggleKey').addEventListener('click', e => { const i = $('#apiKey'); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; e.target.textContent = show ? 'Hide' : 'Show'; e.target.setAttribute('aria-pressed', show); });
$('#model').addEventListener('change', e => { db.settings.model = e.target.value; save(); });
$('#lang').addEventListener('change', e => { db.settings.lang = e.target.value; save(); });
$('#wantReply').addEventListener('change', e => { db.settings.wantReply = e.target.checked; save(); });
$('#wipeBtn').addEventListener('click', () => { if (!db.letters.length) { toast('Nothing saved yet'); return; } if (confirm(`Delete all ${db.letters.length} saved letters from this device?`)) { db.letters = []; save(); renderLetters(); if (current) { current.id = null; render(); } toast('All letters deleted'); } });

// export / import / calendar
$('#exportBtn').addEventListener('click', () => download(`plainly-letters-${todayISO()}.json`, JSON.stringify({ app: 'plainly', version: 1, exported: new Date().toISOString(), letters: db.letters }, null, 2), 'application/json'));
$('#importInput').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const j = JSON.parse(await f.text()); const arr = Array.isArray(j) ? j : j.letters;
    if (!Array.isArray(arr)) throw 0;
    let added = 0; const ids = new Set(db.letters.map(l => l.id));
    for (const l of arr) {
      if (!l || typeof l !== 'object' || !l.id || ids.has(l.id)) continue;
      db.letters.push({ id: String(l.id), created: l.created || new Date().toISOString(), received: /^\d{4}-\d{2}-\d{2}$/.test(l.received) ? l.received : todayISO(), order: l.order === 'mdy' ? 'mdy' : 'dmy', text: String(l.text || ''), fileName: String(l.fileName || ''), ai: l.ai || null, title: String(l.title || 'Letter'), kind: String(l.kind || 'Document'), urgency: l.urgency || 'low', scam: l.scam || 'none', deadlines: Array.isArray(l.deadlines) ? l.deadlines.filter(d => d && /^\d{4}-\d{2}-\d{2}$/.test(d.date)).map(d => ({ date: d.date, what: String(d.what || '') })) : [], todoDone: l.todoDone || {}, done: !!l.done });
      added++;
    }
    save(); renderLetters(); toast(added ? `Imported ${added} letter${added > 1 ? 's' : ''}` : 'Nothing new to import');
  } catch { toast('That file isn’t a Plainly export'); }
  e.target.value = '';
});
$('#icsAllBtn').addEventListener('click', () => {
  const today = todayISO(); const items = [];
  db.letters.forEach(l => { if (!l.done) l.deadlines.forEach((d, i) => { if (d.date >= today) items.push({ uid: `${l.id}-${i}`, date: d.date, title: l.title, desc: d.what }); }); });
  if (!items.length) { toast('No upcoming deadlines to add'); return; }
  download(`plainly-deadlines-${today}.ics`, icsFor(items), 'text/calendar'); toast(`${items.length} reminder${items.length > 1 ? 's' : ''} downloaded`);
});

// init
$('#receivedDate').value = todayISO();
$('#dateOrder').value = db.settings.dateOrder || 'dmy';
$('#model').value = db.settings.model || 'claude-haiku-5-5';
$('#lang').value = db.settings.lang || 'simple English';
$('#wantReply').checked = db.settings.wantReply !== false;
refreshKeyUI(); renderLetters(); updateStats();
// share target / deep link: ?text=
const qp = new URLSearchParams(location.search).get('text');
if (qp) { $('#letterText').value = qp; updateStats(); }
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

// expose for tests
window.__plainly = { analyze, parseAI, icsFor };
})();
