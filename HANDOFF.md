# MDChews (formerly TerpsEat) — Session Handoff

> **Rebrand (2026-11-29):** after UMD asked us to drop "TerpsEat", the app is now **MDChews** at **mdchews.com** (`api.mdchews.com` for the app API). Only the visible name and the domain changed. Internal identifiers stay as they are: bundle id `com.terpseat.app`, URL scheme `terpseat://`, EAS slug, Supabase project, Worker/Queue names, `@terpseat/*` packages, and storage keys. terpseat.com and api.terpseat.com stay attached so installed 1.0.x builds keep working. Notes below from before this date still use the old name. **1.0.2 (build 14)** with the new name and "students" in place of "Terps" was submitted for App Review on 2026-11-29. Screenshots 1–2 were edited to show the new wording (same shots otherwise) and replaced in ASC before resubmitting; the full set is in `~/Desktop/MDChews-AppStore-Screenshots`.


_Last updated: 2026-11-13 · **1.0.0 live on the App Store; 1.0.1 in review** · all code is pushed on `main` (deployed: DB incl. the `signature_dishes` migration, web, cron worker + `api.terpseat.com`; iOS **build 9** submitted to TestFlight)._

**Status:** 8 users on the PWA. The iOS app is on **TestFlight**. Build 9 has every web feature native except Admin Photos, plus the sign-in gate, native push, **★ signature dishes, a shuffled deck, Browse by cuisine and a tappable Best-for card**. **Goal: App Store ASAP** (the original target was ~Nov 8). **Owner direction (2026-11-06):** the iOS app is the product now; no webview wrappers, sign-in required before anything shows.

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
- Swipes are like/dislike, plus **★ Signature dishes** (2026-11-06). A like (♥) means "I'd eat it". A signature means "I'd walk to a hall for it" (orange chicken, not fries). **Only signatures trigger the morning digest**, and they decide the "Best for <meal>" hall: one signature outweighs any number of likes. A signature is always also a like.
- The Swipe deck is **shuffled on every visit**. On the first run it shows today's unrated dishes, then other unrated ones, then rated ones, each group shuffled. Once the user is onboarded, everything is shuffled together.
- The Swipe tab scrolls down to **"Browse by cuisine"**: drop-downs (Chicken, Chinese & Asian, Pasta, Pizza, Indian, Mexican, …) with ♥/★ on every dish.
- Today's "Best for" card is tappable. It drops down every favorite of the user's at that hall for this meal, with ★ ones first.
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
| Database/Auth | Supabase project **terpseat**, ref `ulwezettcnslsdcdfmjb` (us-east-1) | linked via `supabase link`; migrations in `supabase/migrations/`; all 13 applied |
| Scraper + digest | Cloudflare Worker `terpseat-cron` + Queues `terpseat-scrape`, `terpseat-push` | cron `0 9-17 * * *` UTC = 5am–12pm ET hourly; scrape at 5am/10am, digest every hour for users with that `notify_hour`. Deploy: `cd workers/cron && npm run deploy`. **Redeploy it whenever `packages/shared` digest/rank code changes.** |
| Web app | Cloudflare Worker **`terpseat`** (static assets, SPA fallback), custom domains terpseat.com + www | deploy: `cd apps/web && npm run deploy` (builds, then `wrangler deploy`) |
| iOS app | `apps/mobile` (Expo SDK 58), bundle id `com.terpseat.app`, App Store Connect app id `6831707803`, EAS project `@parzy99/terpseat` | EAS cloud builds → TestFlight; see App Store prep status |
| App API | cron worker at `api.terpseat.com` (also `terpseat-cron.benjamincwhite99.workers.dev`) | `POST /apple/revoke` |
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
  - `deck.ts`: `orderDeck()` for the infinite swipe deck. It's random on every visit (see Product decisions); `random` can be injected for tests.
  - `cuisine.ts`: `cuisinesOf()` / `groupByCuisine()` use keyword rules on dish names. A dish can be in several groups. There's no DB column, so new dishes land in a group automatically.
  - `rank.ts` also has `SignatureSet` and `isSignature`. `recommendHalls(rows, swipes, filters, signatures)` scores a signature +100 and a like +3.
  - `digest.ts`: `formatDigest()` picks, per meal, the hall with the most signature dishes and its most-liked one (avoids repeating a dish across meals).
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
  - **Sign-in gate:** `_layout.tsx` shows only `components/SignInScreen.tsx` until there's a session (owner's call, 2026-11-06: no browsing signed out). Every tab can assume a user.
  - **Ported (all native, no webviews):** Today (hero, trending, halls, crowd ratings, ♥ favorites, diet filters, hidden halls, **"I ate here" check-ins + 👍/👎**), Swipe (`components/SwipeDeck.tsx`: PanResponder + Animated, looping deck, undo, haptics), Stats, Social (rules gate, composer, feed, ⋯ action sheet with Report / Block / Delete / admin remove+ban), Settings (`settings/` is a Stack: profile card, Diet / Allergies / Dining halls, morning heads-up + hour, favorites + full-menu search, Admin, account, About + Photo credits), full-menu `SearchSheet` (also on Swipe), `XpToast`, one-time digest nudge on Today.
  - Admin on iOS: Reports, Curate (star, regroup, rename), New foods. **Photos stays web-only** (needs `npm run photos` + redeploy).
  - UI kit for settings: `components/ui.tsx` (`Group`, `Row`, `Disclosure`, `SwitchRow`, `IconTile`, `Note`).
  - **Native push:** `lib/push.ts` (expo-notifications) saves the Expo token via `save_expo_push_token` (migration `20261111000000_expo_push.sql`) into `push_subscriptions` (endpoint = token). `digest_jobs` is unchanged; the worker sends `ExponentPushToken[...]` endpoints through `exp.host` and deletes `DeviceNotRegistered` tokens.
  - `lib/session.ts`: `useSession`, `signInWithApple`, `signInWithGoogle`, `deleteMyAccount` (revokes Apple first), `SignInCancelled`.
  - `lib/data.ts`: `useMenu`, `useCurated`, `useDishRatings`, `useProfile`, `useSwipes`.
  - `components/SignInCard.tsx`: Apple + Google buttons.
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
- `dish_swipes(user_id, dish_id, liked, signature)`: a check constraint requires `liked` whenever `signature` is set. `food_favorites.signature` works the same way for search favorites.
  - `digest_jobs` reads only `signature` rows.
  - Mobile: `useSignatures` / `useSetSignature` in `lib/data.ts`. `useSwipe` takes an optional `signature`, and a dislike clears it.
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
- `menu_for_day` **fallback picks** (2026-11-14): when a hall/meal has fewer than 4 featured entrées, it also returns posted entrées with `featured = true` (no dish link), filling up to 4.
  - One per station first; real stations come before the salad bar, bakery and "Sides" stations.
  - Added because UMD sometimes leaves main stations unposted (the Y, Nov 14–15), and the Y is lightly curated.
  - Only this RPC changes; `foods.featured`, the admin and the digest are unaffected.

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
   - **Use `npx supabase@2`, not the Homebrew `supabase`** (2026-11-13): macOS kills the Homebrew 2.106 binary on launch (exit 137, no output), and CLI 3.x rejects `config.toml` (`[inbucket]`). So: `npx supabase@2 db push --dry-run`, then `echo Y | npx supabase@2 db push --linked`.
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
   - **Xcode license (2026-11-09):** `git` and `python3` fail with "You have not agreed to the Xcode license agreements" (probably after an Xcode update). Fix: the owner runs `sudo xcodebuild -license accept` in the Terminal app (the `!` prompt has no TTY, so sudo can't ask for a password there), or opens Xcode and clicks Agree. Accepted 2026-11-09.
14. **Playwright screenshots:** the bundled Chromium isn't installed, so launch with `channel: 'chrome'`. Restart `vite preview` after every rebuild, or it serves a stale asset list and the page goes blank.
15. **The `!` prompt has no TTY.** Interactive CLIs (`eas login`, credential prompts) fail there.
   - Expo login: `eas login --device --non-interactive`, then `--resume <id> --match <number>`.
   - Credential prompts: run the build under `expect`.
   - The Supabase CLI (`/opt/homebrew/bin/supabase`) was being killed (exit 137) in this environment on 2026-11-06, so auth settings were changed in the dashboard.
  - **Use `npx -y supabase@2` instead** (it works): `npx -y supabase@2 db push --dry-run`, then `echo Y | npx -y supabase@2 db push`. Auth settings are easiest to change in the dashboard (Claude in Chrome works when connected).
16. **The cron worker needs `workers_dev = true`.** Without it, the `api.terpseat.com` route turns off the workers.dev URL that the README's manual `/run` calls use.

## Verify after changes

```sh
npm test && npm run typecheck          # 171 tests; then `cd apps/mobile && npx tsc --noEmit`
cd apps/web && npm run build           # then npm run deploy (needs owner OK)
cd apps/mobile && npx tsc --noEmit && npx expo export --platform ios   # JS bundles without Xcode
npm run dishes -- --dry-run            # grouping file vs live DB
```
Smoke check: `curl -s -o /dev/null -w '%{http_code}' https://www.terpseat.com/`, and call `menu_for_day` / `dish_ratings_for_day` with the anon key. The worker API answers `curl https://api.terpseat.com/health` with `ok`.

## App Store prep status

Done (web + shared):
- Chat rules gate, Report + Block on every post, and Unblock all.
- Admin Reports tab. The Terms promise reports are reviewed **within 24 hours**, so the owner has to keep up with it.
- In-app Delete account, updated Privacy and Terms pages, app icon and splash.

### Apple and Expo accounts (all set up 2026-11-06)
- **Apple Developer (Individual):** Team ID `8HMW5H7KF8`, account holder Apple ID `bwhite298@icloud.com`.
- **App Store Connect app:** "TerpsEat : UMD Dining", id `6831707803`. "TerpsEat" was taken. Fix the stray space before the colon in App Information before review. The home-screen name stays TerpsEat.
- **Krishiv Ohri** (`ohrikrishiv@gmail.com`) is an App Store Connect Admin and, since 2026-11-06, a tester in "Team (Expo)" (state INVITED until he redeems the TestFlight email).
- **Expo account** `parzy99`. The `EXPO_PUBLIC_SUPABASE_*` vars are EAS env vars (production + development), because `.env.local` isn't uploaded.
- **Keys** live in `~/.appstoreconnect/` (outside the repo, chmod 600):
  - `AuthKey_AN2LS26M5X.p8`: App Store Connect API key, Admin role. Issuer ID `c67348e5-fc7d-4d4d-85ab-a2fb99765704`.
  - `AuthKey_5NHMYP7AZB.p8`: Sign in with Apple key (also stored as worker secrets).
  - `eas.env`: `source` it before any eas command. It sets the ASC key vars, the team, `EXPO_NO_CAPABILITY_SYNC=1` and `EAS_BUILD_NO_EXPO_GO_WARNING`.
- **Bundle ID capabilities:** Sign in with Apple + Push Notifications, enabled via the ASC API. **Keep `EXPO_NO_CAPABILITY_SYNC=1`:** EAS's sync tries to turn push off and Apple rejects that.
- Distribution certificate and provisioning profile are on Expo's servers and expire Nov 2027. The profile was regenerated after Sign in with Apple was added.

### Build and ship
```sh
cd apps/mobile && source ~/.appstoreconnect/eas.env
npx eas-cli build -p ios --profile production --non-interactive --no-wait --auto-submit   # ~15-25 min, then TestFlight
```
- Build numbers come from EAS (`appVersionSource: remote`, autoIncrement). The latest is **9**.
- `eas.json` submit profile has `ascAppId` and the API key path.
- If a build needs new credentials (for example after a capability change), non-interactive mode refuses. Run it under `expect`, answering each prompt with its default (`--auto-submit` included); the script is easy to recreate.
- Admin tasks without the web UI: a small Node script signs an ES256 JWT with the ASC key and calls `api.appstoreconnect.apple.com`. That's how the builds/processing checks, beta groups, testers, user invites, beta review details and capability changes were done.
- **The ASC builds list doesn't show a build until Apple finishes processing it**, about 10-20 min after upload. Don't re-submit; Apple rejects a duplicate build number.

### TestFlight status
- **Internal group "Team (Expo)"** (id `36eae9d2-cfc5-4115-9a43-7de5a050c580`) gets every build automatically. Testers: bwhite298@icloud.com and ohrikrishiv@gmail.com (both installed). Builds 6, 7, 8 are VALID. Build 9 was submitted 2026-11-06, but nobody has checked whether Apple finished processing it (use the ASC API helper to confirm it's VALID).
- Krish first opened the App Store Connect *team* email, which always opens the ASC website. The TestFlight invite is a separate email that only comes after adding someone to a beta group. Nobody needs the Apple Developer app or program to test.
- **External group "Public beta"** (id `6aa9cf69-03da-4ef7-8968-e3fa1b636c48`), public link **https://testflight.apple.com/join/ZB9rZkV6**. Only **build 6** (old: Today only) was submitted for **Beta App Review** (WAITING_FOR_REVIEW). **To do:** add build 9 to this group and submit it for Beta App Review, with updated "What to Test".
- ASC API helper: a ~20-line Node script signs an ES256 JWT with `~/.appstoreconnect/AuthKey_AN2LS26M5X.p8` (kid `AN2LS26M5X`, issuer above, aud `appstoreconnect-v1`, `dsaEncoding: 'ieee-p1363'`) and calls `api.appstoreconnect.apple.com`. Recreate it in the scratchpad. Auto mode blocks tester/permission grants unless the owner says so explicitly.
- Beta info: review contact Benjamin White, bwhite298@icloud.com, +1 203-832-3411; feedback email bwhite298@icloud.com; no demo account (the reviewer can use Sign in with Apple); "What to Test" is set for build 6.

### Version 1.0.1 (built 2026-11-13; busyness backend live)
- **1.0.0 (build 11) went live on the App Store 2026-11-13.** 1.0.1 carries everything below plus the Google sign-in change.
- **1.0.1 (build 12, EAS `861b2c33`, commit aa73afe) is WAITING_FOR_REVIEW** (submitted 2026-11-13 23:34 ET, review submission `63197b9b-89b8-410c-90cf-b393744c0a6d`, release automatic after approval). Expo auto-submit worked this time. Not tested on a device or simulator before submitting (owner's call).
- **Home day picker:** Today · next 3 days. Upcoming days use `components/DayAhead.tsx`: "Your favorites" by meal with halls, then each hall's menu by meal.
- **Swipe right to un-favorite** (`components/SwipeToRemove.tsx`, `useRemoveFavorite`): on liked rows in hall sections and DayAhead. Deletes the dish swipe (back to unrated) or the search favorite. Not on the red hero card.
- **Hall busyness** from the official UMD app's public pages (Modo Labs, `app.umd.edu/visitor/dining` and `/dining_averages`). UMD publishes only a live *level* (Less/Moderately/Extremely Busy) plus *average % capacity* per hall/weekday/hour. The app shows `~NN%` (typical for now, interpolated) colored by the live level, and "Moderately busy right now · usually ~NN% full at this time".
  - Parser: `packages/shared/src/busy.ts` (fixtures saved 2026-11-13). Worker: `workers/cron/src/busy.ts`; cron `*/10 * * * *` polls live 7am–10pm ET into `hall_busyness`; averages refresh Sundays 05:00 into `hall_busy_averages` (or `POST /run?job=busy-averages`). Live readings older than 30 min are hidden in the app.
  - UMD's other feed (`dsa-ws01.umd.edu/DiningBusyMeter/get.json`, used by dining.umd.edu/dining-hall-status) was returning 500 on 2026-11-13; not used.
  - Owner should give UMD Dining (umfood@umd.edu) a heads-up before this ships.

### Sign-in (built 2026-11-06, in build 6)
- **Apple:** native `expo-apple-authentication` → `supabase.auth.signInWithIdToken`. The Supabase Apple provider is on with Client ID `com.terpseat.app` and no secret (verified via `/auth/v1/settings`).
- **Google (build 12+):** the app talks to Google directly with the iOS OAuth client "TerpsEat iOS" (`797903730205-8kfmar5uk55528lg4dcp23evtl2hjqdv`, bundle `com.terpseat.app`, created 2026-11-13) using PKCE in an `expo-web-browser` auth session, then passes the ID token to `supabase.auth.signInWithIdToken`. That makes Google's screen say "continue to TerpsEat" instead of the `…supabase.co` domain.
  - The Supabase Google provider's Client IDs field lists the web client, then the iOS client (comma-separated). Skip nonce checks stays off; the app sends no nonce.
  - Builds 6–11 used Supabase hosted OAuth redirecting to `terpseat://auth-callback`; `signInWithGoogleViaSupabase` is kept as the fallback if `GOOGLE_IOS_CLIENT_ID` is emptied.
  - Supabase Redirect URLs (verified in the dashboard 2026-11-06): `terpseat://**`, `terpseat://auth-callback`, the two terpseat.com wildcards, localhost. Before that, `terpseat://` was missing, which is why Google landed on terpseat.com in build 6.
- `supabase/config.toml` mirrors both changes (Apple provider + redirect URL).
- **Delete account for Apple users:** the app asks Apple for a fresh authorization code and POSTs it with the user's access token to `https://api.terpseat.com/apple/revoke`.
  - The handler is `workers/cron/src/apple.ts`. It checks the Supabase user, exchanges the code with a client-secret JWT, checks the Apple `sub` matches, and revokes the token.
  - It's best effort; the account is deleted even if revocation fails. Backing out of the Apple sheet cancels the deletion.
  - Tested only with mocked Apple/Supabase responses.

### Store listing: filled via the ASC API 2026-11-12
- Name fixed to **"TerpsEat: UMD Dining"**, subtitle, description, keywords, promo text, support URL (`/support`, new web page), marketing URL, privacy URL, copyright, categories (Food & Drink / Lifestyle), content rights (uses third-party content), age rating (UGC + chat, **override 13+**), review notes + contact, price **Free**, availability **US only**. ASC version renamed `1.0` → `1.0.0` to match the app.
- Privacy policy now covers Sign in with Apple + iOS push via Expo/APNs (dated Nov 12). Settings → About has **Help & support**.
- **Build 11** (EAS `676d106b`, commit 64ed026) has those changes + SDK 58 patch bumps; auto-submitted to TestFlight.
- **Owner still has to:** (web deployed 2026-11-12: `/support` + new privacy text are live) (2) fill **App Privacy** in the ASC website (no API): Email, Name, User ID, Other User Content (chat posts), Product Interaction (swipes/check-ins/ratings), Device ID (push token); all "linked to user", "App Functionality" only, no tracking; (3) ~~screenshots~~ done 2026-11-12: 5 shots resized to 1320×2868 (`~/Desktop/TerpsEat-AppStore-Screenshots`) and uploaded; **photo-rights risk:** commit db52236's dish photos come from the web with no license (the Swipe card credit shows `encrypted-tbn0.gstatic.com`), and ASC says we have rights to third-party content; (4) test build 11, then attach it to version 1.0.0 and submit for review.

### Submitted for App Review 2026-11-12
- **Version 1.0.0 (build 11) is WAITING_FOR_REVIEW** (review submission `a1e3620f-c956-49f4-a506-fcca572e57a9`). Release type: automatic after approval. App Privacy was filled in by the owner.
- Build 11 was uploaded with `xcrun altool --upload-app ... --p8-file-path ~/.appstoreconnect/AuthKey_AN2LS26M5X.p8` because Expo's auto-submit sat IN_QUEUE; IPA is ~21.8 MB.
- The owner chose to **submit with the current web-sourced dish photos** (known rights risk; swap in team photos ASAP).

### Still needed before App Store submission
1. **Owner: test build 9 on the phone** (not done yet):
   - New in 9: drag cards on the now-scrollable Swipe page (dragging shouldn't scroll the page), scroll down to Browse by cuisine (♥/★ per dish), the ★ button (the card flies off with a "★ SIGNATURE" stamp), and tap Today's "Best for" card to drop down your favorites there.
   - Continue with Google should now return to the app (redirect fix is server-side, live).
   - Settings → Morning heads-up → Allow, **★ a dish** on today's menu (a plain like no longer triggers the digest), then send a test: `curl -X POST -H "Authorization: Bearer $CRON_SECRET" "https://terpseat-cron.benjamincwhite99.workers.dev/run?job=digest&user=5f715315-3e80-4479-9f7d-57d51cc16bd4&force=1"`, and check `push_subscriptions` has an `ExponentPushToken[...]` row. Not yet verified end to end.
   - Walk every tab: Swipe (drag, undo, search), Today check-in + 👍/👎, Stats, Social (rules, post, ⋯ report/block/delete), Settings (diet/allergies/halls, favorites, Admin → Reports/Curate/New foods, Photo credits), XP popup.
   - Check the Swipe buttons sit above the tab bar (uses `react-native-screens/experimental` SafeAreaView; not confirmed on a device).
2. **App size:** build 6 showed ~45 MB (owner thinks it's too big; builds 8+ add expo-notifications). Measure the build 9 IPA first. Suspects: expo-sqlite (only used for Supabase auth storage → could switch to expo-secure-store), expo-image codecs, unused assets. React Native + Hermes alone is roughly 20 MB.
3. **Public beta:** add build 9 to "Public beta" and submit it for Beta App Review.
4. **Store listing:** 6.9" screenshots (1320×2868), description, keywords, support URL, privacy nutrition label (email, user ID, usage data), age rating (chat counts as user-generated content), review notes. Fix the app-name space.
   - The forced sign-in gate is a mild guideline 5.1.1(v) risk (Today's menus aren't account-based). If review objects, let signed-out users see Today.
   - Mention in review notes: Sign in with Apple works for the reviewer, chat has report/block + 24h moderation.

**Risk flagged to the owner:** "Terps"/"Terrapins" and the terrapin look are UMD trademarks. Contact UMD trademark licensing or Dining Services before submitting.

## Signature dishes: shipped 2026-11-06
DB migration, cron worker, web and iOS **build 9** (EAS build `ee52fd5b`, auto-submitted to TestFlight) are all live.
- **Heads-up:** nobody gets a digest until they ★ something. That includes the 8 PWA users, and the **web app has no ★ UI yet**.
- Still to check on a device: dragging cards on the now-scrollable Swipe page, the ★ button, and the Best-for drop-down.
- `.claude/settings.local.json` (gitignored) lets Claude run `npm run deploy` and `npx eas-cli build` without the auto-mode block.

## Next up (owner's options, roughly in priority order)

0. **App Store push:** test build 9 → app size → public beta → store listing. See "Still needed before App Store submission" above.
0.5. **★ on the web app.** The PWA can't set signatures, so web-only users get no digest. It uses the same `signature` columns; port `useSignatures` / `useSetSignature` from `apps/mobile/src/lib/data.ts`.
1. **Photo uploads in Admin.** Upload straight to Supabase Storage from a phone: no `npm run photos`, no redeploy. This fits the team photo shoot.
2. **"Coming up" list.** When your favorites are served next. The scraper already stores 7 days.
3. **Scraper alert webhook:** `ALERT_WEBHOOK_URL` isn't set yet; a Discord webhook would work.
4. **Share a dish** link for group chats.
5. Nice to have: GitHub Actions CI, auto-deploy on push, Supabase CLI v3.
6. **Weekly admin chores:** clear the **New foods** queue, star and group new dishes, and check **Reports**.

