begin;

do $$
declare
  account_id uuid := gen_random_uuid();
  native_session_id uuid := gen_random_uuid();
  recovery_hash text := repeat('a', 56);
  fingerprint text := encode(sha256(convert_to(recovery_hash, 'UTF8')), 'hex');
  retry_code text := repeat('c', 64);
begin
  insert into auth.users(id, email) values (account_id, account_id::text || '@handoff-test.invalid');
  insert into auth.sessions(id, user_id) values (native_session_id, account_id);
  assert public.issue_leaderboard_browser_handoff(account_id, native_session_id, repeat('b', 64));
  assert public.get_leaderboard_browser_sign_in_state(account_id) = 'ready';

  -- A recovery token blocks handoff unless the function can prove it created the token.
  update auth.users set recovery_token = recovery_hash, recovery_sent_at = now() where id = account_id;
  insert into auth.one_time_tokens(id, user_id, token_type, token_hash, relates_to)
    values (gen_random_uuid(), account_id, 'recovery_token', recovery_hash, account_id::text || '@handoff-test.invalid');
  assert public.get_leaderboard_browser_sign_in_state(account_id) = 'blocked';
  assert not public.remember_leaderboard_browser_sign_in(account_id, repeat('f', 64));
  assert public.remember_leaderboard_browser_sign_in(account_id, fingerprint);

  -- A second grant can replace the app's unused token after the browser loses the response.
  update private.leaderboard_browser_handoffs set issued_at = now() - interval '4 seconds' where user_id = account_id;
  assert public.issue_leaderboard_browser_handoff(account_id, native_session_id, retry_code);
  assert public.consume_leaderboard_browser_handoff(retry_code) = account_id;
  assert public.consume_leaderboard_browser_handoff(retry_code) is null;
  assert public.get_leaderboard_browser_sign_in_state(account_id) = 'ready';

  -- A separate email-change token still blocks the handoff even if we own the recovery slot.
  update auth.users set email_change_token_new = repeat('d', 56), email_change_sent_at = now() where id = account_id;
  assert public.get_leaderboard_browser_sign_in_state(account_id) = 'blocked';
  insert into auth.one_time_tokens(id, user_id, token_type, token_hash, relates_to, expires_at)
    values (gen_random_uuid(), account_id, 'email_change_token_new', repeat('d', 56), 'changed@handoff-test.invalid', now() - interval '1 minute');
  assert public.get_leaderboard_browser_sign_in_state(account_id) = 'ready';

  update auth.users set recovery_token = repeat('e', 56) where id = account_id;
  update auth.one_time_tokens set token_hash = repeat('e', 56) where user_id = account_id and token_type = 'recovery_token';
  assert public.get_leaderboard_browser_sign_in_state(account_id) = 'blocked';

  assert not has_function_privilege('authenticated', 'public.remember_leaderboard_browser_sign_in(uuid,text)', 'execute');
  assert not has_function_privilege('anon', 'public.get_leaderboard_browser_sign_in_state(uuid)', 'execute');
end;
$$;

rollback;
