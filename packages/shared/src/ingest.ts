import { categorize } from './classify';
import { displayName, foodKey } from './normalize';
import type { IngestItem, MenuSourceAdapter, ScrapedItem } from './types';

export const USER_AGENT = 'TerpsEatBot/0.1 (+https://terpseat.com; student-run menu aggregator)';

export function toIngestItems(items: ScrapedItem[]): IngestItem[] {
  const out: IngestItem[] = [];
  for (const it of items) {
    const key = foodKey(it.name);
    if (!key) continue;
    out.push({
      key,
      name: displayName(it.name),
      rec_num: it.recNum,
      meal: it.meal,
      station: it.station,
      category: categorize(it.name, it.station),
      allergens: it.allergens,
      diet_tags: it.dietTags,
    });
  }
  return out;
}

export interface ScrapeResult {
  hallSourceId: string;
  date: string;
  items: IngestItem[];
}

/** Fetch and parse one hall/date. Throws on HTTP errors. */
export async function scrapeHallDay(
  adapter: MenuSourceAdapter,
  hallSourceId: string,
  date: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ScrapeResult> {
  const res = await fetchImpl(adapter.buildUrl(hallSourceId, date), {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for hall ${hallSourceId} on ${date}`);
  const html = await res.text();
  return { hallSourceId, date, items: toIngestItems(adapter.parse(html)) };
}

/** Call the `ingest_menu` RPC with the service-role key. Returns rows written. */
export async function pushToSupabase(
  supabaseUrl: string,
  serviceRoleKey: string,
  schoolSlug: string,
  result: ScrapeResult,
  fetchImpl: typeof fetch = fetch,
): Promise<number> {
  const res = await fetchImpl(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/ingest_menu`, {
    method: 'POST',
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      p_school: schoolSlug,
      p_hall_source_id: result.hallSourceId,
      p_date: result.date,
      p_items: result.items,
    }),
  });
  if (!res.ok) throw new Error(`ingest_menu failed (${res.status}): ${await res.text()}`);
  return Number(await res.json());
}
