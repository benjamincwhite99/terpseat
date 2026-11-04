/**
 * One-off history backfill so the onboarding deck can rank dishes by how
 * often they're served. Reads SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY from .env.
 *
 *   npm run backfill                                  # last 60 days → next 7
 *   npm run backfill -- --from 2026-09-01 --to 2026-11-30
 *   npm run backfill -- --dry-run --from 2026-11-20 --to 2026-11-20
 */
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { addDays, dateRange, localDate, pushToSupabase, scrapeHallDay, umdAdapter } from '@terpseat/shared';

if (existsSync('.env')) process.loadEnvFile('.env');

const { values } = parseArgs({
  options: {
    from: { type: 'string' },
    to: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
    delay: { type: 'string', default: '500' },
  },
});

const adapter = umdAdapter;
const today = localDate(new Date(), adapter.timezone);
const from = values.from ?? addDays(today, -60);
const to = values.to ?? addDays(today, 7);
const dryRun = values['dry-run'];
const delayMs = Number(values.delay);

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!dryRun && (!url || !key)) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env (or pass --dry-run).');
  process.exit(1);
}

const dates = dateRange(from, to);
console.log(`Backfilling ${dates.length} days × ${adapter.halls.length} halls (${from} → ${to})${dryRun ? ' [dry run]' : ''}`);

let failures = 0;
for (const date of dates) {
  const parts: string[] = [];
  for (const hall of adapter.halls) {
    try {
      const result = await scrapeHallDay(adapter, hall.sourceId, date);
      const rows = dryRun ? result.items.length : await pushToSupabase(url!, key!, adapter.schoolSlug, result);
      parts.push(`${hall.shortName}: ${rows}`);
    } catch (err) {
      failures++;
      parts.push(`${hall.shortName}: ERROR ${(err as Error).message}`);
    }
    await new Promise((r) => setTimeout(r, delayMs));
  }
  console.log(`${date}  ${parts.join('  |  ')}`);
}

console.log(failures ? `Done with ${failures} failure(s).` : 'Done.');
process.exit(failures ? 1 : 0);
