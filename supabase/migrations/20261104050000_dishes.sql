-- Dishes: the unit students care about. Several menu items ("Buffalo Mac &
-- Cheese", "Grandma's Baked Macaroni and Cheese") roll up into one dish
-- ("Mac & Cheese"). Students swipe on dishes; the app tells them where each
-- dish is served today and in which version.
--
-- A food is "featured" exactly when it belongs to a dish.

create table public.dishes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (school_id, name)
);
alter table public.dishes enable row level security;
create policy "dishes are public" on public.dishes for select using (true);

alter table public.foods add column dish_id uuid references public.dishes(id) on delete set null;
create index foods_dish_idx on public.foods (dish_id);

-- Seed: one dish per currently featured food (scripts/apply-dishes.ts regroups).
insert into public.dishes (school_id, name)
select distinct school_id, name from public.foods where featured
on conflict (school_id, name) do nothing;
update public.foods f set dish_id = d.id
from public.dishes d
where f.featured and d.school_id = f.school_id and d.name = f.name;

-- featured becomes derived from dish membership.
drop index if exists public.foods_featured_idx;
alter table public.foods drop column featured;
alter table public.foods add column featured boolean generated always as (dish_id is not null) stored;

-- ── Swipes move to dishes ────────────────────────────────────────────────────

create table public.dish_swipes (
  user_id uuid not null references auth.users(id) on delete cascade,
  dish_id uuid not null references public.dishes(id) on delete cascade,
  liked boolean not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, dish_id)
);
create index dish_swipes_dish_idx on public.dish_swipes (dish_id) include (liked);
create index dish_swipes_updated_idx on public.dish_swipes (updated_at);
create trigger dish_swipes_touch before update on public.dish_swipes
  for each row execute function public.touch_updated_at();
alter table public.dish_swipes enable row level security;
create policy "own dish swipes" on public.dish_swipes for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Carry existing swipes over (latest swipe wins when several foods share a dish).
insert into public.dish_swipes (user_id, dish_id, liked, created_at, updated_at)
select distinct on (s.user_id, f.dish_id) s.user_id, f.dish_id, s.liked, s.created_at, s.updated_at
from public.swipes s join public.foods f on f.id = s.food_id
where f.dish_id is not null
order by s.user_id, f.dish_id, s.updated_at desc;

drop table public.swipes;

-- Remove dishes that no longer have any menu items.
create or replace function public.prune_empty_dishes() returns void
language sql security definer set search_path = public as $$
  delete from dishes d where not exists (select 1 from foods f where f.dish_id = d.id)
$$;
revoke execute on function public.prune_empty_dishes() from public, anon, authenticated;

-- ── Read APIs (return types change → drop + recreate) ────────────────────────

drop function if exists public.menu_for_day(text, date);
create function public.menu_for_day(p_school text, p_date date)
returns table (
  food_id uuid,
  name text,
  category text,
  is_swipeable boolean,
  featured boolean,
  dish_id uuid,
  dish_name text,
  image_url text,
  image_credit jsonb,
  allergens text[],
  diet_tags text[],
  hall_id uuid,
  hall text,
  meal text,
  station text,
  likes integer,
  dislikes integer
)
language sql stable security definer set search_path = public as $$
  select f.id, f.name, f.category, f.is_swipeable, f.featured, f.dish_id, d.name,
         coalesce(f.image_url, img.image_url), coalesce(f.image_credit, img.image_credit),
         f.allergens, f.diet_tags,
         h.id, h.short_name, mi.meal, mi.station,
         coalesce(s.likes, 0), coalesce(s.dislikes, 0)
  from menu_items mi
  join foods f on f.id = mi.food_id
  join halls h on h.id = mi.hall_id
  join schools sc on sc.id = h.school_id
  left join dishes d on d.id = f.dish_id
  left join lateral (
    select m.image_url, m.image_credit from foods m
    where f.dish_id is not null and m.dish_id = f.dish_id and m.image_url is not null
    limit 1
  ) img on true
  left join lateral (
    select count(*) filter (where ds.liked)::int as likes,
           count(*) filter (where not ds.liked)::int as dislikes
    from dish_swipes ds where ds.dish_id = f.dish_id
  ) s on true
  where sc.slug = p_school
    and mi.date = p_date
    and f.category <> 'topping'
  order by h.short_name, mi.meal, mi.station, f.name
$$;
grant execute on function public.menu_for_day(text, date) to anon, authenticated;

-- Onboarding deck: dishes (not menu items), most-served first, that the caller
-- hasn't swiped and that have at least one version matching their diet.
drop function if exists public.onboarding_deck(text, integer);
create function public.onboarding_deck(p_school text, p_limit integer default 40)
returns table (
  dish_id uuid,
  name text,
  category text,
  image_url text,
  image_credit jsonb,
  allergens text[],
  diet_tags text[],
  days_served integer,
  likes integer
)
language sql stable security definer set search_path = public as $$
  with me as (
    select coalesce(p.diet_prefs, '{}') as diet_prefs,
           coalesce(p.hidden_allergens, '{}') as hidden_allergens
    from (select 1) one
    left join profiles p on p.user_id = auth.uid()
  ),
  served as (
    select mi.food_id, count(distinct mi.date)::int as days
    from menu_items mi
    where mi.date >= current_date - 60
    group by mi.food_id
  )
  select d.id, d.name, rep.category,
         coalesce(rep.image_url, img.image_url), coalesce(rep.image_credit, img.image_credit),
         rep.allergens, rep.diet_tags, dd.days,
         (select count(*)::int from dish_swipes ds where ds.dish_id = d.id and ds.liked)
  from dishes d
  join schools sc on sc.id = d.school_id and sc.slug = p_school
  cross join me
  -- Representative version: the most-served member that fits the user's diet.
  join lateral (
    select f.category, f.image_url, f.image_credit, f.allergens, f.diet_tags
    from foods f left join served sv on sv.food_id = f.id
    where f.dish_id = d.id
      and f.diet_tags @> me.diet_prefs
      and not (f.allergens && me.hidden_allergens)
    order by coalesce(sv.days, 0) desc
    limit 1
  ) rep on true
  join lateral (
    select count(distinct mi.date)::int as days
    from menu_items mi join foods f on f.id = mi.food_id
    where f.dish_id = d.id and mi.date >= current_date - 60
  ) dd on true
  left join lateral (
    select m.image_url, m.image_credit from foods m
    where m.dish_id = d.id and m.image_url is not null limit 1
  ) img on true
  where dd.days > 0
    and not exists (select 1 from dish_swipes ds where ds.user_id = auth.uid() and ds.dish_id = d.id)
  order by dd.days desc, d.name
  limit least(greatest(p_limit, 1), 100)
$$;
revoke execute on function public.onboarding_deck(text, integer) from public, anon;
grant execute on function public.onboarding_deck(text, integer) to authenticated;

drop function if exists public.admin_curate_list(text);
create function public.admin_curate_list(p_school text)
returns table (
  food_id uuid,
  name text,
  category text,
  featured boolean,
  dish_id uuid,
  dish_name text,
  image_url text,
  days_served integer,
  last_seen date,
  likes integer
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not authorized';
  end if;
  return query
  select f.id, f.name, f.category, f.featured, f.dish_id, d.name, f.image_url,
         coalesce((select count(distinct mi.date)::int from menu_items mi
                   where mi.food_id = f.id and mi.date >= current_date - 60), 0),
         f.last_seen,
         coalesce((select count(*)::int from dish_swipes ds where ds.dish_id = f.dish_id and ds.liked), 0)
  from foods f
  join schools sc on sc.id = f.school_id and sc.slug = p_school
  left join dishes d on d.id = f.dish_id
  where f.category <> 'topping'
  order by 8 desc, f.name;
end $$;
revoke execute on function public.admin_curate_list(text) from public, anon;
grant execute on function public.admin_curate_list(text) to authenticated;

-- ── Admin writes ─────────────────────────────────────────────────────────────

-- Star / unstar menu items. Starring an ungrouped item creates a dish named
-- after it (or joins an existing dish with that exact name).
create or replace function public.set_food_featured(p_food_ids uuid[], p_value boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_count integer := 0;
  r record;
  v_dish uuid;
begin
  if not public.is_admin() then
    raise exception 'not authorized';
  end if;
  if p_value then
    for r in select id, school_id, name from foods where id = any(p_food_ids) and dish_id is null loop
      insert into dishes (school_id, name) values (r.school_id, r.name)
      on conflict (school_id, name) do update set name = excluded.name
      returning id into v_dish;
      update foods set dish_id = v_dish where id = r.id;
      v_count := v_count + 1;
    end loop;
  else
    update foods set dish_id = null where id = any(p_food_ids) and dish_id is not null;
    get diagnostics v_count = row_count;
    perform public.prune_empty_dishes();
  end if;
  return v_count;
end $$;

-- Move a menu item into an existing dish, or into a new dish with p_new_name.
create or replace function public.set_food_dish(p_food_id uuid, p_dish_id uuid, p_new_name text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_school uuid;
  v_dish uuid := p_dish_id;
begin
  if not public.is_admin() then
    raise exception 'not authorized';
  end if;
  select school_id into v_school from foods where id = p_food_id;
  if v_school is null then
    raise exception 'unknown food';
  end if;
  if v_dish is null then
    if coalesce(trim(p_new_name), '') = '' then
      raise exception 'need a dish or a new dish name';
    end if;
    insert into dishes (school_id, name) values (v_school, trim(p_new_name))
    on conflict (school_id, name) do update set name = excluded.name
    returning id into v_dish;
  elsif not exists (select 1 from dishes where id = v_dish and school_id = v_school) then
    raise exception 'dish belongs to another school';
  end if;
  -- If this item is the last one in its old dish, that dish is about to be
  -- pruned: carry its likes to the new dish instead of losing them.
  insert into dish_swipes (user_id, dish_id, liked, created_at, updated_at)
  select ds.user_id, v_dish, ds.liked, ds.created_at, ds.updated_at
  from foods f
  join dish_swipes ds on ds.dish_id = f.dish_id
  where f.id = p_food_id
    and f.dish_id <> v_dish
    and not exists (select 1 from foods o where o.dish_id = f.dish_id and o.id <> f.id)
  on conflict (user_id, dish_id) do nothing;
  update foods set dish_id = v_dish where id = p_food_id;
  perform public.prune_empty_dishes();
  return v_dish;
end $$;
revoke execute on function public.set_food_dish(uuid, uuid, text) from public, anon;
grant execute on function public.set_food_dish(uuid, uuid, text) to authenticated;

create or replace function public.rename_dish(p_dish_id uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not authorized';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'name required';
  end if;
  update dishes set name = trim(p_name) where id = p_dish_id;
end $$;
revoke execute on function public.rename_dish(uuid, text) from public, anon;
grant execute on function public.rename_dish(uuid, text) to authenticated;

-- Service: apply a whole grouping file. p_groups: [{name, keys: [food key, …]}]
create or replace function public.apply_dish_groups(p_school text, p_groups jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_school uuid;
  g jsonb;
  v_dish uuid;
  v_count integer := 0;
  n integer;
begin
  select id into v_school from schools where slug = p_school;
  for g in select * from jsonb_array_elements(p_groups) loop
    insert into dishes (school_id, name) values (v_school, g->>'name')
    on conflict (school_id, name) do update set name = excluded.name
    returning id into v_dish;
    -- Carry likes from the dishes these items are leaving, before they're pruned.
    insert into dish_swipes (user_id, dish_id, liked, created_at, updated_at)
    select ds.user_id, v_dish, ds.liked, ds.created_at, ds.updated_at
    from dish_swipes ds
    join foods f on f.dish_id = ds.dish_id
    where f.school_id = v_school
      and f.key in (select jsonb_array_elements_text(g->'keys'))
      and f.dish_id <> v_dish
    on conflict (user_id, dish_id) do nothing;
    update foods set dish_id = v_dish
    where school_id = v_school and key in (select jsonb_array_elements_text(g->'keys'));
    get diagnostics n = row_count;
    v_count := v_count + n;
  end loop;
  perform public.prune_empty_dishes();
  return v_count;
end $$;
revoke execute on function public.apply_dish_groups(text, jsonb) from public, anon, authenticated;
grant execute on function public.apply_dish_groups(text, jsonb) to service_role;
