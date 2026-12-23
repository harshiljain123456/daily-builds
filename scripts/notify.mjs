// Sends the newest build to Telegram and/or Discord.
// Env: SITE_URL, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, DISCORD_WEBHOOK_URL (any subset), TEST_NOTIFY.
// Errors are printed as GitHub annotations (::error::) so they're visible without opening logs.
// Secrets themselves are never printed.
import { readFileSync } from 'node:fs';

const clean = v => (v || '').trim().replace(/^["']|["']$/g, '').trim();
const annotate = (lvl, msg) => console.log(`::${lvl}::${msg}`);

const builds = JSON.parse(readFileSync('builds.json', 'utf8'));
const b = [...builds].sort((x, y) => y.date.localeCompare(x.date))[0];
const site = clean(process.env.SITE_URL).replace(/\/$/, '');
const isTest = process.env.TEST_NOTIFY === 'true';
const isFail = process.env.FAIL_NOTICE === 'true';
if (!b && !isTest && !isFail) { console.log('No builds yet; nothing to send.'); process.exit(0); }

const url = b ? `${site}/${b.path}`.replace(/([^:])\/\//g, '$1/') : '';
const text = isFail
  ? `⚠️ Daily Builds: publishing failed${b ? ` for "${b.name}" (${b.date})` : ''}.\n\nThe app was built and saved in the repo but isn't live yet. Details: ${process.env.RUN_URL || ''}`
  : isTest
  ? `✅ Daily Builds is connected!\n\nYou'll get a message here every morning after the 1:00 AM IST build ships.\n📚 Gallery: ${site}/` +
    (b ? `\n🆕 Latest: ${b.name} — ${url}` : '')
  : `🛠️ New daily build — ${b.date}\n\n` +
    `${b.name} (${b.type})\n${b.tagline}\n\n` +
    `👥 For: ${b.audience}\n` +
    (b.inspiration ? `💡 Why: ${b.inspiration}\n` : '') +
    `\n🔗 ${url}\n📚 All builds: ${site}/`;

let tg = clean(process.env.TELEGRAM_BOT_TOKEN).replace(/^bot/i, '');
let chat = clean(process.env.TELEGRAM_CHAT_ID);
const dc = clean(process.env.DISCORD_WEBHOOK_URL);
let sent = 0, configured = false;

async function tgCall(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${tg}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}),
  });
  let j = {}; try { j = await r.json(); } catch {}
  return { status: r.status, ...j };
}

if (tg) {
  configured = true;
  const me = await tgCall('getMe');
  if (!me.ok) {
    annotate('error', `Telegram rejected the bot token (${me.status}: ${me.description || 'unknown'}). Re-copy the token from @BotFather into TELEGRAM_BOT_TOKEN.`);
  } else {
    console.log(`Telegram bot OK: @${me.result.username}`);
    let res = chat ? await tgCall('sendMessage', { chat_id: chat, text }) : { ok: false, description: 'TELEGRAM_CHAT_ID is empty' };
    if (!res.ok) {
      annotate('warning', `Telegram send to saved chat id failed (${res.status || ''}: ${res.description}). Trying to find your chat automatically…`);
      const up = await tgCall('getUpdates', { limit: 100 });
      const chats = [...new Set((up.result || []).map(u => (u.message || u.my_chat_member || u.channel_post || {}).chat?.id).filter(Boolean))];
      if (!chats.length) {
        annotate('error', `No chat found for @${me.result.username}. Open the bot in Telegram, tap START and send "hi", then re-run this test.`);
      } else {
        chat = String(chats[chats.length - 1]);
        res = await tgCall('sendMessage', { chat_id: chat, text });
        if (res.ok) annotate('warning', `Sent using auto-detected chat id ${chat}. Set TELEGRAM_CHAT_ID to ${chat} to make this permanent.`);
        else annotate('error', `Telegram send failed even with auto-detected chat (${res.description}).`);
      }
    }
    if (res.ok) { console.log('Telegram: sent'); sent++; }
  }
}
if (dc) {
  configured = true;
  const r = await fetch(dc, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'Daily Builds', content: text }),
  });
  if (r.ok) { console.log('Discord: sent'); sent++; }
  else annotate('error', `Discord webhook failed (${r.status}). Re-copy the webhook URL into DISCORD_WEBHOOK_URL.`);
}

if (!sent) {
  if (!configured) annotate(isTest ? 'error' : 'notice', 'No notifier configured: add TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID (or DISCORD_WEBHOOK_URL) repo secrets.');
  if (isTest) process.exit(configured ? 2 : 1);
}
