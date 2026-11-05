-- Likes on anonymous chat posts. Counts are public in the feed; who liked what
-- is never exposed (RLS with no policies, like chat_messages).

create table public.chat_likes (
  message_id bigint not null references public.chat_messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
alter table public.chat_likes enable row level security;

-- Return type changes, so drop and recreate.
drop function public.chat_feed(bigint, integer);
create function public.chat_feed(p_before bigint default null, p_limit integer default 50)
returns table (id bigint, body text, level integer, created_at timestamptz, mine boolean, likes integer, liked boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  return query
  select m.id, m.body, level_for_xp(user_xp(m.user_id)), m.created_at, m.user_id = auth.uid(),
         (select count(*)::int from chat_likes l where l.message_id = m.id),
         exists (select 1 from chat_likes l where l.message_id = m.id and l.user_id = auth.uid())
  from chat_messages m
  where not m.hidden
    and (p_before is null or m.id < p_before)
    and not exists (select 1 from chat_reports r where r.message_id = m.id and r.user_id = auth.uid())
  order by m.id desc
  limit least(greatest(p_limit, 1), 100);
end $$;
revoke execute on function public.chat_feed(bigint, integer) from public, anon;
grant execute on function public.chat_feed(bigint, integer) to authenticated;

-- Like or unlike; returns whether the caller now likes it.
create or replace function public.like_chat(p_id bigint, p_liked boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if p_liked then
    insert into chat_likes (message_id, user_id)
    select p_id, auth.uid() where exists (select 1 from chat_messages where id = p_id and not hidden)
    on conflict do nothing;
  else
    delete from chat_likes where message_id = p_id and user_id = auth.uid();
  end if;
  return exists (select 1 from chat_likes where message_id = p_id and user_id = auth.uid());
end $$;
revoke execute on function public.like_chat(bigint, boolean) from public, anon;
grant execute on function public.like_chat(bigint, boolean) to authenticated;
