-- Fallback picks: when a hall's meal has fewer than 4 featured entrées (UMD left main
-- stations unposted, or the dishes there aren't curated yet), menu_for_day also marks
-- some of the entrées that were posted as featured, up to 4. One per station first, real
-- stations before the salad bar and bakery. Apps already highlight `featured`, so this
-- needs no app update. Same signature, so create or replace.
create or replace function public.menu_for_day(p_school text, p_date date)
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
  with base as (
    select f.id as food_id, f.name, f.category, f.is_swipeable, f.featured, f.dish_id, d.name as dish_name,
           coalesce(f.image_url, img.image_url) as image_url, coalesce(f.image_credit, img.image_credit) as image_credit,
           f.allergens, f.diet_tags,
           h.id as hall_id, h.short_name as hall, mi.meal, mi.station,
           coalesce(s.likes, 0) as likes, coalesce(s.dislikes, 0) as dislikes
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
  ),
  have as (
    select b.hall_id, b.meal,
           count(distinct coalesce(b.dish_id::text, b.food_id::text))
             filter (where b.featured and b.category = 'entree')::int as n
    from base b group by b.hall_id, b.meal
  ),
  per_station as (
    select b.hall_id, b.meal, b.food_id,
           row_number() over (partition by b.hall_id, b.meal, b.station order by b.likes desc, b.name) as in_station,
           b.station ~* '(salad bar|bakery|sides)' as minor, b.station
    from base b
    where b.category = 'entree' and not b.featured
  ),
  fill as (
    select p.hall_id, p.meal, p.food_id,
           row_number() over (partition by p.hall_id, p.meal order by p.in_station, p.minor, p.station) as slot
    from per_station p
  )
  select b.food_id, b.name, b.category, b.is_swipeable,
         b.featured or coalesce(fl.slot <= 4 - hv.n, false),
         b.dish_id, b.dish_name, b.image_url, b.image_credit, b.allergens, b.diet_tags,
         b.hall_id, b.hall, b.meal, b.station, b.likes, b.dislikes
  from base b
  join have hv on hv.hall_id = b.hall_id and hv.meal = b.meal
  left join fill fl on fl.hall_id = b.hall_id and fl.meal = b.meal and fl.food_id = b.food_id
  order by b.hall, b.meal, b.station, b.name
$$;
grant execute on function public.menu_for_day(text, date) to anon, authenticated;
