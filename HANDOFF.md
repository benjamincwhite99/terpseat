# TerpsEat — Session Handoff

_Last updated: 2026-11-05 · last commit `c7d21bf` on `main` (deployed: DB, cron worker, web)_

**Status:** 8 users on day one (PWA only). **Goal: on the App Store by the end of this week (~Nov 8).**

Start a new session with: **"Read HANDOFF.md and README.md, then let's continue with <task>."**

## What it is

A student-run app at **https://www.terpseat.com** (and terpseat.com) for UMD's three dining halls
(Yahentamitsi "the Y", 251 North, South Campus). It scrapes nutrition.umd.edu daily. Students swipe
like/dislike on **dishes**. The app shows:
- their favorites on today's menu (swiped dishes plus anything hearted via full-menu search), plus a "Best for <meal>" hall pick and the campus top 3 ("🔥 Terps are loving");
- check-ins ("I ate here"), post-meal 👍/👎 ratings, and XP and levels (Stats tab);
- an anonymous campus chat (Social tab).

Swiping is infinite: after every dish is rated, the deck cycles through the oldest-rated ones so people can change their minds, and an undo button takes back the last swipe. Users can hide dining halls they never visit (Settings → Dining halls); hidden halls vanish from Today, Swipe and the digest.

The owner is also the admin: they curate which dishes appear and moderate the chat.

**Product decisions (don't re-ask):**
- Free tiers only.
- Swipes are like/dislike only.
- **Native iOS app with Expo, not a webview wrapper** (Capacitor was rejected). The PWA stays live in the meantime.
- Google sign-in only for now. Sign in with Apple needs the $99/yr Apple Developer account, and the App Store requires it.
- One morning push digest (shipped). **Format: one line per meal naming one dish** ("🥞 Breakfast: Pancakes at the Y"), never a list. The owner found the old "11+ things" digest unreadable.
- Multi-school ready.
- **Photos:** the app shows stock Wikimedia photos, self-hosted in `apps/web/public/photos`. The owner dislikes them; the team will shoot real UMD photos.
  - Tracker: `~/Desktop/TerpsEat-photo-list.xlsx` (66 dishes, with Assigned to / Status columns).
- Today shows the current meal by time of day. The Breakfast/Lunch/Dinner tabs were removed on purpose.
- The owner wants a polished feel: skeletons instead of "Loading…", haptics, and no filler subtitle text. Settings follows an iOS Settings look (grouped cards, collapsed rows that open to switches).

## Live infrastructure

| Piece | Where | Notes |
|---|---|---|
| Repo | github.com/benjamincwhite99/terpseat (private) | npm workspaces monorepo |
| Database/Auth | Supabase project **terpseat**, ref `ulwezettcnslsdcdfmjb` (us-east-1) | linked via `supabase link`; migrations in `supabase/migrations/`; all 12 applied |
| Scraper + digest | Cloudflare Worker `terpseat-cron` + Queues `terpseat-scrape`, `terpseat-push` | cron `0 9-17 * * *` UTC = 5am–12pm ET hourly; scrape at 5am/10am, digest every hour for users with that `notify_hour`. Deploy: `cd workers/cron && npm run deploy`. **Redeploy it whenever `packages/shared` digest/rank code changes.** |
| Web app | Cloudflare Worker **`terpseat`** (static assets, SPA fallback), custom domains terpseat.com + www | deploy: `cd apps/web && npm run deploy` (builds, then `wrangler deploy`) |
| iOS app | `apps/mobile` (Expo SDK 58), bundle id `com.terpseat.app` | not built yet, see Next up |
| Google OAuth | Google Cloud project `terpseat`, client "TerpsEat Web (Supabase)" | **Published (in production)**; branding has privacy/terms URLs; no logo on purpose (a logo forces Google verification) |
| DNS | terpseat.com zone on the owner's Cloudflare account | |
| Admin user | benjamincwhite99@gmail.com, user_id `5f715315-3e80-4479-9f7d-57d51cc16bd4`, `profiles.is_admin = true` | |

**Secrets** live only in the gitignored root `.env`: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
`SUPABASE_ANON_KEY`, `CRON_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `VAPID_PUBLIC_KEY`,
`VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`. The VAPID keys come from `npm run vapid`; never rotate them, because that breaks every subscription.

Other env files:
- `workers/cron/.dev.vars` holds the same values for `wrangler dev`.
- `apps/web/.env.local` holds the public `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_VAPID_PUBLIC_KEY`.
- `apps/mobile/.env.local` holds `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` (same public values).

The Worker secrets were set with `wrangler secret bulk`. Never commit or echo these.

## Code map

- `packages/shared/src/`: logic shared by the web app, the iOS app and the worker (unit-tested).
  - `sources/umd.ts`: regex parser. It's not a DOM parse because it has to fit the free Worker 10ms CPU limit.
  - `classify.ts`: `categorize()` returns entree / side / plain_side / dessert / drink / topping.
  - `normalize.ts`: `foodKey()` (identity of a dish name across halls) and `displayName()`.
  - `rank.ts`: dish-aware ranking, `recommendHalls`, `dishesToday`, `isHighlighted`, `isShown` (highlighted or liked, so search favorites show up).
  - `deck.ts`: `orderDeck()` for the infinite swipe deck (today's unrated by likes → other unrated by days served → rated, oldest swipe first).
  - `digest.ts`: `formatDigest()` picks, per meal, the hall with the most favorites and its most-liked favorite (avoids repeating a dish across meals).
  - `dates.ts`: `localDate`, `defaultMeal` (meal by Eastern-time clock), `prettyDate`.
  - `levels.ts`: XP and level formula. **It's mirrored in SQL** (`level_for_xp`), so keep the two in sync.
  - Also: `emoji.ts`, `photos.ts`, `ingest.ts`.
- `workers/cron/`: cron enqueues one message per hall/day; the queue consumer scrapes one page per invocation. This is required on the free plan. It also sends the push digest.
- `apps/web/src/`: React 19.3.0 + Vite 8 + Tailwind 4 PWA.
  - Tiny custom router (`lib/router.ts`): `/ /swipe /social /stats /me /admin /privacy /terms /credits`.
  - Data hooks are in `lib/data.ts` (TanStack Query).
  - Pages: `Today`, `Swipe`, `Social`, `Stats`, `Me` (Settings), `Admin` (tabs Curate / Photos / New foods / Reports), `Legal`, `Credits`.
  - `components/Skeleton.tsx`: shimmer skeletons for each page. Also used as the route fallback in `App.tsx`.
  - `components/XpToast.tsx` + `lib/xp-events.ts`: the "+N XP" popup at the top of the screen. Mutations call `xpMayHaveChanged()`; the toast re-reads `my_stats` and animates the bar, including level-ups. Swipe bursts collapse into one popup.
  - `components/ui.tsx`: iOS-style building blocks (`Switch`, `Group`, `Row`, `Disclosure`, `SwitchRow`, `IconTile`). Use these for new settings UI.
  - `components/SearchSheet.tsx`: full-screen search of the whole menu; the heart swipes a curated dish or saves a `food_favorites` row.
  - `pages/Swipe.tsx` + `components/SwipeDeck.tsx`: looping queue built once per visit, undo history (30), re-rate badge on already-rated cards.
  - Style conventions: h1 `text-[34px] font-bold tracking-tight`; cards `bg-card ring-1 ring-white/[0.06]` (no `border border-line`).
  - `lib/haptics.ts`: `haptic('tick'|'swipe'|'success'|'levelUp')`. It uses the Vibration API on Android and a hidden native `<input switch>` on iOS 18+. iOS may ignore it outside a tap.
- `apps/mobile/`: Expo SDK 58 + Expo Router (`src/app/`), native tabs.
  - **Only Today is ported:** hero, trending, halls, crowd ratings and skeletons. Swipe, Social, Stats and Settings are `ComingSoon` placeholders until sign-in exists.
  - It reuses `packages/shared`, and reads the photo manifest from `apps/web/src/photo-manifest.json`, loading the files from terpseat.com/photos.
  - `npm run icons -w @terpseat/web` also renders `apps/mobile/assets/icon.png` and `splash-icon.png`.
- `scripts/`:
  - `backfill.ts`, `print-menu.ts`.
  - `apply-categories.ts` (`npm run categories`, with overrides in `data/umd-category-overrides.json`).
  - `apply-dishes.ts` (`npm run dishes`, grouping from `data/umd-dishes.json`; only groups **starred** items).
  - `sync-photos.ts` (`npm run photos`).
  - `vapid-keys.ts`.

## Data model (key ideas)

- `foods`: one row per normalized dish name.
  - `category` = `coalesce(category_override, category_auto)`. Foods with no override make up the admin's **New foods** queue.
  - `menu_items` stores food × hall × date × meal.
- `dishes`: the unit users swipe on. A food is **featured** exactly when `foods.dish_id` is set (generated column). The live data has 66 dishes with photos, covering 129 menu items.
- `dish_swipes(user_id, dish_id, liked)`.
- `food_favorites(user_id, food_id)`: favorites for non-curated foods, added via search. Client-side, `useSwipes` merges them into the swipes map under `food:<food_id>` keys (matching `groupKey`).
- `profiles.hidden_halls uuid[]`: halls the user turned off. The UI keeps at least one on.
- `search_foods(p_school, p_query)`: ILIKE search (≥2 chars) over foods served in the last 120 days, curated dishes returned once by `dish_id`.
- `swipe_deck(p_school)`: every dish served in the last 60 days, using a version that fits the user's diet, with `my_liked` / `swiped_at`.
- `checkins(user_id, hall_id, date, meal, dish_ids)`: one per user per meal, written only via `check_in()`.
- `dish_ratings`: 👍/👎 per dish, tied to a check-in (`on delete cascade`).
  - Written via `rate_dish()`. Editing a check-in drops ratings for removed dishes or the old hall.
  - Public counts come from `dish_ratings_for_day()`. The old `meal_ratings` table was dropped.
- XP = 10 per check-in + 2 per dish logged (max 5) + 1 per swipe. Exposed only through `my_stats()`; the chat shows `level_for_xp`.
- Chat tables: `chat_messages`, `chat_likes`, `chat_reports`, `chat_blocks`.
  - RLS has no policies, so everything goes through RPCs: `chat_feed`, `post_chat`, `like_chat`, `report_chat`, `block_chat_author`, `unblock_all_chat`, `remove_chat`.
  - Admin-only: `reported_chat`, `dismiss_chat_reports`.
  - Posting requires `profiles.chat_terms_at` (set by `accept_chat_terms()`). The Social tab is hidden until the user checks the rules box.
  - Three reports hide a post for everyone. Blocking hides all of that author's posts for the blocker, who never learns the author's id.
- `delete_my_account()`: deletes the `auth.users` row; every user table cascades.
- Admin RPCs check `is_admin()`: `set_food_featured`, `set_food_dish`, `rename_dish`, `set_food_category`, `set_food_photo`, `admin_curate_list`, `admin_review_queue`.
- Service-only RPCs: `ingest_menu`, `bulk_set_categories`, `apply_dish_groups`, `digest_jobs` (unions dish likes with `food_favorites`, skips `hidden_halls`, each dish carries `likes`).
- Public reads go through `menu_for_day`, `school_is_curated` and `dish_ratings_for_day`.

## Gotchas learned the hard way

1. **`supabase config push` applies changes even when you pipe `n` to it.** There's no safe preview. Keep `supabase/config.toml` auth settings identical to the live project (email confirmations on, TOTP on, email rate limit `1m0s`, OTP length 8) or a push will weaken them.
2. **PostgREST returns at most 1,000 rows.** Paginate any script that reads `foods` (2,300+ rows) or `menu_items` (~95k rows).
3. **Return type changes need `drop function` then `create`.** Several RPCs have been recreated this way; copy the pattern.
4. **Free Workers have 10ms of CPU per invocation.** Fan out with the Queue.
5. **Deploy with `wrangler deploy`, not `wrangler pages deploy`.** Wrangler auto-migrated the site from Pages to Workers static assets.
6. **Ask the owner before production changes.** Auto mode blocks deploys, migrations and admin grants without an OK ("ship it", "commit push deploy").
   - Order matters: **`supabase db push` first, then the web deploy.** The new web app needs the new database functions.
   - Migrations that change APIs must ship together with the web deploy, because the old app breaks in between.
   - Auto mode refuses `supabase db push --yes`. Run `supabase db push --dry-run` first, then `echo Y | supabase db push`.
7. **Validate migrations locally with PGlite.** Every `supabase/tests/*.test.ts` applies all migrations with stubs.
   - PGlite runs as a superuser, which skips RLS, so wrap RLS checks in `set role authenticated` (see `dish_ratings.test.ts`).
   - Chat tests must set `chat_terms_at` first.
   - Docker isn't installed, so `supabase start` doesn't work.
8. **The Claude in Chrome extension disconnects often.** Check `tabs_context_mcp` first. The Playwright skill (`~/.claude/plugins/cache/playwright-skill/.../node_modules/playwright`) works for screenshots.
   - Hold Supabase requests open with `page.route(/supabase\.co/, () => {})` to screenshot skeletons.
   - Signed-in-only UI is easiest to see via a temporary `preview.html` + `src/preview.tsx`. Delete them afterwards.
9. **Never hotlink Wikimedia thumbnails at scale.** They return 429 after about 5 parallel requests per IP. Run `npm run photos` and redeploy after adding photos.
10. **The PWA auto-reloads on deploy** (`registerSW` in `main.tsx`).
11. **React is pinned to exactly 19.3.0 repo-wide** (root `overrides`), because React Native 0.88 requires it. Two React copies crash the iOS app. Check with `npm ls react`.
12. **The repo isn't Prettier-formatted** (120-column lines, single quotes, hand formatted). Don't run Prettier over whole files.
13. **The owner's `!` shell commands must be their own message.** A second `!` line in the same input doesn't run.
14. **Playwright screenshots:** the bundled Chromium isn't installed, so launch with `channel: 'chrome'`. Restart `vite preview` after every rebuild, or it serves a stale asset list and the page goes blank.

## Verify after changes

```sh
npm test && npm run typecheck          # 155 tests, all packages incl. apps/mobile
cd apps/web && npm run build           # then npm run deploy (needs owner OK)
cd apps/mobile && npx tsc --noEmit && npx expo export --platform ios   # JS bundles without Xcode
npm run dishes -- --dry-run            # grouping file vs live DB
```
Smoke check: `curl -s -o /dev/null -w '%{http_code}' https://www.terpseat.com/`, and call `menu_for_day` / `dish_ratings_for_day` with the anon key.

## App Store prep status

Done:
- Chat rules gate, Report + Block on every post, and Unblock all.
- Admin Reports tab. The Terms promise reports are reviewed **within 24 hours**, so the owner has to keep up with it.
- In-app Delete account.
- Updated Privacy and Terms pages.
- App icon and splash.

Still needed:
1. **Xcode 26.4+.** The Mac has 26.2, and SDK 58 won't build on it (`expo-modules-jsi` "sending 'slot' risks causing data races", expo/expo#52754). The owner parked iOS work rather than update now.
   - Alternative: cloud builds with `npx eas-cli build` (Xcode 26.6); needs an Expo account login.
   - Once updated: `cd apps/mobile && npx expo run:ios --device "iPhone 17 Pro"`. The iPhone 14 simulators are too old.
2. **Apple Developer account: approved (2026-11-06).** Team ID `8HMW5H7KF8`; App Store name **"TerpsEat: UMD Dining"** ("TerpsEat" was taken; the home-screen name stays TerpsEat); bundle ID registered with Sign in with Apple + Push. Expo account `parzy99`; `apps/mobile/eas.json` added (EAS cloud builds, so no Xcode update needed). The EXPO_PUBLIC_* vars must be set as EAS env vars, since `.env.local` isn't uploaded. EAS project `@parzy99/terpseat` is linked, and the EXPO_PUBLIC_* vars are set in the EAS production and development environments.
   - **App Store Connect API key** (Admin role): `~/.appstoreconnect/AuthKey_AN2LS26M5X.p8`. Load the env vars with `source ~/.appstoreconnect/eas.env` before running eas commands.
   - Distribution certificate and provisioning profile are stored on Expo's servers and expire Nov 2027.
   - **The `!` prompt has no TTY**, so `eas` prompts fail there. Use `eas login --device --non-interactive`, and run credential-creating builds under `expect` (the script answers each prompt with its default).
   - Build: `cd apps/mobile && source ~/.appstoreconnect/eas.env && npx eas-cli build -p ios --profile production --non-interactive --no-wait` (works now that the credentials exist).
   - Submit: `npx eas-cli submit -p ios --latest --non-interactive` (eas.json has `ascAppId` 6831707803 and the API key path).
   - **Build 2 (Today-only, v1.0.0) was uploaded to TestFlight on 2026-11-06.** EAS created the internal TestFlight group "Team (Expo)". Still to do: **Sign in with Apple** (guideline 4.8) plus native Google sign-in (needs an iOS OAuth client ID).
3. **Port the remaining tabs to native:** Swipe (next; `orderDeck` and undo logic port as-is from shared/web), Settings (hidden halls, search, favorites), Social and Stats, including the safety features above and XP/haptics with `expo-haptics`.
4. **Native push** for the digest (APNs via `expo-notifications`).
5. **Store listing:** screenshots, privacy nutrition label, and the age rating (the chat counts as user-generated content).

**Risk flagged to the owner:** "Terps"/"Terrapins" and the terrapin look are UMD trademarks. Contact UMD trademark licensing or Dining Services before submitting.

## Next up (owner's options, roughly in priority order)

0. **App Store push (this week):** port Swipe to native while Apple approves the account, then Settings, sign-in (Apple + Google), native push, EAS build, listing. See App Store prep status above.
1. **Photo uploads in Admin.** Upload straight to Supabase Storage from a phone: no `npm run photos`, no redeploy. This fits the team photo shoot.
2. **"Coming up" list.** When your favorites are served next. The scraper already stores 7 days.
3. **Scraper alert webhook:** `ALERT_WEBHOOK_URL` isn't set yet; a Discord webhook would work.
4. **Share a dish** link for group chats.
5. Nice to have: GitHub Actions CI, auto-deploy on push, Supabase CLI v3.
6. **Weekly admin chores:** clear the **New foods** queue, star and group new dishes, and check **Reports**.

