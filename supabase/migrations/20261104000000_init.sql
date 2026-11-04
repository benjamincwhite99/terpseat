-- TerpsEat initial schema.
-- Public menu data (schools/halls/foods/menu_items) is readable by everyone.
-- Per-user data (profiles/swipes/ratings/push) is visible only to its owner.
-- Writes to menu data happen only through the service role (scraper).

-- ── Menu data ────────────────────────────────────────────────────────────────

create table public.schools (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  timezone text not null default 'America/New_York'
);

create table public.halls (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  source_id text not null,
  name text not null,
  short_name text not null,
  unique (school_id, source_id)
);

create table public.foods (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  key text not null,                       -- normalized identity (see packages/shared/src/normalize.ts)
  name text not null,                      -- display name
  source_rec_nums text[] not null default '{}',
  is_main boolean not null default false,  -- classifier result (OR across appearances)
  main_override boolean,                   -- admin decision; wins when set
  is_main_effective boolean generated always as (coalesce(main_override, is_main)) stored,
  allergens text[] not null default '{}',
  diet_tags text[] not null default '{}',
  image_url text,
  first_seen date,
  last_seen date,
  created_at timestamptz not null default now(),
  unique (school_id, key)
);
create index foods_school_main_idx on public.foods (school_id) where is_main_effective;

create table public.menu_items (
  id bigint generated always as identity primary key,
  food_id uuid not null references public.foods(id) on delete cascade,
  hall_id uuid not null references public.halls(id) on delete cascade,
  date date not null,
  meal text not null,                      -- breakfast | brunch | lunch | dinner
  station text not null default '',
  unique (food_id, hall_id, date, meal)
);
create index menu_items_date_hall_idx on public.menu_items (date, hall_id);

create table public.scrape_runs (
  id bigint generated always as identity primary key,
  hall_id uuid not null references public.halls(id) on delete cascade,
  date date not null,
  item_count int not null,
  ran_at timestamptz not null default now()
);
create index scrape_runs_ran_at_idx on public.scrape_runs (ran_at desc);

-- ── User data ────────────────────────────────────────────────────────────────

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  school_id uuid references public.schools(id),
  display_name text,
  diet_prefs text[] not null default '{}',       -- e.g. {vegan, vegetarian, halal}
  hidden_allergens text[] not null default '{}', -- e.g. {nuts, shellfish}
  notify_enabled boolean not null default true,
  notify_hour smallint not null default 8 check (notify_hour between 5 and 12),
  onboarded_at timestamptz,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.swipes (
  user_id uuid not null references auth.users(id) on delete cascade,
  food_id uuid not null references public.foods(id) on delete cascade,
  liked boolean not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, food_id)
);
create index swipes_food_idx on public.swipes (food_id) include (liked);
create index swipes_updated_idx on public.swipes (updated_at);

create table public.meal_ratings (
  user_id uuid not null references auth.users(id) on delete cascade,
  food_id uuid not null references public.foods(id) on delete cascade,
  hall_id uuid not null references public.halls(id) on delete cascade,
  date date not null,
  meal text not null,
  rating smallint not null check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  primary key (user_id, food_id, hall_id, date, meal)
);
create index meal_ratings_lookup_idx on public.meal_ratings (date, hall_id, food_id);

create table public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- ── Triggers ─────────────────────────────────────────────────────────────────

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger swipes_touch before update on public.swipes
  for each row execute function public.touch_updated_at();

-- Create a profile for every new auth user, defaulting to UMD.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, school_id, display_name)
  values (
    new.id,
    (select id from public.schools where slug = coalesce(new.raw_user_meta_data->>'school', 'umd')),
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name')
  )
  on conflict (user_id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Row level security ───────────────────────────────────────────────────────

alter table public.schools enable row level security;
alter table public.halls enable row level security;
alter table public.foods enable row level security;
alter table public.menu_items enable row level security;
alter table public.scrape_runs enable row level security;
alter table public.profiles enable row level security;
alter table public.swipes enable row level security;
alter table public.meal_ratings enable row level security;
alter table public.push_subscriptions enable row level security;

create policy "menu data is public" on public.schools for select using (true);
create policy "menu data is public" on public.halls for select using (true);
create policy "menu data is public" on public.foods for select using (true);
create policy "menu data is public" on public.menu_items for select using (true);
-- scrape_runs: no policies → service role only.

create policy "read own profile" on public.profiles for select using (user_id = auth.uid());
create policy "update own profile" on public.profiles for update using (user_id = auth.uid()) with check (user_id = auth.uid());
-- Users may not grant themselves admin.
revoke update on public.profiles from anon, authenticated;
grant update (school_id, display_name, diet_prefs, hidden_allergens, notify_enabled, notify_hour, onboarded_at)
  on public.profiles to authenticated;

create policy "own swipes" on public.swipes for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own ratings" on public.meal_ratings for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own push subscriptions" on public.push_subscriptions for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ── Scraper ingest RPC ───────────────────────────────────────────────────────
-- Replaces the menu for one hall/date in a single transaction.
-- p_items: [{key, name, rec_num, meal, station, is_main, allergens[], diet_tags[]}]
-- An empty list is logged but never wipes an existing menu (protects against
-- the source site returning a blank page).

create or replace function public.ingest_menu(
  p_school text,
  p_hall_source_id text,
  p_date date,
  p_items jsonb
) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_school uuid;
  v_hall uuid;
  v_count integer := 0;
begin
  select s.id, h.id into v_school, v_hall
  from schools s join halls h on h.school_id = s.id
  where s.slug = p_school and h.source_id = p_hall_source_id;

  if v_hall is null then
    raise exception 'unknown hall % for school %', p_hall_source_id, p_school;
  end if;

  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    insert into scrape_runs (hall_id, date, item_count) values (v_hall, p_date, 0);
    return 0;
  end if;

  drop table if exists _src;
  create temp table _src on commit drop as
  select * from jsonb_to_recordset(p_items) as x(
    key text, name text, rec_num text, meal text, station text,
    is_main boolean, allergens text[], diet_tags text[]
  )
  where key is not null and key <> '';

  insert into foods (school_id, key, name, source_rec_nums, is_main, allergens, diet_tags, first_seen, last_seen)
  select v_school, f.key, f.name, a.recs, a.is_main,
         coalesce(f.allergens, '{}'), coalesce(f.diet_tags, '{}'), p_date, p_date
  from (select distinct on (key) key, name, allergens, diet_tags from _src order by key) f
  join (
    select key,
           coalesce(array_agg(distinct rec_num) filter (where rec_num is not null), '{}') as recs,
           bool_or(coalesce(is_main, false)) as is_main
    from _src group by key
  ) a using (key)
  on conflict (school_id, key) do update set
    source_rec_nums = (select coalesce(array_agg(distinct r), '{}')
                       from unnest(foods.source_rec_nums || excluded.source_rec_nums) r),
    is_main   = foods.is_main or excluded.is_main,
    allergens = excluded.allergens,
    diet_tags = excluded.diet_tags,
    first_seen = least(foods.first_seen, excluded.first_seen),
    last_seen  = greatest(foods.last_seen, excluded.last_seen);

  delete from menu_items where hall_id = v_hall and date = p_date;

  insert into menu_items (food_id, hall_id, date, meal, station)
  select f.id, v_hall, p_date, s.meal, coalesce(s.station, '')
  from _src s join foods f on f.school_id = v_school and f.key = s.key
  on conflict (food_id, hall_id, date, meal) do nothing;
  get diagnostics v_count = row_count;

  insert into scrape_runs (hall_id, date, item_count) values (v_hall, p_date, v_count);
  return v_count;
end $$;

revoke execute on function public.ingest_menu(text, text, date, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_menu(text, text, date, jsonb) to service_role;

-- ── Admin curation ───────────────────────────────────────────────────────────

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from profiles where user_id = auth.uid()), false)
$$;

create or replace function public.set_main_override(p_food_id uuid, p_value boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not authorized';
  end if;
  update foods set main_override = p_value where id = p_food_id;
end $$;

revoke execute on function public.set_main_override(uuid, boolean) from public, anon;
grant execute on function public.set_main_override(uuid, boolean) to authenticated;

-- ── Seed: UMD ────────────────────────────────────────────────────────────────

insert into public.schools (slug, name, timezone)
values ('umd', 'University of Maryland', 'America/New_York')
on conflict (slug) do nothing;

insert into public.halls (school_id, source_id, name, short_name)
select s.id, v.source_id, v.name, v.short_name
from public.schools s,
     (values ('19', 'Yahentamitsi Dining Hall', 'the Y'),
             ('51', '251 North', '251 North'),
             ('16', 'South Campus Dining Hall', 'South Campus')) as v(source_id, name, short_name)
where s.slug = 'umd'
on conflict (school_id, source_id) do nothing;
