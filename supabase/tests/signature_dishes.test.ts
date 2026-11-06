/**
 * Signature dishes: only they reach the morning digest; a like alone doesn't.
 * Against every migration in PGlite (same stubs as push_digest.test.ts).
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

let db: PGlite;
let chicken: string;
let fries: string;
let kimchi: string;

async function as(user: string | null, sql: string, params: unknown[] = []) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? '']);
  return db.query<Record<string, any>>(sql, params);
}

async function asClient(user: string, sql: string, params: unknown[] = []) {
  await db.exec(`set role authenticated`);
  try {
    return await as(user, sql, params);
  } finally {
    await db.exec(`reset role`);
  }
}

const digest = async () => {
  await as(null, `update profiles set last_digest_on = null, notify_hour = 8`);
  const r = await as(null, `select dishes from digest_jobs(current_date, 8)`);
  return (r.rows[0]?.dishes as { name: string }[] | undefined)?.map((d) => d.name);
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
  }
  await db.exec(`
    grant usage on schema auth to authenticated;
    grant all on all tables in schema public to authenticated;
    revoke update on public.food_favorites from authenticated;
    grant update (user_id, food_id, signature) on public.food_favorites to authenticated;
    insert into auth.users (id) values ('${ALICE}');
    insert into foods (school_id, key, name, category_auto)
      select id, k, n, c from schools,
        (values ('orange chicken', 'Orange Chicken', 'entree'), ('french fries', 'Fries', 'side'),
                ('kimchi fried rice', 'Kimchi Fried Rice', 'entree')) v(k, n, c);
    insert into dishes (school_id, name) select school_id, name from foods where key <> 'kimchi fried rice';
    update foods f set dish_id = d.id from dishes d where d.name = f.name;
    insert into menu_items (food_id, hall_id, date, meal)
      select f.id, h.id, current_date, 'lunch' from foods f, halls h where h.source_id = '19';
  `);
  chicken = (await as(null, `select id from dishes where name = 'Orange Chicken'`)).rows[0]!.id;
  fries = (await as(null, `select id from dishes where name = 'Fries'`)).rows[0]!.id;
  kimchi = (await as(null, `select id from foods where key = 'kimchi fried rice'`)).rows[0]!.id;
  await as(ALICE, `select save_push_subscription('https://push/alice', 'p', 'a')`);
});

describe('signature dishes', () => {
  it('a like alone sends no digest', async () => {
    await asClient(ALICE, `insert into dish_swipes (user_id, dish_id, liked) values ($1, $2, true), ($1, $3, true)`, [
      ALICE,
      chicken,
      fries,
    ]);
    expect(await digest()).toBeUndefined();
  });

  it('only signature dishes are named', async () => {
    await asClient(ALICE, `update dish_swipes set signature = true where dish_id = $1`, [chicken]);
    expect(await digest()).toEqual(['Orange Chicken']);
  });

  it('a signature must be a like', async () => {
    await expect(asClient(ALICE, `update dish_swipes set liked = false where dish_id = $1`, [chicken])).rejects.toThrow(
      /signature_is_liked/,
    );
    // The app clears the star when disliking.
    await asClient(ALICE, `update dish_swipes set liked = false, signature = false where dish_id = $1`, [chicken]);
    expect(await digest()).toBeUndefined();
  });

  it('search favorites can be starred by their owner via upsert', async () => {
    await asClient(
      ALICE,
      `insert into food_favorites (user_id, food_id) values ($1, $2) on conflict (user_id, food_id) do update set user_id = excluded.user_id, food_id = excluded.food_id`,
      [ALICE, kimchi],
    );
    expect(await digest()).toBeUndefined();
    await asClient(
      ALICE,
      `insert into food_favorites (user_id, food_id, signature) values ($1, $2, true)
       on conflict (user_id, food_id) do update
         set user_id = excluded.user_id, food_id = excluded.food_id, signature = excluded.signature`,
      [ALICE, kimchi],
    );
    expect(await digest()).toEqual(['Kimchi Fried Rice']);
  });
});
