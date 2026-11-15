/**
 * menu_for_day fallback picks: a hall/meal short on featured entrées gets posted entrées
 * marked featured, up to 4, one per station first, real stations before the salad bar.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

const MIGRATIONS = join(import.meta.dirname, '..', 'migrations');

const STUBS = `
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb not null default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create role anon; create role authenticated; create role service_role;
`;

let db: PGlite;

// [key, name, category, station, hall source_id, featured]
const ITEMS: [string, string, string, string, string, boolean][] = [
  // the Y: one curated side, no featured entrées
  ['naan', 'Grilled Naan', 'side', 'Terp Comfort Sides', '19', true],
  ['cheese pizza', 'Cheese Pizza', 'entree', 'Mezza', '19', false],
  ['pepperoni pizza', 'Pepperoni Pizza', 'entree', 'Mezza', '19', false],
  ['mongolian beef', 'Asian Beef Mongolian Grill', 'entree', 'Woks', '19', false],
  ['grilled cheese', 'American Grilled Cheese Sandwich', 'entree', 'Salad Bar', '19', false],
  ['waffle', 'Waffle', 'entree', 'Maryland Bakery', '19', false],
  ['soup', 'Tomato Basil Soup', 'entree', 'Salad Bar', '19', false],
  // South Campus: already 4 featured entrées, so nothing is added
  ['a', 'A', 'entree', 'One', '16', true],
  ['b', 'B', 'entree', 'One', '16', true],
  ['c', 'C', 'entree', 'Two', '16', true],
  ['d', 'D', 'entree', 'Two', '16', true],
  ['e', 'E', 'entree', 'Three', '16', false],
];

const featured = async (sourceId: string) => {
  const r = await db.query<{ name: string }>(
    `select m.name from menu_for_day('umd', current_date) m join halls h on h.id = m.hall_id
     where h.source_id = $1 and m.featured order by m.name`,
    [sourceId],
  );
  return r.rows.map((x) => x.name);
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
  }
  for (const [key, name, cat, station, src, feat] of ITEMS) {
    await db.query(
      `with s as (select id from schools where slug = 'umd'),
       d as (insert into dishes (school_id, name) select id, $2 from s where $6 returning id),
       f as (insert into foods (school_id, key, name, category_auto, dish_id)
             select s.id, $1, $2, $3, (select id from d) from s returning id)
       insert into menu_items (food_id, hall_id, date, meal, station)
       select f.id, h.id, current_date, 'brunch', $4 from f, halls h where h.source_id = $5`,
      [key, name, cat, station, src, feat],
    );
  }
});

describe('menu_for_day fallback picks', () => {
  it('tops a short hall up to 4 entrées, one per station, main stations first', async () => {
    // Mezza, Woks, then the bakery and salad bar; Pepperoni and the soup are second at their stations.
    expect(await featured('19')).toEqual([
      'American Grilled Cheese Sandwich',
      'Asian Beef Mongolian Grill',
      'Cheese Pizza',
      'Grilled Naan',
      'Waffle',
    ]);
  });

  it('leaves a well-curated hall alone', async () => {
    expect(await featured('16')).toEqual(['A', 'B', 'C', 'D']);
  });

  it('still returns every non-topping row', async () => {
    const r = await db.query<{ n: number }>(`select count(*)::int as n from menu_for_day('umd', current_date)`);
    expect(r.rows[0]!.n).toBe(ITEMS.length);
  });
});
