-- What the App Store asks of apps with user posts and accounts (guidelines 1.2
-- and 5.1.1(v)):
--   · users agree to the chat rules before they can post
--   · users can block an (anonymous) author, which hides all their posts for them
--   · admins can see reported posts and act on them
--   · users can delete their account from inside the app

-- ── Chat rules ───────────────────────────────────────────────────────────────

alter table public.profiles add column chat_terms_at timestamptz;
-- (Not in the column-level update grant; set only through accept_chat_terms().)

create or replace function public.accept_chat_terms() returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  v_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  update profiles set chat_terms_at = coalesce(chat_terms_at, now())
  where user_id = auth.uid()
  returning chat_terms_at into v_at;
  return v_at;
end $$;
revoke execute on function public.accept_chat_terms() from public, anon;
grant execute on function public.accept_chat_terms() to authenticated;

-- Same as before, plus the rules check.
create or replace function public.post_chat(p_body text) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g'));
  v_id bigint;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if (select chat_terms_at is null from profiles where user_id = v_uid) then
    raise exception 'agree to the chat rules first';
  end if;
  if (select chat_banned from profiles where user_id = v_uid) then
    raise exception 'posting is disabled for this account';
  end if;
  if char_length(v_body) = 0 then
    raise exception 'message is empty';
  end if;
  if char_length(v_body) > 280 then
    raise exception 'message is too long (280 characters max)';
  end if;
  if exists (select 1 from chat_messages where user_id = v_uid and created_at > now() - interval '10 seconds')
     or (select count(*) from chat_messages where user_id = v_uid and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'slow down — try again in a moment';
  end if;
  insert into chat_messages (user_id, body) values (v_uid, v_body) returning chat_messages.id into v_id;
  return v_id;
end $$;

-- ── Blocking ─────────────────────────────────────────────────────────────────

-- Who blocked whom. Never readable by clients: blocking works by post, so the
-- blocker never learns the author's id.
create table public.chat_blocks (
  user_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, blocked_id)
);
alter table public.chat_blocks enable row level security;

-- Block the author of a post: all their posts disappear from the caller's feed.
create or replace function public.block_chat_author(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_author uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  select user_id into v_author from chat_messages where id = p_id;
  if v_author is null or v_author = auth.uid() then
    return;
  end if;
  insert into chat_blocks (user_id, blocked_id) values (auth.uid(), v_author) on conflict do nothing;
end $$;
revoke execute on function public.block_chat_author(bigint) from public, anon;
grant execute on function public.block_chat_author(bigint) to authenticated;

create or replace function public.unblock_all_chat() returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_n integer;
begin
  delete from chat_blocks where user_id = auth.uid();
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.unblock_all_chat() from public, anon;
grant execute on function public.unblock_all_chat() to authenticated;

-- Same as before, minus authors the caller blocked.
create or replace function public.chat_feed(p_before bigint default null, p_limit integer default 50)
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
    and not exists (select 1 from chat_blocks b where b.user_id = auth.uid() and b.blocked_id = m.user_id)
  order by m.id desc
  limit least(greatest(p_limit, 1), 100);
end $$;

-- ── Admin: reported posts ────────────────────────────────────────────────────

-- Posts with at least one report, newest report first, including ones already
-- auto-hidden, so an admin can review them. remove_chat() acts on them.
create or replace function public.reported_chat()
returns table (id bigint, body text, reports integer, hidden boolean, created_at timestamptz, last_report_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not authorized';
  end if;
  return query
  select m.id, m.body, count(r.*)::int, m.hidden, m.created_at, max(r.created_at)
  from chat_messages m join chat_reports r on r.message_id = m.id
  group by m.id
  order by max(r.created_at) desc
  limit 200;
end $$;
revoke execute on function public.reported_chat() from public, anon;
grant execute on function public.reported_chat() to authenticated;

-- Same as before, plus: an admin removal also clears the post's reports, so it
-- leaves the reports queue (the post stays hidden).
create or replace function public.remove_chat(p_id bigint, p_ban boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_author uuid;
begin
  select user_id into v_author from chat_messages where id = p_id;
  if v_author is null then
    return;
  end if;
  if v_author = auth.uid() and not p_ban then
    delete from chat_messages where id = p_id;
  elsif public.is_admin() then
    update chat_messages set hidden = true where id = p_id;
    delete from chat_reports where message_id = p_id;
    if p_ban then
      update profiles set chat_banned = true where user_id = v_author;
    end if;
  else
    raise exception 'not authorized';
  end if;
end $$;

-- Admin: keep a reported post up (clears its reports and un-hides it).
create or replace function public.dismiss_chat_reports(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not authorized';
  end if;
  delete from chat_reports where message_id = p_id;
  update chat_messages set hidden = false where id = p_id;
end $$;
revoke execute on function public.dismiss_chat_reports(bigint) from public, anon;
grant execute on function public.dismiss_chat_reports(bigint) to authenticated;

-- ── Account deletion ─────────────────────────────────────────────────────────

-- Deletes the caller's auth user; every table keyed to auth.users cascades
-- (profile, swipes, check-ins, ratings, chat posts, likes, reports, blocks,
-- push subscriptions).
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
