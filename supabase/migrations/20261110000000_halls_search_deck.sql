-- Settings cleanup, search-to-favorite, infinite swiping, and a shorter digest.
--
--   * profiles.hidden_halls: dining halls the user never goes to. Hidden from
--     Today, the swipe deck's "today" line and the morning digest.
--   * food_favorites: favorites picked by search from the whole menu, for
--     items that aren't one of the admin's curated dishes.
--   * search_foods(): search everything served recently, one row per dish or
--     per ungrouped item.
--   * swipe_deck(): every curated dish with the caller's current swipe, so the
--     deck can keep going (re-rating) after the unrated dishes run out.
--   * digest_jobs(): also sends food favorites, skips hidden halls and reports
--     each dish's campus likes so the digest can pick one dish per meal.

alter table public.profiles add column hidden_halls uuid[] not null default '{}';
grant update (hidden_halls) on public.profiles to authenticated;

-- ── Favorites from search ────────────────────────────────────────────────────

create table public.food_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  food_id uuid not null references public.foods(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, food_id)
);
create index food_favorites_food_idx on public.food_favorites (food_id);
alter table public.food_favorites enable row level security;
create policy "own food favorites" on public.food_favorites for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, delete on public.food_favorites to authenticated;

-- Everything served in the last 120 days whose name matches. Curated dishes
-- come back once (as the dish); other items come back by themselves.
-- `liked` is the caller's current favorite state.
create or replace function public.search_foods(p_school text, p_query text)
returns table (
  dish_id uuid,
  food_id uuid,
  name text,
  category text,
  days_served integer,
  liked boolean
)
language sql stable security definer set search_path = public as $$
  with q as (
    select '%' || replace(replace(replace(lower(trim(p_query)), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat
  ),
  hits as (
    select f.id, f.name, f.category, f.dish_id, d.name as dish_name,
           (select count(distinct mi.date)::int from menu_items mi
             where mi.food_id = f.id and mi.date >= current_date - 120) as days
    from foods f
    join schools sc on sc.id = f.school_id and sc.slug = p_school
    left join dishes d on d.id = f.dish_id
    cross join q
    where length(trim(p_query)) >= 2
      and f.category <> 'topping'
      and (lower(f.name) like q.pat or lower(d.name) like q.pat)
  ),
  grouped as (
    select h.dish_id, null::uuid as food_id, min(h.dish_name) as name, min(h.category) as category,
           sum(h.days)::int as days
    from hits h where h.dish_id is not null group by h.dish_id
    union all
    select null, h.id, h.name, h.category, h.days from hits h where h.dish_id is null
  )
  select g.dish_id, g.food_id, g.name, g.category, g.days,
         case when g.dish_id is not null
              then exists (select 1 from dish_swipes ds where ds.user_id = auth.uid() and ds.dish_id = g.dish_id and ds.liked)
              else exists (select 1 from food_favorites ff where ff.user_id = auth.uid() and ff.food_id = g.food_id)
         end
  from grouped g
  where g.days > 0
  order by g.days desc, g.name
  limit 30
$$;
revoke execute on function public.search_foods(text, text) from public, anon;
grant execute on function public.search_foods(text, text) to authenticated;

-- ── Full swipe deck ──────────────────────────────────────────────────────────

-- Every dish served in the last 60 days, with a representative version that
-- fits the caller's diet, plus the caller's swipe (null = not swiped yet).
create or replace function public.swipe_deck(p_school text)
returns table (
  dish_id uuid,
  name text,
  category text,
  image_url text,
  image_credit jsonb,
  allergens text[],
  diet_tags text[],
  days_served integer,
  likes integer,
  my_liked boolean,
  swiped_at timestamptz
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
         (select count(*)::int from dish_swipes ds where ds.dish_id = d.id and ds.liked),
         mine.liked, mine.updated_at
  from dishes d
  join schools sc on sc.id = d.school_id and sc.slug = p_school
  cross join me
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
  left join dish_swipes mine on mine.user_id = auth.uid() and mine.dish_id = d.id
  where dd.days > 0
  order by dd.days desc, d.name
  limit 500
$$;
revoke execute on function public.swipe_deck(text) from public, anon;
grant execute on function public.swipe_deck(text) to authenticated;

-- ── Digest ───────────────────────────────────────────────────────────────────

-- Same contract as before; dishes: [{name, likes, where: [{hall, meals: [..]}]}].
create or replace function public.digest_jobs(p_date date, p_hour integer, p_user_id uuid default null)
returns table (user_id uuid, endpoint text, p256dh text, auth text, dishes jsonb)
language sql volatile security definer set search_path = public as $$
  with due as (
    select p.user_id, p.diet_prefs, p.hidden_allergens, p.hidden_halls
    from profiles p
    where p.notify_enabled
      and p.notify_hour = p_hour
      and p.last_digest_on is distinct from p_date
      and (p_user_id is null or p.user_id = p_user_id)
      and exists (select 1 from push_subscriptions s where s.user_id = p.user_id)
  ),
  -- Liked dishes (every version) and search favorites (that one item).
  faves as (
    select due.user_id, f.id as food_id, d.name as dish,
           (select count(*)::int from dish_swipes x where x.dish_id = d.id and x.liked) as likes
    from due
    join dish_swipes ds on ds.user_id = due.user_id and ds.liked
    join dishes d on d.id = ds.dish_id
    join foods f on f.dish_id = d.id
    union
    select due.user_id, f.id, f.name,
           (select count(*)::int from food_favorites x where x.food_id = f.id)
    from due
    join food_favorites ff on ff.user_id = due.user_id
    join foods f on f.id = ff.food_id
  ),
  served as (
    select distinct fv.user_id, fv.dish, fv.likes, h.short_name as hall, mi.meal
    from faves fv
    join due on due.user_id = fv.user_id
    join foods f on f.id = fv.food_id
    join menu_items mi on mi.food_id = f.id and mi.date = p_date
    join halls h on h.id = mi.hall_id
    where f.category <> 'topping'
      and f.diet_tags @> due.diet_prefs
      and not (f.allergens && due.hidden_allergens)
      and not (h.id = any (due.hidden_halls))
  ),
  per_hall as (
    select s.user_id, s.dish, max(s.likes) as likes, s.hall, jsonb_agg(distinct s.meal) as meals
    from served s group by s.user_id, s.dish, s.hall
  ),
  per_dish as (
    select ph.user_id, ph.dish, max(ph.likes) as likes,
           jsonb_agg(jsonb_build_object('hall', ph.hall, 'meals', ph.meals) order by ph.hall) as places
    from per_hall ph group by ph.user_id, ph.dish
  ),
  per_user as (
    select pd.user_id,
           jsonb_agg(jsonb_build_object('name', pd.dish, 'likes', pd.likes, 'where', pd.places) order by pd.dish) as dishes
    from per_dish pd group by pd.user_id
  ),
  marked as (
    update profiles p set last_digest_on = p_date
    from per_user pu
    where p.user_id = pu.user_id and p.last_digest_on is distinct from p_date
    returning p.user_id
  )
  select m.user_id, s.endpoint, s.p256dh, s.auth, pu.dishes
  from marked m
  join per_user pu on pu.user_id = m.user_id
  join push_subscriptions s on s.user_id = m.user_id
$$;
revoke execute on function public.digest_jobs(date, integer, uuid) from public, anon, authenticated;
grant execute on function public.digest_jobs(date, integer, uuid) to service_role;
