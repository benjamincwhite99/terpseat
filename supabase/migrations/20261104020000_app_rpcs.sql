-- Read APIs for the web app. Aggregates over swipes are exposed only as counts
-- (security definer), never raw rows.

-- A day's menu for every hall, without hidden toppings, with community counts.
create or replace function public.menu_for_day(p_school text, p_date date)
returns table (
  food_id uuid,
  name text,
  category text,
  is_swipeable boolean,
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
  select f.id, f.name, f.category, f.is_swipeable, f.allergens, f.diet_tags,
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

-- Onboarding deck: the most frequently served swipeable dishes (last 60 days)
-- the caller hasn't swiped, respecting their diet prefs and hidden allergens.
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
  )
  select f.id, f.name, f.category, f.allergens, f.diet_tags, sv.days,
         (select count(*)::int from swipes sw where sw.food_id = f.id and sw.liked)
  from foods f
  join schools sc on sc.id = f.school_id and sc.slug = p_school
  join served sv on sv.food_id = f.id
  cross join me
  where f.is_swipeable
    and f.diet_tags @> me.diet_prefs
    and not (f.allergens && me.hidden_allergens)
    and not exists (select 1 from swipes sw where sw.user_id = auth.uid() and sw.food_id = f.id)
  order by sv.days desc, f.name
  limit least(greatest(p_limit, 1), 100)
$$;

revoke execute on function public.onboarding_deck(text, integer) from public, anon;
grant execute on function public.onboarding_deck(text, integer) to authenticated;

-- Admin review queue: foods with no human category yet, newest first,
-- with the stations they've appeared at for context.
create or replace function public.admin_review_queue(p_school text)
returns table (
  food_id uuid,
  name text,
  category_auto text,
  first_seen date,
  times_served integer,
  stations text[]
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not authorized';
  end if;
  return query
  select f.id, f.name, f.category_auto, f.first_seen,
         (select count(*)::int from menu_items mi where mi.food_id = f.id),
         (select coalesce(array_agg(distinct mi.station), '{}') from menu_items mi where mi.food_id = f.id)
  from foods f
  join schools sc on sc.id = f.school_id and sc.slug = p_school
  where f.category_override is null
  order by f.first_seen desc nulls last, f.name;
end $$;

revoke execute on function public.admin_review_queue(text) from public, anon;
grant execute on function public.admin_review_queue(text) to authenticated;
