-- Signature dishes: the few favorites a student would actually walk to a hall for.
--
-- A like (♥) says "I'd eat this". A signature (★) says "tell me when it's on":
-- the morning digest now names signature dishes only, so liking fries or hash
-- browns no longer triggers a push. A signature is always also a like.
--
--   * dish_swipes.signature / food_favorites.signature (default off).
--   * digest_jobs(): same contract, but only signature dishes count.

alter table public.dish_swipes add column signature boolean not null default false;
alter table public.dish_swipes add constraint dish_swipes_signature_is_liked check (liked or not signature);

alter table public.food_favorites add column signature boolean not null default false;
-- Starring is an upsert, and PostgREST's upsert sets every column it was sent, so the
-- key columns need update too. RLS ("own food favorites") keeps rows the caller's own.
grant update (user_id, food_id, signature) on public.food_favorites to authenticated;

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
  -- Signature dishes (every version) and signature search favorites (that one item).
  faves as (
    select due.user_id, f.id as food_id, d.name as dish,
           (select count(*)::int from dish_swipes x where x.dish_id = d.id and x.liked) as likes
    from due
    join dish_swipes ds on ds.user_id = due.user_id and ds.liked and ds.signature
    join dishes d on d.id = ds.dish_id
    join foods f on f.dish_id = d.id
    union
    select due.user_id, f.id, f.name,
           (select count(*)::int from food_favorites x where x.food_id = f.id)
    from due
    join food_favorites ff on ff.user_id = due.user_id and ff.signature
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
