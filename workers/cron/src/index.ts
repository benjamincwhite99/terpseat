/**
 * TerpsEat cron worker (Workers Free friendly).
 *
 * Free Workers get ~10ms CPU per invocation and a UMD menu page costs ~5ms to
 * parse, so one invocation can't scrape all 24 hall-days. Instead:
 *   cron  → enqueue one message per hall/date (near-zero CPU)
 *   queue → consumer handles ONE hall/date per invocation (max_batch_size = 1),
 *           each with its own CPU budget; failures retry automatically.
 *
 * Cloudflare cron runs in UTC, so wrangler.toml schedules both DST candidates
 * and the handler gates on the local hour:
 *   05:00 local → today + next LOOKAHEAD_DAYS
 *   10:00 local → today only (menus change during the morning)
 *   05:00–12:00 local, hourly → morning digest for users who picked that hour
 *
 * Digest: the `digest_jobs` RPC does the matching in SQL and marks users as
 * sent; the cron formats each row and enqueues one push per subscription on
 * the separate push queue (encryption is per message, so it fans out too).
 *
 * Busyness (busy.ts): a second cron every 10 minutes reads the UMD app's live hall levels
 * while halls are open (7am–10pm local); hourly averages are re-read Sundays at 05:00.
 *
 * Manual (Authorization: Bearer <CRON_SECRET>):
 *   POST /run?job=scrape&days=0
 *   POST /run?job=busy | busy-averages
 *   POST /run?job=digest&user=<uuid>[&force=1]   one user's digest now
 *
 * App (Authorization: Bearer <Supabase access token>):
 *   POST /apple/revoke {code}   revoke Sign in with Apple on account deletion (apple.ts)
 */
import { buildPushPayload } from '@block65/webcrypto-web-push';
import {
  addDays,
  formatDigest,
  localDate,
  localHour,
  pushToSupabase,
  scrapeHallDay,
  umdAdapter,
  type DigestDish,
  type DigestMessage,
  type MenuSourceAdapter,
} from '@terpseat/shared';
import { handleAppleRevoke, type AppleEnv } from './apple';
import { refreshBusyAverages, refreshLiveBusy } from './busy';

export interface ScrapeJob {
  school: string;
  hallSourceId: string;
  date: string;
  /** True when `date` is today in the school's timezone; empty results alert. */
  isToday: boolean;
}

export interface PushJob {
  endpoint: string;
  p256dh: string;
  auth: string;
  message: DigestMessage;
}

export interface Env extends AppleEnv {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  CRON_SECRET: string;
  /** Optional Discord/Slack-compatible webhook for scraper failures. */
  ALERT_WEBHOOK_URL?: string;
  LOOKAHEAD_DAYS?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  SCRAPE_QUEUE: Queue<ScrapeJob>;
  PUSH_QUEUE: Queue<PushJob>;
}

const PUSH_QUEUE_NAME = 'terpseat-push';
const DIGEST_HOURS = [5, 6, 7, 8, 9, 10, 11, 12];
/** Must match the 10-minute entry in wrangler.toml. */
const BUSY_CRON = '*/10 * * * *';
/** Local hours to poll live busyness: halls open around 7am and close by 10pm. */
const BUSY_HOURS = { from: 7, to: 21 };

const ADAPTERS: MenuSourceAdapter[] = [umdAdapter];
const adapterFor = (slug: string) => ADAPTERS.find((a) => a.schoolSlug === slug);

function buildJobs(now: Date, days: number): ScrapeJob[] {
  const jobs: ScrapeJob[] = [];
  for (const adapter of ADAPTERS) {
    const today = localDate(now, adapter.timezone);
    for (let i = 0; i <= days; i++) {
      const date = addDays(today, i);
      for (const hall of adapter.halls) {
        jobs.push({ school: adapter.schoolSlug, hallSourceId: hall.sourceId, date, isToday: i === 0 });
      }
    }
  }
  return jobs;
}

async function enqueue<T>(queue: Queue<T>, jobs: T[]): Promise<void> {
  // sendBatch accepts up to 100 messages per call.
  for (let i = 0; i < jobs.length; i += 100) {
    await queue.sendBatch(jobs.slice(i, i + 100).map((body) => ({ body })));
  }
}

async function supabase(env: Env, path: string, init: { method: string; body?: unknown }): Promise<Response> {
  const res = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${path}`, {
    method: init.method,
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!res.ok) throw new Error(`${init.method} ${path} failed (${res.status}): ${await res.text()}`);
  return res;
}

interface DigestRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  dishes: DigestDish[];
}

/** Match users due at `hour` (marking them sent) and enqueue one push per subscription. */
async function runDigest(env: Env, date: string, hour: number, userId?: string): Promise<number> {
  const res = await supabase(env, 'rpc/digest_jobs', {
    method: 'POST',
    body: { p_date: date, p_hour: hour, p_user_id: userId ?? null },
  });
  const rows = (await res.json()) as DigestRow[];
  const jobs = rows.map((r) => ({ endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth, message: formatDigest(r.dishes) }));
  await enqueue(env.PUSH_QUEUE, jobs);
  console.log(`digest ${date} ${hour}:00 → ${jobs.length} pushes`);
  return jobs.length;
}

const isExpoToken = (endpoint: string) => /^Expo(nent)?PushToken\[/.test(endpoint);

const forget = (env: Env, endpoint: string) =>
  supabase(env, `push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`, { method: 'DELETE' });

/** iOS app: send through Expo's push service. Returns false when the token is dead (and deletes it). */
async function sendExpoPush(env: Env, job: PushJob): Promise<boolean> {
  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      to: job.endpoint,
      title: job.message.title,
      body: job.message.body,
      data: { url: job.message.url },
      sound: 'default',
      // About four hours: a digest that arrives after lunch is pointless.
      ttl: 4 * 60 * 60,
    }),
  });
  if (!res.ok) throw new Error(`expo push ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const { data } = (await res.json()) as { data?: { status: string; message?: string; details?: { error?: string } } };
  if (data?.status === 'ok') return true;
  if (data?.details?.error === 'DeviceNotRegistered') {
    await forget(env, job.endpoint);
    return false;
  }
  throw new Error(`expo push: ${data?.details?.error ?? data?.message ?? 'unknown error'}`);
}

/** Returns false when the subscription is gone (404/410) and was deleted. */
async function sendPush(env: Env, job: PushJob): Promise<boolean> {
  if (isExpoToken(job.endpoint)) return sendExpoPush(env, job);
  const payload = await buildPushPayload(
    // About four hours: a digest that arrives after lunch is pointless.
    { data: JSON.stringify(job.message), options: { ttl: 4 * 60 * 60, urgency: 'normal', topic: 'digest' } },
    { endpoint: job.endpoint, expirationTime: null, keys: { p256dh: job.p256dh, auth: job.auth } },
    { subject: env.VAPID_SUBJECT ?? 'https://www.terpseat.com', publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY },
  );
  const res = await fetch(job.endpoint, payload);
  if (res.status === 404 || res.status === 410) {
    await forget(env, job.endpoint);
    return false;
  }
  if (!res.ok) throw new Error(`push service ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return true;
}

async function alert(env: Env, text: string): Promise<void> {
  console.error(text);
  if (!env.ALERT_WEBHOOK_URL) return;
  await fetch(env.ALERT_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // `content` for Discord, `text` for Slack.
    body: JSON.stringify({ content: text, text }),
  }).catch((e) => console.error('alert webhook failed', e));
}

function lookahead(env: Env): number {
  const n = Number(env.LOOKAHEAD_DAYS ?? 7);
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), 14) : 7;
}

export default {
  async scheduled(event: ScheduledController, env: Env): Promise<void> {
    const now = new Date(event.scheduledTime);
    // All current schools share a timezone; revisit when adding a school elsewhere.
    const hour = localHour(now, umdAdapter.timezone);
    if (event.cron === BUSY_CRON) {
      if (hour < BUSY_HOURS.from || hour > BUSY_HOURS.to) return;
      // A miss just leaves the last reading, which the app hides once it's 30 minutes old.
      await refreshLiveBusy(env).catch((e) => console.error('busy live failed', e));
      return;
    }
    if (hour === 5 && now.getUTCDay() === 0) {
      await refreshBusyAverages(env).catch((e) =>
        alert(env, `⚠️ TerpsEat busy averages failed: ${e instanceof Error ? e.message : String(e)}`),
      );
    }
    if (hour === 5) await enqueue(env.SCRAPE_QUEUE, buildJobs(now, lookahead(env)));
    else if (hour === 10) await enqueue(env.SCRAPE_QUEUE, buildJobs(now, 0));
    // Today's menu is already in the DB from yesterday's lookahead scrape.
    if (DIGEST_HOURS.includes(hour)) {
      await runDigest(env, localDate(now, umdAdapter.timezone), hour).catch((e) =>
        alert(env, `⚠️ TerpsEat digest ${hour}:00 failed: ${e instanceof Error ? e.message : String(e)}`),
      );
    }
  },

  async queue(batch: MessageBatch<ScrapeJob | PushJob>, env: Env): Promise<void> {
    if (batch.queue === PUSH_QUEUE_NAME) return handlePush(batch as MessageBatch<PushJob>, env);
    for (const msg of (batch as MessageBatch<ScrapeJob>).messages) {
      const job = msg.body;
      const adapter = adapterFor(job.school);
      if (!adapter) {
        msg.ack();
        continue;
      }
      const hall = adapter.halls.find((h) => h.sourceId === job.hallSourceId)?.shortName ?? job.hallSourceId;
      try {
        const result = await scrapeHallDay(adapter, job.hallSourceId, job.date);
        const rows = await pushToSupabase(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, adapter.schoolSlug, result);
        console.log(`${job.school}/${hall} ${job.date}: ${rows} rows`);
        if (rows === 0 && job.isToday) await alert(env, `⚠️ TerpsEat: ${hall} has 0 items for today (${job.date})`);
        msg.ack();
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`${job.school}/${hall} ${job.date} failed (attempt ${msg.attempts}): ${message}`);
        if (msg.attempts >= 3) {
          await alert(env, `⚠️ TerpsEat scrape failed 3x: ${hall} ${job.date}: ${message}`);
          msg.ack();
        } else {
          msg.retry({ delaySeconds: 60 });
        }
      }
    }
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/health') return new Response('ok');
    if (url.pathname === '/apple/revoke' && request.method === 'POST') return handleAppleRevoke(request, env);

    if (url.pathname === '/run' && request.method === 'POST') {
      const auth = request.headers.get('Authorization') ?? '';
      if (!env.CRON_SECRET || auth !== `Bearer ${env.CRON_SECRET}`) {
        return new Response('unauthorized', { status: 401 });
      }
      if (url.searchParams.get('job') === 'scrape') {
        const days = Math.min(Math.max(Number(url.searchParams.get('days') ?? 0) || 0, 0), 14);
        const jobs = buildJobs(new Date(), days);
        await enqueue(env.SCRAPE_QUEUE, jobs);
        return Response.json({ enqueued: jobs.length });
      }
      if (url.searchParams.get('job') === 'digest') {
        // Always one user, so a test can't send everyone's digest early.
        const user = url.searchParams.get('user') ?? '';
        if (!/^[0-9a-f-]{36}$/i.test(user)) return new Response('user=<uuid> required', { status: 400 });
        if (url.searchParams.get('force') === '1') {
          await supabase(env, `profiles?user_id=eq.${user}`, { method: 'PATCH', body: { last_digest_on: null } });
        }
        const prof = await supabase(env, `profiles?user_id=eq.${user}&select=notify_hour`, { method: 'GET' });
        const [p] = (await prof.json()) as { notify_hour: number }[];
        if (!p) return new Response('unknown user', { status: 404 });
        const sent = await runDigest(env, localDate(new Date(), umdAdapter.timezone), p.notify_hour, user);
        return Response.json({ enqueued: sent });
      }
      if (url.searchParams.get('job') === 'busy') return Response.json({ halls: await refreshLiveBusy(env) });
      if (url.searchParams.get('job') === 'busy-averages') return Response.json({ rows: await refreshBusyAverages(env) });
      return new Response('unknown job', { status: 400 });
    }
    return new Response('not found', { status: 404 });
  },
} satisfies ExportedHandler<Env, ScrapeJob | PushJob>;

async function handlePush(batch: MessageBatch<PushJob>, env: Env): Promise<void> {
  for (const msg of batch.messages) {
    const host = isExpoToken(msg.body.endpoint) ? 'expo' : new URL(msg.body.endpoint).host;
    try {
      const alive = await sendPush(env, msg.body);
      console.log(`push ${host}: ${alive ? 'sent' : 'gone, deleted'}`);
      msg.ack();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`push ${host} failed (attempt ${msg.attempts}): ${message}`);
      if (msg.attempts >= 3) msg.ack();
      else msg.retry({ delaySeconds: 120 });
    }
  }
}
