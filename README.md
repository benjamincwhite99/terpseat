# TerpsEat

Tells UMD students which dining hall has their favorite food today. Swipe on dishes, get a morning push ("Orange Chicken is at the Y for lunch"), and see today's menus ranked by what you like.

## Layout

| Path | What |
|---|---|
| `packages/shared` | Menu parser (`sources/umd.ts`), main-dish classifier, name normalization, date helpers, Supabase ingest client. Shared with the future Expo app. |
| `workers/cron` | Cloudflare Worker (free plan): at 5am ET enqueues today + 7 days for all halls, at 10am ET re-enqueues today. A Queue consumer scrapes one hall/day per invocation so each parse fits the free 10ms CPU budget. Alerts a webhook when today's menu is empty or a scrape fails 3×. |
| `supabase/migrations` | Schema, RLS, `ingest_menu` RPC, admin `set_main_override` RPC, UMD seed data. |
| `scripts` | `backfill.ts` (seed history) and `print-menu.ts` (eyeball classifier output). |

## Setup

1. **Supabase**: create a project, then:
   ```sh
   supabase login
   supabase link --project-ref <ref>
   supabase db push
   ```
2. **Backfill history**: copy `.env.example` → `.env` and fill in the URL and service-role key, then:
   ```sh
   npm run backfill            # last 60 days → next 7, ~3 min
   ```
3. **Worker**:
   ```sh
   cd workers/cron
   npx wrangler login
   npx wrangler queues create terpseat-scrape    # one-time; free plan includes Queues
   npx wrangler queues create terpseat-push      # one-time; morning digest pushes
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
   npx wrangler secret put CRON_SECRET
   npx wrangler secret put ALERT_WEBHOOK_URL   # optional, Discord webhook URL
   npx wrangler secret put VAPID_PUBLIC_KEY    # from `npm run vapid` (once; rotating breaks subscriptions)
   npx wrangler secret put VAPID_PRIVATE_KEY
   npx wrangler secret put VAPID_SUBJECT       # https://www.terpseat.com
   npx wrangler deploy
   ```
   Put the same public key in `apps/web/.env.local` as `VITE_VAPID_PUBLIC_KEY` before building the web app.

   Manual runs (`Authorization: Bearer $CRON_SECRET`, POST to `https://terpseat-cron.<you>.workers.dev`):
   - `/run?job=scrape&days=0`
   - `/run?job=digest&user=<uuid>&force=1`: send one user's digest now (uses their `notify_hour`; `force` ignores "already sent today").

   **Morning digest:** the cron fires hourly from 05:00 to 12:00 ET. Each hour, `digest_jobs` picks users whose `notify_hour` matches and who have a liked dish on today's menu. It marks them as sent and returns one row per subscription. Each push is a separate `terpseat-push` queue message. Free-plan Queues allow about 10k operations a day at about 3 per message, so that's fine up to about 3k digests a day.
4. **Make yourself admin** (after first sign-in, in the SQL editor):
   `update profiles set is_admin = true where user_id = (select id from auth.users where email = 'you@…');`

## Dev

```sh
npm test                                   # parser, classifier, dates, digest; migrations in PGlite
npm run typecheck
npm run scrape:print -- 19 2026-11-20      # live: hall 19 (the Y) on a date
npm run scrape:print -- packages/shared/test/fixtures/south-weekday.html
```

UMD hall ids: `19` Yahentamitsi, `51` 251 North, `16` South Campus. Weekends serve Brunch + Dinner instead of Breakfast/Lunch/Dinner.
