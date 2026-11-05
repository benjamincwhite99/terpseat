-- Post-meal ratings: after checking in, a user can give each dish they had a
-- thumbs up or down. A rating belongs to the check-in, so undoing the check-in
-- removes it, and editing the check-in drops ratings for dishes no longer in it
-- or for the old hall.
--
-- Replaces meal_ratings (1–5 stars per menu item), which never had a UI or rows.

drop table if exists public.meal_ratings;

create table public.dish_ratings (
  checkin_id bigint not null references public.checkins(id) on delete cascade,
  dish_id uuid not null references public.dishes(id) on delete cascade,
  -- Copied from the check-in so the daily totals don't need a join.
  hall_id uuid not null references public.halls(id) on delete cascade,
  date date not null,
  meal text not null,
  liked boolean not null,
  created_at timestamptz not null default now(),
  primary key (checkin_id, dish_id)
);
create index dish_ratings_day_idx on public.dish_ratings (date, hall_id, meal);

alter table public.dish_ratings enable row level security;
-- Users read their own ratings (embedded under their check-ins); writes go through rate_dish().
create policy "read own ratings" on public.dish_ratings for select
  using (exists (select 1 from checkins c where c.id = checkin_id and c.user_id = auth.uid()));

-- Rate a dish from today's check-in for p_meal. p_liked null clears the rating.
create or replace function public.rate_dish(p_meal text, p_dish_id uuid, p_liked boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_checkin checkins;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  select * into v_checkin from checkins
  where user_id = auth.uid() and date = campus_today() and meal = p_meal;
  if v_checkin.id is null or not p_dish_id = any(v_checkin.dish_ids) then
    raise exception 'check in with that dish first';
  end if;
  if p_liked is null then
    delete from dish_ratings where checkin_id = v_checkin.id and dish_id = p_dish_id;
  else
    insert into dish_ratings (checkin_id, dish_id, hall_id, date, meal, liked)
    values (v_checkin.id, p_dish_id, v_checkin.hall_id, v_checkin.date, v_checkin.meal, p_liked)
    on conflict (checkin_id, dish_id) do update set liked = excluded.liked, created_at = now();
  end if;
end $$;
revoke execute on function public.rate_dish(text, uuid, boolean) from public, anon;
grant execute on function public.rate_dish(text, uuid, boolean) to authenticated;

-- Same as before, plus: drop ratings that no longer match the edited check-in.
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
  delete from dish_ratings
  where checkin_id = v_row.id and (hall_id <> v_row.hall_id or not dish_id = any(v_row.dish_ids));
  return v_row;
end $$;

-- Today's totals per hall, meal and dish. Counts only, never who rated.
create or replace function public.dish_ratings_for_day(p_date date)
returns table (hall_id uuid, meal text, dish_id uuid, ups integer, downs integer)
language sql stable security definer set search_path = public as $$
  select hall_id, meal, dish_id,
         count(*) filter (where liked)::int as ups,
         count(*) filter (where not liked)::int as downs
  from dish_ratings
  where date = p_date
  group by hall_id, meal, dish_id
$$;
grant execute on function public.dish_ratings_for_day(date) to anon, authenticated;
