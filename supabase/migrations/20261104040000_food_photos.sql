-- Stock photos for dishes (Openverse: CC BY / BY-SA / CC0 / PD).
-- image_url already exists on foods; add the attribution the licenses require.
--   image_credit = {title, creator, license, license_version, license_url, landing_url, source}

alter table public.foods add column image_credit jsonb;

-- Admin: set or clear a dish photo.
create or replace function public.set_food_photo(p_food_id uuid, p_url text, p_credit jsonb)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not authorized';
  end if;
  if p_url is not null and p_url !~ '^https://' then
    raise exception 'photo url must be https';
  end if;
  update foods
  set image_url = p_url,
      image_credit = case when p_url is null then null else p_credit end
  where id = p_food_id;
end $$;
revoke execute on function public.set_food_photo(uuid, text, jsonb) from public, anon;
grant execute on function public.set_food_photo(uuid, text, jsonb) to authenticated;

-- Return types change below, so drop + recreate.

drop function if exists public.menu_for_day(text, date);
create function public.menu_for_day(p_school text, p_date date)
returns table (
  food_id uuid,
  name text,
  category text,
  is_swipeable boolean,
  featured boolean,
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
  select f.id, f.name, f.category, f.is_swipeable, f.featured, f.image_url, f.image_credit,
         f.allergens, f.diet_tags,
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

drop function if exists public.onboarding_deck(text, integer);
create function public.onboarding_deck(p_school text, p_limit integer default 40)
returns table (
  food_id uuid,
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
  ),
  curated as (select public.school_is_curated(p_school) as on)
  select f.id, f.name, f.category, f.image_url, f.image_credit, f.allergens, f.diet_tags, sv.days,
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
revoke execute on function public.onboarding_deck(text, integer) from public, anon;
grant execute on function public.onboarding_deck(text, integer) to authenticated;

drop function if exists public.admin_curate_list(text);
create function public.admin_curate_list(p_school text)
returns table (
  food_id uuid,
  name text,
  category text,
  featured boolean,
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
  select f.id, f.name, f.category, f.featured, f.image_url,
         coalesce((select count(distinct mi.date)::int from menu_items mi
                   where mi.food_id = f.id and mi.date >= current_date - 60), 0),
         f.last_seen,
         (select count(*)::int from swipes sw where sw.food_id = f.id and sw.liked)
  from foods f
  join schools sc on sc.id = f.school_id and sc.slug = p_school
  where f.category <> 'topping'
  order by 6 desc, f.name;
end $$;
revoke execute on function public.admin_curate_list(text) from public, anon;
grant execute on function public.admin_curate_list(text) to authenticated;
