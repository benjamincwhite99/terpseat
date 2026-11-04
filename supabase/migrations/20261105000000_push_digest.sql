-- Morning push digest.
--
-- Each morning hour (5–12 local) the cron worker calls digest_jobs(today, hour).
-- It returns one row per push subscription for users who:
--   * have notifications on and picked this hour,
--   * haven't been sent today's digest yet,
--   * have at least one liked dish on today's menu (respecting diet/allergen prefs).
-- Returned users are marked with last_digest_on = today in the same statement,
-- so retries, manual runs and the duplicate DST cron never double-send.

alter table public.profiles add column last_digest_on date;

-- Save this browser's push subscription for the caller. If the endpoint was
-- registered by another account (shared device), it moves to the caller.
create or replace function public.save_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000
     or length(p_p256dh) > 200 or length(p_auth) > 100 then
    raise exception 'invalid subscription';
  end if;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        user_agent = excluded.user_agent,
        created_at = now();
  update profiles set notify_enabled = true where user_id = auth.uid();
end $$;
revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

-- Service only. dishes: [{name, where: [{hall, meals: [..]}]}]
-- p_user_id limits a run to one user (manual test sends).
create or replace function public.digest_jobs(p_date date, p_hour integer, p_user_id uuid default null)
returns table (user_id uuid, endpoint text, p256dh text, auth text, dishes jsonb)
language sql volatile security definer set search_path = public as $$
  with due as (
    select p.user_id, p.diet_prefs, p.hidden_allergens
    from profiles p
    where p.notify_enabled
      and p.notify_hour = p_hour
      and p.last_digest_on is distinct from p_date
      and (p_user_id is null or p.user_id = p_user_id)
      and exists (select 1 from push_subscriptions s where s.user_id = p.user_id)
  ),
  served as (
    select distinct due.user_id, d.name as dish, h.short_name as hall, mi.meal
    from due
    join dish_swipes ds on ds.user_id = due.user_id and ds.liked
    join dishes d on d.id = ds.dish_id
    join foods f on f.dish_id = d.id
    join menu_items mi on mi.food_id = f.id and mi.date = p_date
    join halls h on h.id = mi.hall_id
    where f.category <> 'topping'
      and f.diet_tags @> due.diet_prefs
      and not (f.allergens && due.hidden_allergens)
  ),
  per_hall as (
    select s.user_id, s.dish, s.hall, jsonb_agg(s.meal) as meals
    from served s group by s.user_id, s.dish, s.hall
  ),
  per_dish as (
    select ph.user_id, ph.dish,
           jsonb_agg(jsonb_build_object('hall', ph.hall, 'meals', ph.meals) order by ph.hall) as places
    from per_hall ph group by ph.user_id, ph.dish
  ),
  per_user as (
    select pd.user_id,
           jsonb_agg(jsonb_build_object('name', pd.dish, 'where', pd.places) order by pd.dish) as dishes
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
