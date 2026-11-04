-- Curated allow-list: only `featured` foods appear in swipe decks and the main
-- Today lists. Until a school has at least one featured food, the app falls
-- back to every swipeable food (so it's never empty mid-curation).

alter table public.foods add column featured boolean not null default false;
create index foods_featured_idx on public.foods (school_id) where featured;

create or replace function public.school_is_curated(p_school text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from foods f join schools s on s.id = f.school_id
    where s.slug = p_school and f.featured
  )
$$;
grant execute on function public.school_is_curated(text) to anon, authenticated;

-- menu_for_day gains `featured` (return type changes, so drop + recreate).
drop function if exists public.menu_for_day(text, date);
create function public.menu_for_day(p_school text, p_date date)
returns table (
  food_id uuid,
  name text,
  category text,
  is_swipeable boolean,
  featured boolean,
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
  select f.id, f.name, f.category, f.is_swipeable, f.featured, f.allergens, f.diet_tags,
         h.id, h.short_name, mi.meal, mi.station,
         coalesce(s.likes, 0), coalesce(s.dislikes, 0)
  from menu_items mi
  join foods f on f.id = mi.food_id
  join halls h on h.id = mi.hall_id
  join schools sc on sc.id = h.school_id
  left join lateral (
    select count(*) filter (where sw.liked)::int as likes,
           count(*) filter (where not sw.liked)::int as dislikes
    from swipes sw where sw.food_id = f.id
  ) s on true
  where sc.slug = p_school
    and mi.date = p_date
    and f.category <> 'topping'
  order by h.short_name, mi.meal, mi.station, f.name
$$;
grant execute on function public.menu_for_day(text, date) to anon, authenticated;

-- Onboarding deck: featured foods only once the school is curated.
create or replace function public.onboarding_deck(p_school text, p_limit integer default 40)
returns table (
  food_id uuid,
  name text,
  category text,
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
  ),
  curated as (select public.school_is_curated(p_school) as on)
  select f.id, f.name, f.category, f.allergens, f.diet_tags, sv.days,
         (select count(*)::int from swipes sw where sw.food_id = f.id and sw.liked)
  from foods f
  join schools sc on sc.id = f.school_id and sc.slug = p_school
  join served sv on sv.food_id = f.id
  cross join me
  cross join curated
  where f.is_swipeable
    and (f.featured or not curated.on)
    and f.diet_tags @> me.diet_prefs
    and not (f.allergens && me.hidden_allergens)
    and not exists (select 1 from swipes sw where sw.user_id = auth.uid() and sw.food_id = f.id)
  order by f.featured desc, sv.days desc, f.name
  limit least(greatest(p_limit, 1), 100)
$$;

-- Admin: every non-topping food with how often it's served, for curation.
create or replace function public.admin_curate_list(p_school text)
returns table (
  food_id uuid,
  name text,
  category text,
  featured boolean,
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
  select f.id, f.name, f.category, f.featured,
         coalesce((select count(distinct mi.date)::int from menu_items mi
                   where mi.food_id = f.id and mi.date >= current_date - 60), 0),
         f.last_seen,
         (select count(*)::int from swipes sw where sw.food_id = f.id and sw.liked)
  from foods f
  join schools sc on sc.id = f.school_id and sc.slug = p_school
  where f.category <> 'topping'
  order by 5 desc, f.name;
end $$;
revoke execute on function public.admin_curate_list(text) from public, anon;
grant execute on function public.admin_curate_list(text) to authenticated;

-- Admin: feature / unfeature one or many foods.
create or replace function public.set_food_featured(p_food_ids uuid[], p_value boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  if not public.is_admin() then
    raise exception 'not authorized';
  end if;
  update foods set featured = p_value where id = any(p_food_ids);
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke execute on function public.set_food_featured(uuid[], boolean) from public, anon;
grant execute on function public.set_food_featured(uuid[], boolean) to authenticated;
