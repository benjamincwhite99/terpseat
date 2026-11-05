/** Calendar date (YYYY-MM-DD) for `now` in the given IANA timezone. */
export function localDate(now: Date, timeZone: string): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Hour of day (0-23) for `now` in the given IANA timezone. */
export function localHour(now: Date, timeZone: string): number {
  const h = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(now);
  return Number(h);
}

/** Add whole days to an ISO calendar date. */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Inclusive list of ISO dates from `start` to `end`. */
export function dateRange(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Which meal to show by default, from the Eastern-time clock. */
export function defaultMeal(meals: string[], now = new Date()): string | undefined {
  const hour = localHour(now, 'America/New_York');
  const prefer = hour < 10 ? ['breakfast', 'brunch'] : hour < 15 ? ['lunch', 'brunch'] : ['dinner'];
  return prefer.find((m) => meals.includes(m)) ?? meals.at(-1);
}

/** "Thursday, Nov 5" for an ISO calendar date. */
export function prettyDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
