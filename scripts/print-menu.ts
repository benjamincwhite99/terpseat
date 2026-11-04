/**
 * Print what the scraper sees for one hall/day, for eyeballing the classifier.
 *   npm run scrape:print -- 19 2026-11-20          (live fetch)
 *   npm run scrape:print -- ./path/to/page.html    (local file)
 */
import { readFileSync } from 'node:fs';
import { isSwipeable, scrapeHallDay, toIngestItems, umdAdapter } from '@terpseat/shared';

const [arg1, arg2] = process.argv.slice(2);
if (!arg1) {
  console.error('usage: print-menu <hallSourceId> <YYYY-MM-DD> | <file.html>');
  process.exit(1);
}

const t0 = performance.now();
const items = arg1.endsWith('.html')
  ? toIngestItems(umdAdapter.parse(readFileSync(arg1, 'utf8')))
  : (await scrapeHallDay(umdAdapter, arg1, arg2 ?? new Date().toISOString().slice(0, 10))).items;
const ms = performance.now() - t0;

const byMeal = new Map<string, Map<string, string[]>>();
for (const it of items.filter((i) => isSwipeable(i.category))) {
  const stations = byMeal.get(it.meal) ?? new Map<string, string[]>();
  const names = stations.get(it.station) ?? [];
  if (!names.includes(it.name)) names.push(it.name);
  stations.set(it.station, names);
  byMeal.set(it.meal, stations);
}
for (const [meal, stations] of byMeal) {
  console.log(`\n=== ${meal.toUpperCase()} ===`);
  for (const [station, names] of stations) console.log(`  ${station}: ${names.join(' · ')}`);
}
const mains = new Set(items.filter((i) => isSwipeable(i.category)).map((i) => i.key)).size;
const all = new Set(items.map((i) => i.key)).size;
console.log(`\n${items.length} lines, ${all} unique foods, ${mains} mains. Took ${ms.toFixed(1)}ms.`);
