/** Expo push tokens for the iOS app, against every migration in PGlite. */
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
const TOKEN = 'ExponentPushToken[abcDEF123456_-xyz]';

let db: PGlite;

async function as(user: string | null, sql: string, params: unknown[] = []) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? '']);
  return db.query<Record<string, any>>(sql, params);
}
const rows = async () =>
  (await db.query<{ user_id: string; endpoint: string }>(`select user_id, endpoint from push_subscriptions`)).rows;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
  }
  await db.exec(`insert into auth.users (id) values ('${ALICE}'), ('${BOB}');`);
});

describe('save_expo_push_token', () => {
  it('saves the token and turns notifications on', async () => {
    await as(ALICE, `select save_expo_push_token($1)`, [TOKEN]);
    expect(await rows()).toEqual([{ user_id: ALICE, endpoint: TOKEN }]);
    const p = await db.query<{ notify_enabled: boolean }>(`select notify_enabled from profiles where user_id = $1`, [ALICE]);
    expect(p.rows[0]!.notify_enabled).toBe(true);
  });

  it('moves a token to whoever registers it last', async () => {
    await as(BOB, `select save_expo_push_token($1)`, [TOKEN]);
    expect(await rows()).toEqual([{ user_id: BOB, endpoint: TOKEN }]);
  });

  it('rejects anything that is not an Expo token, and signed-out callers', async () => {
    await expect(as(ALICE, `select save_expo_push_token($1)`, ['https://evil.example/push'])).rejects.toThrow(/invalid/);
    await expect(as(null, `select save_expo_push_token($1)`, [TOKEN])).rejects.toThrow(/not signed in/);
  });
});
