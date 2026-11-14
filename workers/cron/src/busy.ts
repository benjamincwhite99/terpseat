/**
 * Dining hall busyness from the official UMD app's public pages (see packages/shared/src/busy.ts).
 *   live      every 10 minutes while halls are open: one page fetch, upsert hall_busyness
 *   averages  weekly (and on demand): 21 hall/weekday pages, upsert hall_busy_averages
 * UMD gets one request per 10 minutes no matter how many people use TerpsEat.
 */
import {
  UMD_BUSY_BASE,
  UMD_BUSY_HALLS,
  WEEKDAYS,
  averagesUrl,
  parseAverages,
  parseAveragesForm,
  parseLiveBusy,
} from '@terpseat/shared';

export interface BusyEnv {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
}

const HEADERS = { 'User-Agent': 'TerpsEat/1.0 (+https://www.terpseat.com)', Accept: 'text/html' };

async function page(url: string): Promise<string> {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  return res.text();
}

async function rest(env: BusyEnv, path: string, init: { method: string; body?: unknown; prefer?: string }) {
  const res = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${path}`, {
    method: init.method,
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      ...(init.prefer ? { Prefer: init.prefer } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!res.ok) throw new Error(`${init.method} ${path} failed (${res.status}): ${await res.text()}`);
  return res;
}

/** halls.source_id → halls.id for UMD's halls. */
async function hallIds(env: BusyEnv): Promise<Map<string, string>> {
  const ids = UMD_BUSY_HALLS.map((h) => h.sourceId).join(',');
  const res = await rest(env, `halls?select=id,source_id&source_id=in.(${ids})`, { method: 'GET' });
  const rows = (await res.json()) as { id: string; source_id: string }[];
  return new Map(rows.map((r) => [r.source_id, r.id]));
}

/** Returns how many halls were updated; 0 means UMD's page had nothing we could read. */
export async function refreshLiveBusy(env: BusyEnv): Promise<number> {
  const live = parseLiveBusy(await page(`${UMD_BUSY_BASE}/dining/index`));
  if (live.length === 0) return 0;
  const ids = await hallIds(env);
  const now = new Date().toISOString();
  const rows = live
    .filter((l) => ids.has(l.sourceId))
    .map((l) => ({ hall_id: ids.get(l.sourceId), level: l.level, label: l.label, window_label: l.window, observed_at: now }));
  await rest(env, 'hall_busyness?on_conflict=hall_id', {
    method: 'POST',
    body: rows,
    prefer: 'resolution=merge-duplicates,return=minimal',
  });
  return rows.length;
}

/** Re-reads every hall/weekday average. Returns the number of hourly rows written. */
export async function refreshBusyAverages(env: BusyEnv): Promise<number> {
  const form = parseAveragesForm(await page(`${UMD_BUSY_BASE}/dining_averages/index`));
  if (!form) throw new Error('averages form tokens not found');
  const ids = await hallIds(env);
  const now = new Date().toISOString();
  const rows: { hall_id: string; dow: number; hour: number; pct: number; updated_at: string }[] = [];
  for (const hall of UMD_BUSY_HALLS) {
    const hallId = ids.get(hall.sourceId);
    if (!hallId) continue;
    for (const [dow, weekday] of WEEKDAYS.entries()) {
      const hours = parseAverages(await page(averagesUrl(form, hall.averagesId, weekday)), hall.liveName, weekday);
      if (!hours) throw new Error(`no averages for ${hall.liveName} on ${weekday}`);
      for (const [hour, pct] of hours) rows.push({ hall_id: hallId, dow, hour, pct, updated_at: now });
    }
  }
  await rest(env, 'hall_busy_averages?on_conflict=hall_id,dow,hour', {
    method: 'POST',
    body: rows,
    prefer: 'resolution=merge-duplicates,return=minimal',
  });
  return rows.length;
}
