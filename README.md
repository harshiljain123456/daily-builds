# Daily Builds

A new everyday tool, researched, built and shipped every night at **1:00 AM IST** by a Claude cloud
scheduled task — it runs in the cloud, so your PC can be off.

- **Gallery:** `https://<your-username>.github.io/daily-builds/`
- **Each tool:** `apps/YYYY-MM-DD-<slug>/` (own README + LAUNCH.md)
- **Playbook the agent follows:** [CLAUDE.md](CLAUDE.md) — edit it to steer future builds
- **Idea research log:** [docs/ideas-log.md](docs/ideas-log.md)

## How it flows

1. 1:00 AM IST — cloud agent researches (BetaList, TrustMRR, Product Hunt, HN, Reddit), picks an idea, builds it.
2. It commits to `main` (or a `claude/**` branch that `auto-merge.yml` merges in).
3. `deploy.yml` publishes to GitHub Pages, then sends the link to Telegram and/or Discord.

## Notifications (repo → Settings → Secrets and variables → Actions)

| Secret | For |
|---|---|
| `TELEGRAM_BOT_TOKEN` | from @BotFather |
| `TELEGRAM_CHAT_ID` | your chat id (message your bot, then open `https://api.telegram.org/bot<TOKEN>/getUpdates`) |
| `DISCORD_WEBHOOK_URL` | Discord channel → Edit → Integrations → Webhooks → New → Copy URL |

Set either pair, or both.
