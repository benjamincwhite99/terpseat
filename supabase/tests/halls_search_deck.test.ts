/**
 * Hidden halls, search favorites, the full swipe deck and the digest's likes,
 * against every migration in PGlite (same stubs as push_digest.test.ts).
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

const ALICE = '00000000-0000-0000-0000-00000000000a';
const BOB = '00000000-0000-0000-0000-00000000000b';

let db: PGlite;
let theY: string;
let south: string;
let kimchi: string;
let chickenDish: string;

async function as(user: string | null, sql: string, params: unknown[] = []) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? '']);
  return db.query<Record<string, any>>(sql, params);
}

/** Run as the `authenticated` role so RLS applies (PGlite is a superuser otherwise). */
async function asClient(user: string, sql: string, params: unknown[] = []) {
  await db.exec(`set role authenticated`);
  try {
    return await as(user, sql, params);
  } finally {
    await db.exec(`reset role`);
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
  }
  await db.exec(`
    grant usage on schema auth to authenticated;
    grant all on all tables in schema public to authenticated;
    insert into auth.users (id) values ('${ALICE}'), ('${BOB}');
    insert into foods (school_id, key, name, category_auto)
      select id, k, n, 'entree' from schools,
        (values ('orange chicken', 'Orange Chicken'), ('spicy orange chicken', 'Spicy Orange Chicken'),
                ('kimchi fried rice', 'Kimchi Fried Rice'), ('pad thai', 'Pad Thai')) v(k, n);
    insert into dishes (school_id, name) select school_id, 'Orange Chicken' from foods where key = 'orange chicken';
    insert into dishes (school_id, name) select school_id, 'Pad Thai' from foods where key = 'pad thai';
    update foods f set dish_id = d.id from dishes d where f.name like '%' || d.name;
  `);
  theY = (await as(null, `select id from halls where short_name = 'the Y'`)).rows[0]!.id;
  south = (await as(null, `select id from halls where short_name = 'South Campus'`)).rows[0]!.id;
  kimchi = (await as(null, `select id from foods where key = 'kimchi fried rice'`)).rows[0]!.id;
  chickenDish = (await as(null, `select id from dishes where name = 'Orange Chicken'`)).rows[0]!.id;
  await db.exec(`
    insert into menu_items (food_id, hall_id, date, meal)
      select f.id, '${theY}', current_date, 'lunch' from foods f where f.key in ('orange chicken', 'kimchi fried rice');
    insert into menu_items (food_id, hall_id, date, meal)
      select f.id, '${south}', current_date, 'dinner' from foods f where f.key in ('spicy orange chicken', 'pad thai');
  `);
});

describe('search_foods', () => {
  it('returns a curated dish once and other items on their own', async () => {
    const r = await as(ALICE, `select dish_id, food_id, name from search_foods('umd', 'chick') order by name`);
    expect(r.rows).toEqual([{ dish_id: chickenDish, food_id: null, name: 'Orange Chicken' }]);
    const k = await as(ALICE, `select dish_id, food_id, name, liked from search_foods('umd', 'KIMCHI')`);
    expect(k.rows).toEqual([{ dish_id: null, food_id: kimchi, name: 'Kimchi Fried Rice', liked: false }]);
  });

  it('needs two characters and treats % literally', async () => {
    expect((await as(ALICE, `select * from search_foods('umd', 'k')`)).rows).toHaveLength(0);
    expect((await as(ALICE, `select * from search_foods('umd', '%%')`)).rows).toHaveLength(0);
  });

  it('is not callable signed out', async () => {
    await db.exec(`set role anon`);
    try {
      await expect(as(null, `select * from search_foods('umd', 'chicken')`)).rejects.toThrow(/permission/);
    } finally {
      await db.exec(`reset role`);
    }
  });
});

describe('food_favorites', () => {
  it('lets users manage only their own', async () => {
    await asClient(ALICE, `insert into food_favorites (user_id, food_id) values ($1, $2)`, [ALICE, kimchi]);
    await expect(
      asClient(ALICE, `insert into food_favorites (user_id, food_id) values ($1, $2)`, [BOB, kimchi]),
    ).rejects.toThrow(/row-level security/);
    expect((await asClient(BOB, `select * from food_favorites`)).rows).toHaveLength(0);
    const k = await as(ALICE, `select liked from search_foods('umd', 'kimchi')`);
    expect(k.rows[0]!.liked).toBe(true);
  });
});

describe('swipe_deck', () => {
  it('lists every dish with the caller’s swipe', async () => {
    await as(null, `insert into dish_swipes (user_id, dish_id, liked) values ($1, $2, true)`, [ALICE, chickenDish]);
    const r = await as(ALICE, `select name, my_liked, likes from swipe_deck('umd') order by name`);
    expect(r.rows).toEqual([
      { name: 'Orange Chicken', my_liked: true, likes: 1 },
      { name: 'Pad Thai', my_liked: null, likes: 0 },
    ]);
  });
});

describe('digest_jobs', () => {
  const run = async () => {
    await as(null, `update profiles set last_digest_on = null, notify_hour = 8`);
    await as(null, `delete from push_subscriptions`);
    await as(ALICE, `select save_push_subscription('https://push/alice', 'p', 'a')`);
    // Only signature dishes reach the digest (20261112000000_signature_dishes.sql).
    await as(null, `update dish_swipes set signature = true where liked`);
    await as(null, `update food_favorites set signature = true`);
    const r = await as(null, `select dishes from digest_jobs(current_date, 8)`);
    return r.rows[0]?.dishes as { name: string; likes: number; where: { hall: string; meals: string[] }[] }[] | undefined;
  };

  it('includes signature search favorites and signature dishes', async () => {
    const dishes = await run();
    expect(dishes).toEqual([
      { name: 'Kimchi Fried Rice', likes: 1, where: [{ hall: 'the Y', meals: ['lunch'] }] },
      {
        name: 'Orange Chicken',
        likes: 1,
        where: [
          { hall: 'South Campus', meals: ['dinner'] },
          { hall: 'the Y', meals: ['lunch'] },
        ],
      },
    ]);
  });

  it('skips hidden halls', async () => {
    await as(null, `update profiles set hidden_halls = array[$1::uuid] where user_id = $2`, [south, ALICE]);
    const dishes = await run();
    expect(dishes?.find((d) => d.name === 'Orange Chicken')?.where).toEqual([{ hall: 'the Y', meals: ['lunch'] }]);
  });

  it('lets users hide halls from the client', async () => {
    const r = await asClient(ALICE, `update profiles set hidden_halls = '{}' where user_id = $1 returning hidden_halls`, [ALICE]);
    expect(r.rows[0]!.hidden_halls).toEqual([]);
  });
});
