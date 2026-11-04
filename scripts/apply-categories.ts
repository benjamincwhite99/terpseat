/**
 * Recompute category_auto for every food from its real menu appearances
 * (majority vote across stations), then apply the human-reviewed categories
 * from data/umd-category-overrides.json as category_override.
 *
 *   npm run categories -- --dry-run     # print distribution + onboarding preview, write nothing
 *   npm run categories                  # apply
 *
 * --reviewed-snapshot marks EVERY current food as reviewed (sets an override
 * for all), demoting rule-"side" foods not listed in the file to plain_side.
 * Use it only right after a full manual review; otherwise only listed foods
 * get overrides and the rest stay in the admin review queue.
 */
import { existsSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { categorize, foodKey, isSwipeable, type FoodCategory } from '@terpseat/shared';

if (existsSync('.env')) process.loadEnvFile('.env');
const { values } = parseArgs({
  options: {
    'dry-run': { type: 'boolean', default: false },
    'reviewed-snapshot': { type: 'boolean', default: false },
    school: { type: 'string', default: 'umd' },
    file: { type: 'string', default: 'data/umd-category-overrides.json' },
  },
});

const url = process.env.SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env');
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

// ── Load reviewed overrides ──────────────────────────────────────────────────
const raw = JSON.parse(readFileSync(values.file!, 'utf8')) as Record<string, unknown>;
const overrides = new Map<string, FoodCategory>();
for (const [cat, names] of Object.entries(raw)) {
  if (cat.startsWith('_') || !Array.isArray(names)) continue;
  for (const n of names as string[]) overrides.set(foodKey(n), cat as FoodCategory);
}

// ── Pull every appearance (paginated) ────────────────────────────────────────
type Row = { station: string; foods: { key: string; name: string } };
const votes = new Map<string, { name: string; total: number; byCat: Map<FoodCategory, number> }>();
for (let offset = 0; ; offset += 1000) {
  const res = await fetch(
    `${url}/rest/v1/menu_items?select=station,foods!inner(key,name,schools!inner(slug))&foods.schools.slug=eq.${values.school}&order=id&offset=${offset}&limit=1000`,
    { headers },
  );
  if (!res.ok) throw new Error(`menu_items fetch failed: ${res.status} ${await res.text()}`);
  const rows = (await res.json()) as Row[];
  for (const r of rows) {
    const v = votes.get(r.foods.key) ?? { name: r.foods.name, total: 0, byCat: new Map() };
    const c = categorize(r.foods.name, r.station);
    v.total++;
    v.byCat.set(c, (v.byCat.get(c) ?? 0) + 1);
    votes.set(r.foods.key, v);
  }
  if (rows.length < 1000) break;
}

// ── Decide ───────────────────────────────────────────────────────────────────
const unmatched = [...overrides.keys()].filter((k) => !votes.has(k));
const decided = [...votes].map(([k, v]) => {
  const auto = [...v.byCat].sort((a, b) => b[1] - a[1])[0]![0];
  let override: FoodCategory | null = overrides.get(k) ?? null;
  if (!override && values['reviewed-snapshot']) override = auto === 'side' ? 'plain_side' : auto;
  return { key: k, name: v.name, total: v.total, category_auto: auto, category_override: override, final: override ?? auto };
});

const dist = new Map<string, number>();
for (const d of decided) dist.set(d.final, (dist.get(d.final) ?? 0) + 1);
console.log(`foods: ${decided.length}  →  ${[...dist].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} ${n}`).join(' | ')}`);
console.log(`swipeable: ${decided.filter((d) => isSwipeable(d.final)).length}`);
if (unmatched.length) console.log(`⚠️  ${unmatched.length} override names matched no food: ${unmatched.slice(0, 20).join(', ')}`);

const top = decided.filter((d) => isSwipeable(d.final)).sort((a, b) => b.total - a.total).slice(0, 40);
console.log('\nonboarding preview (top 40 swipeable by times served):');
console.log(top.map((d) => `${d.name} [${d.final}]`).join(' · '));

if (values['dry-run']) process.exit(0);

// ── Apply in batches ─────────────────────────────────────────────────────────
let updated = 0;
for (let i = 0; i < decided.length; i += 500) {
  const batch = decided.slice(i, i + 500).map(({ key, category_auto, category_override }) => ({ key, category_auto, category_override }));
  const res = await fetch(`${url}/rest/v1/rpc/bulk_set_categories`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ p_school: values.school, p_rows: batch }),
  });
  if (!res.ok) throw new Error(`bulk_set_categories failed: ${res.status} ${await res.text()}`);
  updated += Number(await res.json());
}
console.log(`\nupdated ${updated} foods.`);
