-- Replace the yes/no "is_main" classifier with categories.
--   entree | side | plain_side | dessert | drink | topping
-- category_auto     = rule-based first guess (packages/shared/src/classify.ts), set on first sighting
-- category_override = human decision (admin queue / data/umd-category-overrides.json); wins
-- Foods with no override are the admin review queue.

alter table public.foods
  add column category_auto text
    check (category_auto in ('entree', 'side', 'plain_side', 'dessert', 'drink', 'topping')),
  add column category_override text
    check (category_override in ('entree', 'side', 'plain_side', 'dessert', 'drink', 'topping'));

update public.foods
set category_auto = case when coalesce(main_override, is_main) then 'entree' else 'topping' end;

drop index if exists public.foods_school_main_idx;
alter table public.foods
  drop column is_main_effective,
  drop column main_override,
  drop column is_main;

alter table public.foods
  add column category text
    generated always as (coalesce(category_override, category_auto, 'topping')) stored,
  add column is_swipeable boolean
    generated always as (coalesce(category_override, category_auto, 'topping') in ('entree', 'side', 'dessert', 'drink')) stored;

create index foods_swipeable_idx on public.foods (school_id) where is_swipeable;
create index foods_review_queue_idx on public.foods (school_id, first_seen desc) where category_override is null;

-- ── ingest_menu: items now carry `category` instead of `is_main` ─────────────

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
    category text, allergens text[], diet_tags text[]
  )
  where key is not null and key <> '';

  insert into foods (school_id, key, name, source_rec_nums, category_auto, allergens, diet_tags, first_seen, last_seen)
  select v_school, f.key, f.name, a.recs, a.category,
         coalesce(f.allergens, '{}'), coalesce(f.diet_tags, '{}'), p_date, p_date
  from (select distinct on (key) key, name, allergens, diet_tags from _src order by key) f
  join (
    select key,
           coalesce(array_agg(distinct rec_num) filter (where rec_num is not null), '{}') as recs,
           mode() within group (order by category) as category
    from _src group by key
  ) a using (key)
  on conflict (school_id, key) do update set
    source_rec_nums = (select coalesce(array_agg(distinct r), '{}')
                       from unnest(foods.source_rec_nums || excluded.source_rec_nums) r),
    -- First sighting wins; humans fix it via category_override.
    category_auto = coalesce(foods.category_auto, excluded.category_auto),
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

-- ── Admin: set one food's category (review queue) ────────────────────────────

drop function if exists public.set_main_override(uuid, boolean);

create or replace function public.set_food_category(p_food_id uuid, p_category text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not authorized';
  end if;
  update foods set category_override = p_category where id = p_food_id;
end $$;

revoke execute on function public.set_food_category(uuid, text) from public, anon;
grant execute on function public.set_food_category(uuid, text) to authenticated;

-- ── Service: bulk-apply reviewed categories ──────────────────────────────────
-- p_rows: [{key, category_auto, category_override}]

create or replace function public.bulk_set_categories(p_school text, p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  update foods f
  set category_auto = coalesce(r.category_auto, f.category_auto),
      category_override = r.category_override
  from jsonb_to_recordset(p_rows) as r(key text, category_auto text, category_override text),
       schools s
  where s.slug = p_school and f.school_id = s.id and f.key = r.key;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

revoke execute on function public.bulk_set_categories(text, jsonb) from public, anon, authenticated;
grant execute on function public.bulk_set_categories(text, jsonb) to service_role;
