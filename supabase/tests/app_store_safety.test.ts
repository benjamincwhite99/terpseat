/**
 * Chat rules, blocking, the admin reports queue and account deletion, against
 * every migration in PGlite (same stubs as push_digest.test.ts).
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
const CAROL = '00000000-0000-0000-0000-00000000000c';
const ADMIN = '00000000-0000-0000-0000-0000000000ad';

let db: PGlite;

async function as(user: string | null, sql: string, params: unknown[] = []) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? '']);
  return db.query<Record<string, any>>(sql, params);
}
const post = async (user: string, body: string) => {
  // Skip the 10-second rate limit between posts.
  await as(null, `update chat_messages set created_at = created_at - interval '1 minute'`);
  return (await as(user, `select post_chat($1) as id`, [body])).rows[0]!.id as number;
};
const feed = async (user: string) =>
  (await as(user, `select body from chat_feed() order by id`)).rows.map((r) => r.body);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
  }
  await db.exec(`
    insert into auth.users (id) values ('${ALICE}'), ('${BOB}'), ('${CAROL}'), ('${ADMIN}');
    update profiles set is_admin = true where user_id = '${ADMIN}';
  `);
});

describe('chat rules', () => {
  it('must be accepted before posting, once', async () => {
    await expect(as(ALICE, `select post_chat('hi')`)).rejects.toThrow(/chat rules/);
    const first = (await as(ALICE, `select accept_chat_terms() as at`)).rows[0]!.at;
    const again = (await as(ALICE, `select accept_chat_terms() as at`)).rows[0]!.at;
    expect(again).toEqual(first);
    await post(ALICE, 'hi');
    for (const u of [BOB, CAROL, ADMIN]) await as(u, `select accept_chat_terms()`);
  });
});

describe('blocking', () => {
  it("hides every post by that author for the blocker only", async () => {
    const bobPost = await post(BOB, 'bob 1');
    await post(BOB, 'bob 2');
    await as(ALICE, `select block_chat_author($1)`, [bobPost]);
    expect(await feed(ALICE)).toEqual(['hi']);
    expect(await feed(CAROL)).toEqual(['hi', 'bob 1', 'bob 2']);
  });

  it('ignores blocking yourself, and unblock_all restores the feed', async () => {
    const own = (await as(ALICE, `select id from chat_messages where body = 'hi'`)).rows[0]!.id;
    await as(ALICE, `select block_chat_author($1)`, [own]);
    expect(await feed(ALICE)).toEqual(['hi']);
    expect((await as(ALICE, `select unblock_all_chat() as n`)).rows[0]!.n).toBe(1);
    expect(await feed(ALICE)).toEqual(['hi', 'bob 1', 'bob 2']);
  });
});

describe('reported posts', () => {
  it('are listed for admins only, and can be dismissed', async () => {
    const id = (await as(null, `select id from chat_messages where body = 'bob 1'`)).rows[0]!.id;
    for (const u of [ALICE, CAROL, ADMIN]) await as(u, `select report_chat($1)`, [id]);
    await expect(as(ALICE, `select * from reported_chat()`)).rejects.toThrow(/not authorized/);
    const r = await as(ADMIN, `select id, reports, hidden from reported_chat()`);
    expect(r.rows).toEqual([{ id, reports: 3, hidden: true }]);

    await expect(as(BOB, `select dismiss_chat_reports($1)`, [id])).rejects.toThrow(/not authorized/);
    await as(ADMIN, `select dismiss_chat_reports($1)`, [id]);
    expect((await as(ADMIN, `select * from reported_chat()`)).rows).toEqual([]);
    expect(await feed(CAROL)).toContain('bob 1');
  });
});

describe('admin removal', () => {
  it('hides the post and takes it out of the reports queue', async () => {
    const id = await post(CAROL, 'spam');
    await as(ALICE, `select report_chat($1)`, [id]);
    expect((await as(ADMIN, `select id from reported_chat()`)).rows).toEqual([{ id }]);
    await as(ADMIN, `select remove_chat($1)`, [id]);
    expect((await as(ADMIN, `select * from reported_chat()`)).rows).toEqual([]);
    expect(await feed(ALICE)).not.toContain('spam');
  });
});

describe('delete_my_account', () => {
  it("removes the user and everything they own, and nobody else's data", async () => {
    await expect(as(null, `select delete_my_account()`)).rejects.toThrow(/signed in/);
    await as(BOB, `select delete_my_account()`);
    const left = await as(null, `
      select (select count(*)::int from auth.users where id = '${BOB}') as users,
             (select count(*)::int from profiles where user_id = '${BOB}') as profiles,
             (select count(*)::int from chat_messages where user_id = '${BOB}') as posts,
             (select count(*)::int from chat_messages) as all_posts`);
    expect(left.rows[0]).toEqual({ users: 0, profiles: 0, posts: 0, all_posts: 2 });
  });
});
