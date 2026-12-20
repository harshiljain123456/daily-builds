// Sends the newest build to Telegram and/or Discord.
// Env: SITE_URL, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, DISCORD_WEBHOOK_URL (any subset).
import { readFileSync } from 'node:fs';

const builds = JSON.parse(readFileSync('builds.json', 'utf8'));
const b = [...builds].sort((x, y) => y.date.localeCompare(x.date))[0];
const site = (process.env.SITE_URL || '').replace(/\/$/, '');
const isTest = process.env.TEST_NOTIFY === 'true';
if (!b && !isTest) { console.log('No builds yet; nothing to send.'); process.exit(0); }

const url = b ? `${site}/${b.path}`.replace(/([^:])\/\//g, '$1/') : '';
const text = isTest
  ? `✅ Daily Builds is connected!\n\nYou'll get a message here every morning after the 1:00 AM IST build ships.\n📚 Gallery: ${site}/` +
    (b ? `\n🆕 Latest: ${b.name} — ${url}` : '')
  :
  `🛠️ New daily build — ${b.date}\n\n` +
  `*${b.name}* (${b.type})\n${b.tagline}\n\n` +
  `👥 For: ${b.audience}\n` +
  (b.inspiration ? `💡 Why: ${b.inspiration}\n` : '') +
  `\n🔗 ${url}\n📚 All builds: ${site}/`;

let sent = 0;
const { TELEGRAM_BOT_TOKEN: tg, TELEGRAM_CHAT_ID: chat, DISCORD_WEBHOOK_URL: dc } = process.env;

if (tg && chat) {
  const r = await fetch(`https://api.telegram.org/bot${tg}/sendMessage`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: false }),
  });
  console.log('Telegram:', r.status); if (r.ok) sent++;
}
if (dc) {
  const r = await fetch(dc, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'Daily Builds', content: text.replace(/\*/g, '**') }),
  });
  console.log('Discord:', r.status); if (r.ok) sent++;
}
if (!sent) {
  const configured = (tg && chat) || dc;
  console.log(configured ? 'Notifier configured but sending failed (check token / chat id).'
                         : 'No notifier configured (set TELEGRAM_* or DISCORD_WEBHOOK_URL repo secrets).');
  // In test mode, fail loudly so a missing/wrong secret shows up as a red run.
  if (isTest) process.exit(configured ? 2 : 1);
}
