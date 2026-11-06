-- Native iOS push for the morning digest.
--
-- The iOS app registers an Expo push token. It's stored in push_subscriptions
-- like a Web Push subscription (endpoint = the token, no Web Push keys), so
-- digest_jobs is unchanged; the cron worker sends rows whose endpoint is an
-- Expo token through Expo's push API instead of Web Push.
-- Turning it off is a plain delete of the caller's own row (existing RLS policy).

create or replace function public.save_expo_push_token(p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$' then
    raise exception 'invalid push token';
  end if;
  -- A token registered by another account (signed out, someone else signed in) moves to the caller.
  insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_token, '', '', 'ios-app')
  on conflict (endpoint) do update
    set user_id = excluded.user_id, user_agent = excluded.user_agent, created_at = now();
  update profiles set notify_enabled = true where user_id = auth.uid();
end $$;
revoke execute on function public.save_expo_push_token(text) from public, anon;
grant execute on function public.save_expo_push_token(text) to authenticated;
