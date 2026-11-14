/**
 * Dining hall busyness from the official UMD app's public web pages (app.umd.edu, run by Modo Labs):
 *   /visitor/dining/index           live level per hall ("Activity from 6:05 PM to 6:30 PM … Moderately Busy")
 *   /visitor/dining_averages/index  average % capacity per hall, weekday and hour (typical semester usage)
 * UMD publishes no live percentage, so the app shows the typical % for this time of day next to the live level.
 */

export const UMD_BUSY_BASE = 'https://app.umd.edu/visitor';

/** 1 = less busy, 2 = moderately busy, 3 = extremely busy (UMD's three levels). */
export type BusyLevel = 1 | 2 | 3;

export interface UmdBusyHall {
  /** Name on the live page. */
  liveName: string;
  /** `diningHallId` on the averages form. */
  averagesId: number;
  /** `halls.source_id` (the nutrition.umd.edu location number). */
  sourceId: string;
}

export const UMD_BUSY_HALLS: UmdBusyHall[] = [
  { liveName: '251 North', averagesId: 1, sourceId: '51' },
  { liveName: 'South Campus', averagesId: 2, sourceId: '16' },
  { liveName: 'Yahentamitsi', averagesId: 3, sourceId: '19' },
];

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

/** Tags out, entities decoded, whitespace collapsed. Cheap enough for the Workers CPU budget. */
const pageText = (html: string) =>
  decode(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '));

export function busyLevel(label: string): BusyLevel | null {
  if (/extreme|very|full|packed/i.test(label)) return 3;
  if (/moderate/i.test(label)) return 2;
  if (/less|not|light|quiet/i.test(label)) return 1;
  return null;
}

export interface LiveBusy {
  sourceId: string;
  level: BusyLevel;
  /** UMD's wording, e.g. "Moderately Busy". */
  label: string;
  /** "6:05 PM to 6:30 PM", when the page gives it. */
  window: string | null;
}

/** Live levels from /visitor/dining/index. Halls missing from the page are left out. */
export function parseLiveBusy(html: string): LiveBusy[] {
  const text = pageText(html);
  const window = /Activity from (\d{1,2}:\d{2} [AP]M) to (\d{1,2}:\d{2} [AP]M)/i.exec(text);
  const out: LiveBusy[] = [];
  for (const hall of UMD_BUSY_HALLS) {
    const name = hall.liveName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`${name} ((?:Less|Moderately|Extremely|Very|Not)[A-Za-z ]{0,12}?Busy)`, 'i').exec(text);
    const label = m?.[1];
    const level = label && busyLevel(label);
    if (label && level) {
      out.push({ sourceId: hall.sourceId, level, label, window: window ? `${window[1]} to ${window[2]}` : null });
    }
  }
  return out;
}

/** The averages form needs two hidden tokens from the page it's on. */
export function parseAveragesForm(html: string): Record<string, string> | null {
  const field = (name: string) => new RegExp(`name="${name}"\\s+value="([^"]*)"`).exec(html)?.[1];
  const remote = field('_xmodFormRemoteSource');
  const id = field('_xmodFormId');
  return remote && id ? { _xmodFormRemoteSource: remote, _xmodFormId: id } : null;
}

export function averagesUrl(form: Record<string, string>, averagesId: number, weekday: string): string {
  const q = new URLSearchParams({ diningHallId: String(averagesId), dayOfWeek: weekday, ...form });
  return `${UMD_BUSY_BASE}/dining_averages/page/form_a?${q}`;
}

/**
 * Hourly averages from one averages page: [hour 0–23, percent]. Returns null if the page isn't
 * for the hall/day asked for (UMD falls back to a default when the form tokens go stale).
 */
export function parseAverages(html: string, liveName: string, weekday: string): [number, number][] | null {
  const text = pageText(html);
  const name = liveName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const heading = new RegExp(`Average Percent Capacity of ${name}[A-Za-z ]*? on ${weekday}s? Time Percent Capacity`, 'i').exec(
    text,
  );
  if (!heading) return null;
  const rest = text.slice(heading.index + heading[0].length);
  const out: [number, number][] = [];
  for (const m of rest.matchAll(/(\d{1,2}):00 (AM|PM) (\d{1,3})%/g)) {
    const h12 = Number(m[1]) % 12;
    out.push([m[2] === 'PM' ? h12 + 12 : h12, Math.min(100, Number(m[3]))]);
  }
  return out.length ? out : null;
}

/** Typical % at a moment, interpolating between the hourly averages. Null when there's no data. */
export function typicalPercent(byHour: ReadonlyMap<number, number>, hour: number, minute: number): number | null {
  const a = byHour.get(hour);
  if (a === undefined) return null;
  const b = byHour.get(hour + 1) ?? a;
  return Math.round(a + ((b - a) * minute) / 60);
}
