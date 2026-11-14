-- Dining hall busyness from the official UMD app (app.umd.edu), written by the cron worker.
--   hall_busyness        latest live level per hall (UMD gives levels, not percentages)
--   hall_busy_averages   UMD's average % capacity per hall, weekday and hour (typical semester usage)
-- The app shows the typical % for right now next to the live level. Public read, service-role write.

create table public.hall_busyness (
  hall_id uuid primary key references public.halls (id) on delete cascade,
  level smallint not null check (level between 1 and 3),
  label text not null,
  -- "6:05 PM to 6:30 PM": the stretch UMD's reading covers.
  window_label text,
  observed_at timestamptz not null default now()
);

create table public.hall_busy_averages (
  hall_id uuid not null references public.halls (id) on delete cascade,
  dow smallint not null check (dow between 0 and 6), -- 0 = Sunday
  hour smallint not null check (hour between 0 and 23),
  pct smallint not null check (pct between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (hall_id, dow, hour)
);

alter table public.hall_busyness enable row level security;
alter table public.hall_busy_averages enable row level security;
create policy "busyness is public" on public.hall_busyness for select using (true);
create policy "busyness is public" on public.hall_busy_averages for select using (true);
