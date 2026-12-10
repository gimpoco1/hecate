begin;
set local lock_timeout = '5s';

-- Recognize links created by the handoff without storing a sign-in credential.
alter table private.leaderboard_browser_handoffs
  add column sign_in_token_fingerprint text;

create function public.get_leaderboard_browser_sign_in_state(p_user_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  with account as (
    select u.recovery_token, u.recovery_sent_at, u.confirmation_token, u.confirmation_sent_at,
      u.email_change_token_current, u.email_change_token_new, u.email_change_sent_at,
      u.phone_change_token, u.phone_change_sent_at, u.reauthentication_token,
      u.reauthentication_sent_at, h.sign_in_token_fingerprint
    from auth.users as u
    join private.leaderboard_browser_handoffs as h on h.user_id = u.id
    where u.id = p_user_id
  ),
  stored_tokens as (
    select t.token_type::text as kind, t.token_hash,
      coalesce(t.expires_at, (t.created_at at time zone 'UTC') + interval '24 hours') as expires_at
    from auth.one_time_tokens as t
    where t.user_id = p_user_id
  ),
  active_tokens as (
    select kind, token_hash
    from stored_tokens
    where expires_at > statement_timestamp()
    union all
    select legacy.kind, legacy.token_hash
    from account as u
    cross join lateral (values
      ('recovery_token', u.recovery_token, u.recovery_sent_at),
      ('confirmation_token', u.confirmation_token, u.confirmation_sent_at),
      ('email_change_token_current', u.email_change_token_current, u.email_change_sent_at),
      ('email_change_token_new', u.email_change_token_new, u.email_change_sent_at),
      ('phone_change_token', u.phone_change_token, u.phone_change_sent_at),
      ('reauthentication_token', u.reauthentication_token, u.reauthentication_sent_at)
    ) as legacy(kind, token_hash, sent_at)
    where legacy.token_hash <> ''
      and legacy.sent_at > statement_timestamp() - interval '24 hours'
      and not exists (select 1 from stored_tokens as t where t.kind = legacy.kind)
  )
  select case
    when not exists (select 1 from account) then 'unavailable'
    when exists (
      select 1
      from active_tokens as t cross join account as u
      where (t.kind = 'recovery_token' and t.token_hash = u.recovery_token
        and encode(sha256(convert_to(t.token_hash, 'UTF8')), 'hex') = u.sign_in_token_fingerprint) is not true
    ) then 'blocked'
    else 'ready'
  end;
$$;

create function public.remember_leaderboard_browser_sign_in(p_user_id uuid, p_token_fingerprint text)
returns boolean language sql security definer set search_path = '' as $$
  with saved as (
    update private.leaderboard_browser_handoffs as h
    set sign_in_token_fingerprint = p_token_fingerprint
    from auth.users as u
    where h.user_id = p_user_id and u.id = h.user_id
      and u.recovery_token <> ''
      and encode(sha256(convert_to(u.recovery_token, 'UTF8')), 'hex') = p_token_fingerprint
    returning 1
  )
  select exists (select 1 from saved);
$$;

revoke all on function public.get_leaderboard_browser_sign_in_state(uuid) from public, anon, authenticated;
revoke all on function public.remember_leaderboard_browser_sign_in(uuid, text) from public, anon, authenticated;
grant execute on function public.get_leaderboard_browser_sign_in_state(uuid) to service_role;
grant execute on function public.remember_leaderboard_browser_sign_in(uuid, text) to service_role;

commit;
