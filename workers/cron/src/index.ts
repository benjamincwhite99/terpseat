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
 *
 * Manual: POST /run?job=scrape&days=0   Authorization: Bearer <CRON_SECRET>
 */
import {
  addDays,
  localDate,
  localHour,
  pushToSupabase,
  scrapeHallDay,
  umdAdapter,
  type MenuSourceAdapter,
} from '@terpseat/shared';

export interface ScrapeJob {
  school: string;
  hallSourceId: string;
  date: string;
  /** True when `date` is today in the school's timezone; empty results alert. */
  isToday: boolean;
}

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  CRON_SECRET: string;
  /** Optional Discord/Slack-compatible webhook for scraper failures. */
  ALERT_WEBHOOK_URL?: string;
  LOOKAHEAD_DAYS?: string;
  SCRAPE_QUEUE: Queue<ScrapeJob>;
}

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

async function enqueue(env: Env, jobs: ScrapeJob[]): Promise<void> {
  // sendBatch accepts up to 100 messages per call.
  for (let i = 0; i < jobs.length; i += 100) {
    await env.SCRAPE_QUEUE.sendBatch(jobs.slice(i, i + 100).map((body) => ({ body })));
  }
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
    if (hour === 5) await enqueue(env, buildJobs(now, lookahead(env)));
    else if (hour === 10) await enqueue(env, buildJobs(now, 0));
  },

  async queue(batch: MessageBatch<ScrapeJob>, env: Env): Promise<void> {
    for (const msg of batch.messages) {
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

    if (url.pathname === '/run' && request.method === 'POST') {
      const auth = request.headers.get('Authorization') ?? '';
      if (!env.CRON_SECRET || auth !== `Bearer ${env.CRON_SECRET}`) {
        return new Response('unauthorized', { status: 401 });
      }
      if (url.searchParams.get('job') === 'scrape') {
        const days = Math.min(Math.max(Number(url.searchParams.get('days') ?? 0) || 0, 0), 14);
        const jobs = buildJobs(new Date(), days);
        await enqueue(env, jobs);
        return Response.json({ enqueued: jobs.length });
      }
      return new Response('unknown job', { status: 400 });
    }
    return new Response('not found', { status: 404 });
  },
} satisfies ExportedHandler<Env, ScrapeJob>;
