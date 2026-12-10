begin;
set local lock_timeout = '5s';

create function public.preview_leaderboard_browser_handoff(p_code_hash text)
returns uuid language sql stable security definer set search_path = '' as $$
  select handoff.user_id
  from private.leaderboard_browser_handoffs as handoff
  join auth.sessions as session on session.id = handoff.session_id and session.user_id = handoff.user_id
  where handoff.code_hash = p_code_hash and handoff.consumed_at is null
    and handoff.issued_at > statement_timestamp() - interval '60 seconds'
    and session.oauth_client_id is null
    and (session.not_after is null or session.not_after > statement_timestamp())
    and not exists (
      select 1 from auth.mfa_factors as factor where factor.user_id = session.user_id and factor.status = 'verified'
    );
$$;

-- Supabase Auth shares this token slot between magic links and password resets.
-- For tokens without a stored expiration, use the maximum supported lifetime.
create function public.has_active_leaderboard_browser_recovery_link(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from auth.users as account
    left join auth.one_time_tokens as token
      on token.user_id = account.id and token.token_type = 'recovery_token'
    where account.id = p_user_id
      and (
        coalesce(token.expires_at, token.created_at + interval '24 hours') > statement_timestamp()
        or (
          token.id is null and account.recovery_token <> ''
          and account.recovery_sent_at > statement_timestamp() - interval '24 hours'
        )
      )
  );
$$;

revoke all on function public.preview_leaderboard_browser_handoff(text) from public, anon, authenticated;
revoke all on function public.has_active_leaderboard_browser_recovery_link(uuid) from public, anon, authenticated;
grant execute on function public.preview_leaderboard_browser_handoff(text) to service_role;
grant execute on function public.has_active_leaderboard_browser_recovery_link(uuid) to service_role;

commit;
