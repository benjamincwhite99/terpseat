/**
 * Check-ins, stats/levels and the anonymous chat, against every migration in
 * PGlite (same stubs as push_digest.test.ts).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { levelForXp } from '../../packages/shared/src/levels';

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
const CAROL = '00000000-0000-0000-0000-00000000000c';
const ADMIN = '00000000-0000-0000-0000-0000000000ad';

let db: PGlite;
let theY: string;
let north: string;
let chicken: string;
let padThai: string;

async function as(user: string | null, sql: string, params: unknown[] = []) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? '']);
  return db.query<Record<string, any>>(sql, params);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
  }
  await db.exec(`
    -- Supabase's default privileges grant table access to clients, leaving RLS to decide.
    grant usage on schema auth to authenticated;
    grant all on all tables in schema public to authenticated;
    revoke update on public.profiles from authenticated;
    grant update (school_id, display_name, diet_prefs, hidden_allergens, notify_enabled, notify_hour, onboarded_at)
      on public.profiles to authenticated;
    insert into auth.users (id) values ('${ALICE}'), ('${BOB}'), ('${CAROL}'), ('${ADMIN}');
    update profiles set is_admin = true where user_id = '${ADMIN}';
    -- Chat rules accepted (covered in app_store_safety.test.ts).
    update profiles set chat_terms_at = now();
    insert into foods (school_id, key, name, category_auto)
      select id, k, n, 'entree' from schools,
        (values ('orange chicken', 'Orange Chicken'), ('pad thai', 'Pad Thai')) v(k, n);
    insert into dishes (school_id, name) select school_id, name from foods;
    update foods f set dish_id = d.id from dishes d where d.name = f.name;
    -- The Y serves both at lunch; 251 North serves only Orange Chicken at dinner.
    insert into menu_items (food_id, hall_id, date, meal)
      select f.id, h.id, campus_today(), 'lunch' from foods f, halls h where h.source_id = '19';
    insert into menu_items (food_id, hall_id, date, meal)
      select f.id, h.id, campus_today(), 'dinner' from foods f, halls h
      where h.source_id = '51' and f.name = 'Orange Chicken';
  `);
  const ids = await as(null, `
    select (select id from halls where source_id = '19') as y,
           (select id from halls where source_id = '51') as north,
           (select id from dishes where name = 'Orange Chicken') as chicken,
           (select id from dishes where name = 'Pad Thai') as pad_thai`);
  ({ y: theY, north, chicken, pad_thai: padThai } = ids.rows[0]!);
});

describe('check_in', () => {
  it('requires a hall that serves that meal today', async () => {
    await expect(as(null, `select check_in($1, 'lunch')`, [theY])).rejects.toThrow(/signed in/);
    await expect(as(ALICE, `select check_in($1, 'breakfast')`, [theY])).rejects.toThrow(/not serving/);
    await expect(as(ALICE, `select check_in($1, 'lunch')`, [north])).rejects.toThrow(/not serving/);
  });

  it('keeps only dishes served there, and one check-in per meal', async () => {
    await as(ALICE, `select check_in($1, 'dinner', $2)`, [north, [chicken, padThai]]);
    let r = await as(ALICE, `select hall_id, dish_ids from checkins`);
    expect(r.rows).toEqual([{ hall_id: north, dish_ids: [chicken] }]);

    await as(ALICE, `select check_in($1, 'lunch', $2)`, [theY, [chicken, padThai]]);
    await as(ALICE, `select check_in($1, 'lunch', $2)`, [theY, [padThai]]);
    r = await as(ALICE, `select meal, dish_ids from checkins where meal = 'lunch'`);
    expect(r.rows).toEqual([{ meal: 'lunch', dish_ids: [padThai] }]);
  });

  it('only shows users their own check-ins', async () => {
    await db.exec(`set role authenticated`);
    try {
      expect((await as(BOB, `select * from checkins`)).rows).toHaveLength(0);
      expect((await as(ALICE, `select * from checkins`)).rows).toHaveLength(2);
    } finally {
      await db.exec(`reset role`);
    }
  });
});

describe('levels', () => {
  it('level_for_xp matches the TypeScript formula', async () => {
    for (const xp of [0, 1, 49, 50, 51, 149, 150, 299, 300, 500, 749, 750, 12345]) {
      const r = await as(null, `select level_for_xp($1) as l`, [xp]);
      expect(r.rows[0]!.l, `xp ${xp}`).toBe(levelForXp(xp));
    }
  });

  it('user_xp is not callable by clients', async () => {
    await db.exec(`set role authenticated`);
    try {
      await expect(as(ALICE, `select user_xp($1)`, [BOB])).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec(`reset role`);
    }
  });
});

describe('my_stats', () => {
  it('summarizes check-ins and swipes', async () => {
    await as(null, `insert into dish_swipes (user_id, dish_id, liked) values ($1, $2, true), ($1, $3, false)`, [
      ALICE,
      chicken,
      padThai,
    ]);
    const r = await as(ALICE, `select my_stats() as s`);
    expect(r.rows[0]!.s).toEqual({
      // 2 check-ins × 10 + 2 dishes × 2 + 2 swipes
      xp: 26,
      visits: 2,
      days: 1,
      dishes_eaten: 2,
      swipes: 2,
      likes: 1,
      by_meal: { lunch: 1, dinner: 1 },
      by_hall: expect.arrayContaining([
        { hall: expect.any(String), visits: 1 },
        { hall: expect.any(String), visits: 1 },
      ]),
      top_dishes: [
        { name: 'Orange Chicken', times: 1 },
        { name: 'Pad Thai', times: 1 },
      ],
    });
  });
});

describe('chat', () => {
  let msg: number;

  it('posts trimmed messages and never reveals the author', async () => {
    const r = await as(ALICE, `select post_chat('  the  Y   has   tacos  ') as id`);
    msg = r.rows[0]!.id;
    const feed = await as(BOB, `select * from chat_feed()`);
    expect(feed.rows).toEqual([
      { id: msg, body: 'the Y has tacos', level: 1, created_at: expect.any(Date), mine: false, likes: 0, liked: false },
    ]);
    expect(Object.keys(feed.rows[0]!)).not.toContain('user_id');
    expect((await as(ALICE, `select mine from chat_feed()`)).rows[0]!.mine).toBe(true);
  });

  it('counts likes without revealing who liked', async () => {
    expect((await as(BOB, `select like_chat($1, true) as v`, [msg])).rows[0]!.v).toBe(true);
    await as(BOB, `select like_chat($1, true)`, [msg]); // idempotent
    await as(CAROL, `select like_chat($1, true)`, [msg]);
    let r = await as(BOB, `select likes, liked from chat_feed()`);
    expect(r.rows[0]).toEqual({ likes: 2, liked: true });
    r = await as(ALICE, `select likes, liked from chat_feed()`);
    expect(r.rows[0]).toEqual({ likes: 2, liked: false });
    expect((await as(CAROL, `select like_chat($1, false) as v`, [msg])).rows[0]!.v).toBe(false);
    expect((await as(ALICE, `select likes from chat_feed()`)).rows[0]!.likes).toBe(1);
    await db.exec(`set role authenticated`);
    try {
      expect((await as(BOB, `select * from chat_likes`)).rows).toHaveLength(0);
    } finally {
      await db.exec(`reset role`);
    }
  });

  it('validates and rate-limits', async () => {
    await expect(as(BOB, `select post_chat('   ')`)).rejects.toThrow(/empty/);
    await expect(as(BOB, `select post_chat($1)`, ['x'.repeat(281)])).rejects.toThrow(/too long/);
    await expect(as(ALICE, `select post_chat('again')`)).rejects.toThrow(/slow down/);
    await expect(as(null, `select post_chat('hi')`)).rejects.toThrow(/signed in/);
  });

  it('blocks direct table reads', async () => {
    await db.exec(`set role authenticated`);
    try {
      expect((await as(BOB, `select * from chat_messages`)).rows).toHaveLength(0);
    } finally {
      await db.exec(`reset role`);
    }
  });

  it('hides a message from its reporter, and from everyone after 3 reports', async () => {
    await as(BOB, `select report_chat($1)`, [msg]);
    expect((await as(BOB, `select * from chat_feed()`)).rows).toHaveLength(0);
    expect((await as(CAROL, `select * from chat_feed()`)).rows).toHaveLength(1);
    await as(ALICE, `select report_chat($1)`, [msg]); // own message: ignored
    await as(CAROL, `select report_chat($1)`, [msg]);
    expect((await as(ADMIN, `select * from chat_feed()`)).rows).toHaveLength(1);
    await as(ADMIN, `select report_chat($1)`, [msg]);
    expect((await as(ADMIN, `select * from chat_feed()`)).rows).toHaveLength(0);
  });

  it('lets authors delete, admins remove and ban, nobody else', async () => {
    const id = (await as(BOB, `select post_chat('hello') as id`)).rows[0]!.id;
    await expect(as(CAROL, `select remove_chat($1)`, [id])).rejects.toThrow(/not authorized/);
    await as(ADMIN, `select remove_chat($1, true)`, [id]);
    expect((await as(CAROL, `select * from chat_feed()`)).rows).toHaveLength(0);
    await expect(as(BOB, `select post_chat('back')`)).rejects.toThrow(/disabled/);

    const own = (await as(CAROL, `select post_chat('oops') as id`)).rows[0]!.id;
    await as(CAROL, `select remove_chat($1)`, [own]);
    expect((await as(null, `select count(*)::int as n from chat_messages where id = $1`, [own])).rows[0]!.n).toBe(0);
  });

  it('users cannot unban themselves', async () => {
    await db.exec(`set role authenticated`);
    try {
      await expect(as(BOB, `update profiles set chat_banned = false where user_id = $1`, [BOB])).rejects.toThrow(
        /permission denied/,
      );
    } finally {
      await db.exec(`reset role`);
    }
  });
});
