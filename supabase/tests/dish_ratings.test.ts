/**
 * Post-meal dish ratings, against every migration in PGlite (same stubs as
 * push_digest.test.ts).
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
let chicken: string;
let padThai: string;

async function as(user: string | null, sql: string, params: unknown[] = []) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? '']);
  return db.query<Record<string, any>>(sql, params);
}

const rate = (user: string, dish: string, liked: boolean | null) =>
  as(user, `select rate_dish('lunch', $1, $2)`, [dish, liked]);
/** The user's own ratings, read as a client would (RLS applies). */
async function mine(user: string) {
  await db.exec(`set role authenticated`);
  try {
    return (await as(user, `select dish_id from dish_ratings order by dish_id`)).rows;
  } finally {
    await db.exec(`reset role`);
  }
}
const totals = async () =>
  (await as(null, `select dish_id, ups, downs from dish_ratings_for_day(campus_today()) order by ups`)).rows;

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
        (values ('orange chicken', 'Orange Chicken'), ('pad thai', 'Pad Thai')) v(k, n);
    insert into dishes (school_id, name) select school_id, name from foods;
    update foods f set dish_id = d.id from dishes d where d.name = f.name;
    -- The Y and South Campus both serve both dishes at lunch.
    insert into menu_items (food_id, hall_id, date, meal)
      select f.id, h.id, campus_today(), 'lunch' from foods f, halls h where h.source_id in ('19', '16');
  `);
  const ids = await as(null, `
    select (select id from halls where source_id = '19') as y,
           (select id from halls where source_id = '16') as south,
           (select id from dishes where name = 'Orange Chicken') as chicken,
           (select id from dishes where name = 'Pad Thai') as pad_thai`);
  ({ y: theY, south, chicken, pad_thai: padThai } = ids.rows[0]!);
});

describe('rate_dish', () => {
  it('needs a check-in that includes the dish', async () => {
    await expect(as(null, `select rate_dish('lunch', $1, true)`, [chicken])).rejects.toThrow(/signed in/);
    await expect(rate(ALICE, chicken, true)).rejects.toThrow(/check in/);
    await as(ALICE, `select check_in($1, 'lunch', $2)`, [theY, [chicken]]);
    await expect(rate(ALICE, padThai, true)).rejects.toThrow(/check in/);
  });

  it('records, changes and clears a rating', async () => {
    await rate(ALICE, chicken, true);
    expect(await totals()).toEqual([{ dish_id: chicken, ups: 1, downs: 0 }]);
    await rate(ALICE, chicken, false);
    expect(await totals()).toEqual([{ dish_id: chicken, ups: 0, downs: 1 }]);
    await rate(ALICE, chicken, null);
    expect(await totals()).toEqual([]);
  });

  it('shows users only their own ratings', async () => {
    await rate(ALICE, chicken, true);
    await as(BOB, `select check_in($1, 'lunch', $2)`, [theY, [chicken]]);
    await rate(BOB, chicken, true);
    expect(await mine(ALICE)).toHaveLength(1);
    expect(await mine(BOB)).toHaveLength(1);
    expect(await totals()).toEqual([{ dish_id: chicken, ups: 2, downs: 0 }]);
  });
});

describe('editing or undoing a check-in', () => {
  it('drops ratings for dishes removed from the check-in', async () => {
    await as(ALICE, `select check_in($1, 'lunch', $2)`, [theY, [chicken, padThai]]);
    await rate(ALICE, padThai, false);
    expect(await mine(ALICE)).toHaveLength(2);
    await as(ALICE, `select check_in($1, 'lunch', $2)`, [theY, [chicken]]);
    expect(await mine(ALICE)).toEqual([{ dish_id: chicken }]);
  });

  it('drops all ratings when the check-in moves to another hall', async () => {
    await as(ALICE, `select check_in($1, 'lunch', $2)`, [south, [chicken]]);
    expect(await mine(ALICE)).toEqual([]);
  });

  it('drops ratings when the check-in is undone', async () => {
    await as(BOB, `delete from checkins where user_id = $1`, [BOB]);
    expect(await totals()).toEqual([]);
  });
});
