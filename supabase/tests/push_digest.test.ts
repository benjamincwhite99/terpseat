/**
 * Runs every migration in PGlite (in-process Postgres; no Docker needed) with
 * minimal stubs for Supabase's auth schema and roles, then checks the push
 * digest RPCs.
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
const DATE = '2026-11-05';

let db: PGlite;

async function as(user: string | null, sql: string, params: unknown[] = []) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? '']);
  return db.query<Record<string, unknown>>(sql, params);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
  }
  await db.exec(`
    insert into auth.users (id) values ('${ALICE}'), ('${BOB}');
    insert into foods (school_id, key, name, category_auto, allergens)
      select id, k, n, 'entree', a from schools,
        (values ('orange chicken', 'Orange Chicken', '{}'::text[]),
                ('pad thai', 'Pad Thai', '{nuts}'::text[])) v(k, n, a);
    insert into dishes (school_id, name) select school_id, name from foods;
    update foods f set dish_id = d.id from dishes d where d.name = f.name;
    insert into menu_items (food_id, hall_id, date, meal)
      select f.id, h.id, '${DATE}', m from foods f, halls h, (values ('lunch'), ('dinner')) v(m) where h.source_id = '19';
    insert into dish_swipes (user_id, dish_id, liked, signature)
      select u, d.id, true, true from dishes d, (values ('${ALICE}'::uuid), ('${BOB}'::uuid)) v(u);
    update profiles set hidden_allergens = '{nuts}' where user_id = '${BOB}';
    update profiles set notify_hour = 9 where user_id = '${BOB}';
  `);
});

const save = (user: string, endpoint: string) =>
  as(user, `select save_push_subscription($1, 'p256', 'auth', 'test')`, [endpoint]);

describe('save_push_subscription', () => {
  it('requires a signed-in user and an https endpoint', async () => {
    await expect(as(null, `select save_push_subscription('https://push/x', 'p', 'a')`)).rejects.toThrow(/signed in/);
    await expect(save(ALICE, 'http://push/x')).rejects.toThrow(/invalid/);
  });

  it('moves a shared endpoint to whoever saved it last', async () => {
    await save(ALICE, 'https://push/shared');
    await save(BOB, 'https://push/shared');
    const r = await as(null, `select user_id from push_subscriptions where endpoint = 'https://push/shared'`);
    expect(r.rows).toEqual([{ user_id: BOB }]);
    await as(null, `delete from push_subscriptions`);
  });
});

describe('digest_jobs', () => {
  it('returns only users due this hour, with their signature dishes served today', async () => {
    await save(ALICE, 'https://push/alice');
    await save(BOB, 'https://push/bob');
    const r = await as(null, `select user_id, endpoint, dishes from digest_jobs($1, 8)`, [DATE]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ user_id: ALICE, endpoint: 'https://push/alice' });
    const dishes = r.rows[0]!.dishes as { name: string; where: { hall: string; meals: string[] }[] }[];
    expect(dishes.map((d) => d.name)).toEqual(['Orange Chicken', 'Pad Thai']);
    expect(dishes[0]!.where).toEqual([{ hall: 'the Y', meals: expect.arrayContaining(['lunch', 'dinner']) }]);
  });

  it('is idempotent for the same date', async () => {
    const r = await as(null, `select * from digest_jobs($1, 8)`, [DATE]);
    expect(r.rows).toHaveLength(0);
  });

  it('applies hidden allergens', async () => {
    const r = await as(null, `select dishes from digest_jobs($1, 9)`, [DATE]);
    expect((r.rows[0]!.dishes as { name: string }[]).map((d) => d.name)).toEqual(['Orange Chicken']);
  });

  it('skips users with no signature dish on the menu', async () => {
    await as(null, `update profiles set last_digest_on = null`);
    const r = await as(null, `select * from digest_jobs('2026-12-25', 8)`);
    expect(r.rows).toHaveLength(0);
    const p = await as(null, `select last_digest_on from profiles where user_id = $1`, [ALICE]);
    expect(p.rows[0]!.last_digest_on).toBeNull();
  });

  it('skips users with notifications off', async () => {
    await as(null, `update profiles set notify_enabled = false where user_id = $1`, [ALICE]);
    const r = await as(null, `select * from digest_jobs($1, 8)`, [DATE]);
    expect(r.rows).toHaveLength(0);
  });
});
