/**
 * Apply data/umd-dishes.json: group featured menu items into dishes.
 *   npm run dishes -- --dry-run    # validate names, print the plan
 *   npm run dishes                 # apply
 * Likes on a dish an item leaves are carried to its new dish (see migration).
 */
import { existsSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { foodKey } from '@terpseat/shared';

if (existsSync('.env')) process.loadEnvFile('.env');
const { values } = parseArgs({
  options: {
    'dry-run': { type: 'boolean', default: false },
    school: { type: 'string', default: 'umd' },
    file: { type: 'string', default: 'data/umd-dishes.json' },
  },
});

const url = process.env.SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env');
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

const raw = JSON.parse(readFileSync(values.file!, 'utf8')) as Record<string, unknown>;
let groups = Object.entries(raw)
  .filter(([k, v]) => !k.startsWith('_') && Array.isArray(v))
  .map(([name, members]) => ({ name, keys: (members as string[]).map(foodKey) }));

// PostgREST caps responses at 1000 rows, so page through every food.
type Food = { key: string; name: string; featured: boolean };
const foods = new Map<string, Food>();
for (let offset = 0; ; offset += 1000) {
  const res = await fetch(
    `${url}/rest/v1/foods?select=key,name,featured,schools!inner(slug)&schools.slug=eq.${values.school}&order=key&offset=${offset}&limit=1000`,
    { headers },
  );
  if (!res.ok) throw new Error(`foods fetch failed: ${res.status} ${await res.text()}`);
  const page = (await res.json()) as Food[];
  for (const f of page) foods.set(f.key, f);
  if (page.length < 1000) break;
}

let problems = 0;
for (const g of groups) {
  for (const k of g.keys) {
    const f = foods.get(k);
    if (!f) {
      console.log(`⚠️  "${g.name}": no menu item matches key "${k}"`);
      problems++;
    } else if (!f.featured) {
      console.log(`↷  "${g.name}": skipping "${f.name}" — not starred in Curate`);
    }
  }
}
// The admin's stars are the source of truth: only group items that are featured.
for (const g of groups) g.keys = g.keys.filter((k) => foods.get(k)?.featured);
const emptied = groups.filter((g) => g.keys.length === 0).map((g) => g.name);
if (emptied.length) console.log(`↷  no starred items, skipping dishes: ${emptied.join(', ')}`);
groups.splice(0, groups.length, ...groups.filter((g) => g.keys.length > 0));
const grouped = groups.reduce((n, g) => n + g.keys.length, 0);
const featured = [...foods.values()].filter((f) => f.featured).length;
console.log(`\n${groups.length} groups covering ${grouped} items; ${featured} items currently featured.`);
if (problems) {
  console.log(`${problems} unmatched name(s) — fix the file first.`);
  process.exit(1);
}
if (values['dry-run']) process.exit(0);

const apply = await fetch(`${url}/rest/v1/rpc/apply_dish_groups`, {
  method: 'POST',
  headers,
  body: JSON.stringify({ p_school: values.school, p_groups: groups }),
});
if (!apply.ok) throw new Error(`apply_dish_groups failed: ${apply.status} ${await apply.text()}`);
console.log(`Assigned ${await apply.json()} menu items to dishes.`);

const dishes = await fetch(
  `${url}/rest/v1/dishes?select=name,foods(count),schools!inner(slug)&schools.slug=eq.${values.school}&order=name&limit=1000`,
  { headers },
);
const rows = (await dishes.json()) as { name: string; foods: { count: number }[] }[];
console.log(`Now ${rows.length} dishes: ${rows.map((d) => `${d.name}(${d.foods[0]?.count ?? 0})`).join(', ')}`);
