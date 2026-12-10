begin;
set local lock_timeout = '5s';

create table private.leaderboard_browser_handoffs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  session_id uuid not null references auth.sessions(id) on delete cascade,
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  issued_at timestamptz not null,
  consumed_at timestamptz
);

alter table private.leaderboard_browser_handoffs enable row level security;
revoke all on private.leaderboard_browser_handoffs from public, anon, authenticated;

create function public.issue_leaderboard_browser_handoff(p_user_id uuid, p_session_id uuid, p_code_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  insert into private.leaderboard_browser_handoffs as handoff (user_id, session_id, code_hash, issued_at)
  select session.user_id, session.id, p_code_hash, statement_timestamp()
  from auth.sessions as session
  where session.id = p_session_id and session.user_id = p_user_id
    and session.oauth_client_id is null
    and not exists (
      select 1 from auth.mfa_factors as factor where factor.user_id = session.user_id and factor.status = 'verified'
    )
    and (session.not_after is null or session.not_after > statement_timestamp())
  on conflict (user_id) do update
  set session_id = excluded.session_id,
      code_hash = excluded.code_hash,
      issued_at = excluded.issued_at,
      consumed_at = null
  where handoff.issued_at <= statement_timestamp() - interval '3 seconds';
  return found;
end;
$$;

create function public.consume_leaderboard_browser_handoff(p_code_hash text)
returns uuid language sql security definer set search_path = '' as $$
  update private.leaderboard_browser_handoffs as handoff
  set consumed_at = statement_timestamp()
  from auth.sessions as session
  where handoff.code_hash = p_code_hash and handoff.consumed_at is null
    and handoff.issued_at > statement_timestamp() - interval '60 seconds'
    and session.id = handoff.session_id and session.user_id = handoff.user_id
    and session.oauth_client_id is null
    and not exists (
      select 1 from auth.mfa_factors as factor where factor.user_id = session.user_id and factor.status = 'verified'
    )
    and (session.not_after is null or session.not_after > statement_timestamp())
  returning handoff.user_id;
$$;

revoke all on function public.issue_leaderboard_browser_handoff(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.consume_leaderboard_browser_handoff(text) from public, anon, authenticated;
grant execute on function public.issue_leaderboard_browser_handoff(uuid, uuid, text) to service_role;
grant execute on function public.consume_leaderboard_browser_handoff(text) to service_role;

commit;
