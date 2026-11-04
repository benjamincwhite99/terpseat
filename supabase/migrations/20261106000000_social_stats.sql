-- Check-ins, stats/levels and the anonymous chat.
--
-- Check-ins: "I ate here" for one hall and meal today (Eastern time), with the
-- featured dishes the user had. One per user per meal; checking in again moves it.
--
-- Levels: XP = 10 per check-in + 2 per dish logged (max 5 per check-in) + 1 per
-- swipe. Level n starts at 25·n·(n−1) XP. Mirrors packages/shared/src/levels.ts.
--
-- Chat: one permanent, anonymous feed. Rows are never readable directly (RLS
-- with no policies); chat_feed() returns only the body, time and the author's
-- current level, never who wrote it. Three reports hide a message; admins can
-- remove messages and ban authors from posting.

-- ── Check-ins ────────────────────────────────────────────────────────────────

create table public.checkins (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  hall_id uuid not null references public.halls(id) on delete cascade,
  date date not null,
  meal text not null,
  dish_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (user_id, date, meal)
);
alter table public.checkins enable row level security;
create policy "read own checkins" on public.checkins for select using (user_id = auth.uid());
create policy "delete own checkins" on public.checkins for delete using (user_id = auth.uid());
-- Inserts and updates go through check_in(), which validates against the menu.

create or replace function public.campus_today() returns date
language sql stable as $$ select (now() at time zone 'America/New_York')::date $$;

-- p_dish_ids is filtered to dishes actually served at that hall and meal today.
create or replace function public.check_in(p_hall_id uuid, p_meal text, p_dish_ids uuid[] default '{}')
returns public.checkins
language plpgsql security definer set search_path = public as $$
declare
  v_today date := campus_today();
  v_row checkins;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if not exists (select 1 from menu_items where hall_id = p_hall_id and date = v_today and meal = p_meal) then
    raise exception 'that hall is not serving % today', p_meal;
  end if;
  insert into checkins (user_id, hall_id, date, meal, dish_ids)
  values (
    auth.uid(), p_hall_id, v_today, p_meal,
    coalesce((
      select array_agg(distinct f.dish_id)
      from menu_items mi join foods f on f.id = mi.food_id
      where mi.hall_id = p_hall_id and mi.date = v_today and mi.meal = p_meal
        and f.dish_id = any(coalesce(p_dish_ids, '{}'))
    ), '{}')
  )
  on conflict (user_id, date, meal) do update
    set hall_id = excluded.hall_id, dish_ids = excluded.dish_ids, created_at = now()
  returning * into v_row;
  return v_row;
end $$;
revoke execute on function public.check_in(uuid, text, uuid[]) from public, anon;
grant execute on function public.check_in(uuid, text, uuid[]) to authenticated;

-- ── XP and levels ────────────────────────────────────────────────────────────

create or replace function public.level_for_xp(p_xp integer) returns integer
language sql immutable as $$
  select greatest(1, floor((1 + sqrt(1 + 4 * greatest(p_xp, 0) / 25.0)) / 2))::int
$$;

-- Internal: callable only by other security-definer functions, so one user's
-- activity can't be looked up by id.
create or replace function public.user_xp(p_user_id uuid) returns integer
language sql stable security definer set search_path = public as $$
  select (
    coalesce((select sum(10 + 2 * least(cardinality(c.dish_ids), 5))
              from checkins c where c.user_id = p_user_id), 0)
    + (select count(*) from dish_swipes s where s.user_id = p_user_id)
  )::int
$$;
revoke execute on function public.user_xp(uuid) from public, anon, authenticated;

-- The caller's stats page in one round trip.
create or replace function public.my_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  return jsonb_build_object(
    'xp', user_xp(v_uid),
    'visits', (select count(*) from checkins where user_id = v_uid),
    'days', (select count(distinct date) from checkins where user_id = v_uid),
    'dishes_eaten', (select coalesce(sum(cardinality(dish_ids)), 0) from checkins where user_id = v_uid),
    'swipes', (select count(*) from dish_swipes where user_id = v_uid),
    'likes', (select count(*) from dish_swipes where user_id = v_uid and liked),
    'by_meal', coalesce((
      select jsonb_object_agg(meal, n) from (
        select meal, count(*) as n from checkins where user_id = v_uid group by meal
      ) m), '{}'),
    'by_hall', coalesce((
      select jsonb_agg(jsonb_build_object('hall', h.name, 'visits', x.n) order by x.n desc, h.name)
      from (select hall_id, count(*) as n from checkins where user_id = v_uid group by hall_id) x
      join halls h on h.id = x.hall_id), '[]'),
    'top_dishes', coalesce((
      select jsonb_agg(jsonb_build_object('name', t.name, 'times', t.n) order by t.n desc, t.name)
      from (
        select d.name, count(*) as n
        from checkins c cross join lateral unnest(c.dish_ids) as u(dish_id)
        join dishes d on d.id = u.dish_id
        where c.user_id = v_uid
        group by d.name
        order by n desc, d.name
        limit 5
      ) t), '[]')
  );
end $$;
revoke execute on function public.my_stats() from public, anon;
grant execute on function public.my_stats() to authenticated;

-- ── Anonymous chat ───────────────────────────────────────────────────────────

alter table public.profiles add column chat_banned boolean not null default false;
-- (Not added to the column-level update grant, so users can't unban themselves.)

create table public.chat_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 280),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index chat_messages_feed_idx on public.chat_messages (id desc) where not hidden;
create index chat_messages_user_idx on public.chat_messages (user_id, created_at desc);
alter table public.chat_messages enable row level security;
-- No policies: everything goes through the functions below.

create table public.chat_reports (
  message_id bigint not null references public.chat_messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
alter table public.chat_reports enable row level security;

-- Newest first, paged by id. Messages the caller reported are left out for them.
create or replace function public.chat_feed(p_before bigint default null, p_limit integer default 50)
returns table (id bigint, body text, level integer, created_at timestamptz, mine boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  return query
  select m.id, m.body, level_for_xp(user_xp(m.user_id)), m.created_at, m.user_id = auth.uid()
  from chat_messages m
  where not m.hidden
    and (p_before is null or m.id < p_before)
    and not exists (select 1 from chat_reports r where r.message_id = m.id and r.user_id = auth.uid())
  order by m.id desc
  limit least(greatest(p_limit, 1), 100);
end $$;
revoke execute on function public.chat_feed(bigint, integer) from public, anon;
grant execute on function public.chat_feed(bigint, integer) to authenticated;

-- Rate limit: one message per 10 seconds and 30 per hour.
create or replace function public.post_chat(p_body text) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g'));
  v_id bigint;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if (select chat_banned from profiles where user_id = v_uid) then
    raise exception 'posting is disabled for this account';
  end if;
  if char_length(v_body) = 0 then
    raise exception 'message is empty';
  end if;
  if char_length(v_body) > 280 then
    raise exception 'message is too long (280 characters max)';
  end if;
  if exists (select 1 from chat_messages where user_id = v_uid and created_at > now() - interval '10 seconds')
     or (select count(*) from chat_messages where user_id = v_uid and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'slow down — try again in a moment';
  end if;
  insert into chat_messages (user_id, body) values (v_uid, v_body) returning chat_messages.id into v_id;
  return v_id;
end $$;
revoke execute on function public.post_chat(text) from public, anon;
grant execute on function public.post_chat(text) to authenticated;

-- Three reports from different users hide a message for everyone.
create or replace function public.report_chat(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if not exists (select 1 from chat_messages where id = p_id and user_id <> auth.uid()) then
    return;
  end if;
  insert into chat_reports (message_id, user_id) values (p_id, auth.uid()) on conflict do nothing;
  update chat_messages set hidden = true
  where id = p_id and (select count(*) from chat_reports where message_id = p_id) >= 3;
end $$;
revoke execute on function public.report_chat(bigint) from public, anon;
grant execute on function public.report_chat(bigint) to authenticated;

-- Authors delete their own messages. Admins hide any message and can ban its author.
create or replace function public.remove_chat(p_id bigint, p_ban boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_author uuid;
begin
  select user_id into v_author from chat_messages where id = p_id;
  if v_author is null then
    return;
  end if;
  if v_author = auth.uid() and not p_ban then
    delete from chat_messages where id = p_id;
  elsif public.is_admin() then
    update chat_messages set hidden = true where id = p_id;
    if p_ban then
      update profiles set chat_banned = true where user_id = v_author;
    end if;
  else
    raise exception 'not authorized';
  end if;
end $$;
revoke execute on function public.remove_chat(bigint, boolean) from public, anon;
grant execute on function public.remove_chat(bigint, boolean) to authenticated;
