/** Hall busyness tables, against every migration in PGlite. */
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
let hallId: string;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
  }
  hallId = (await db.query<{ id: string }>(`select id from halls where source_id = '19'`)).rows[0]!.id;
});

describe('hall busyness', () => {
  it('keeps one live reading per hall (upsert)', async () => {
    const upsert = `insert into hall_busyness (hall_id, level, label, window_label) values ($1, $2, $3, $4)
      on conflict (hall_id) do update set level = excluded.level, label = excluded.label, observed_at = now()`;
    await db.query(upsert, [hallId, 2, 'Moderately Busy', '6:05 PM to 6:30 PM']);
    await db.query(upsert, [hallId, 3, 'Extremely Busy', '6:35 PM to 7:00 PM']);
    const { rows } = await db.query<{ level: number }>(`select level from hall_busyness`);
    expect(rows).toEqual([{ level: 3 }]);
  });

  it('rejects out-of-range levels and percentages', async () => {
    await expect(db.query(`insert into hall_busyness (hall_id, level, label) values ($1, 4, 'x')`, [hallId])).rejects.toThrow();
    await expect(
      db.query(`insert into hall_busy_averages (hall_id, dow, hour, pct) values ($1, 1, 12, 120)`, [hallId]),
    ).rejects.toThrow();
    await db.query(`insert into hall_busy_averages (hall_id, dow, hour, pct) values ($1, 1, 12, 93)`, [hallId]);
  });
});
