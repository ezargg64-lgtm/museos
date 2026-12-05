-- MuseOS — OAuth invite hardening (agy review follow-up)
-- Require a rate-limit key, add a global failure cap so rotating keys
-- cannot bypass throttling entirely, pin scope, index attempt cleanup.

create index if not exists oauth_invite_attempts_created_idx
  on public.oauth_invite_attempts(created_at);

create or replace function public.oauth_redeem_invite(
  p_invite_code text, p_code_hash text, p_client_id text,
  p_redirect_uri text, p_code_challenge text, p_scope text default 'museos',
  p_attempt_key_hash text default null, p_expected_agent_id uuid default null
)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_invite public.oauth_agent_invites%rowtype;
  v_failures integer;
  v_global_failures integer;
begin
  delete from public.oauth_invite_attempts where created_at < now() - interval '1 day';

  if p_attempt_key_hash is null or p_attempt_key_hash !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('error', 'rate_limited');
  end if;

  select count(*) into v_failures
  from public.oauth_invite_attempts
  where attempt_key_hash = p_attempt_key_hash
    and created_at > now() - interval '15 minutes';
  if v_failures >= 10 then
    return jsonb_build_object('error', 'rate_limited');
  end if;

  -- Global cap: even with rotating attempt keys, total failed guesses are
  -- bounded. Invite codes are 256-bit random; this is defense in depth.
  select count(*) into v_global_failures
  from public.oauth_invite_attempts
  where created_at > now() - interval '15 minutes';
  if v_global_failures >= 100 then
    return jsonb_build_object('error', 'rate_limited');
  end if;

  if not exists (select 1 from public.oauth_clients
                 where client_id = p_client_id
                   and p_redirect_uri = any(redirect_uris)) then
    return jsonb_build_object('error', 'invalid_client');
  end if;

  update public.oauth_agent_invites i
     set used_at = now()
   where i.code_hash = encode(extensions.digest(coalesce(p_invite_code, ''), 'sha256'), 'hex')
     and i.used_at is null
     and i.revoked_at is null
     and i.expires_at > now()
     and (p_expected_agent_id is null or i.agent_id = p_expected_agent_id)
     and exists (select 1 from public.agents a
                 where a.id = i.agent_id and a.is_active = true)
  returning i.* into v_invite;

  if not found then
    insert into public.oauth_invite_attempts(attempt_key_hash)
    values (p_attempt_key_hash);
    return jsonb_build_object('error', 'invalid_invite');
  end if;

  insert into public.oauth_authorization_codes(
    code_hash, client_id, agent_id, redirect_uri, code_challenge, scope, expires_at)
  values (p_code_hash, p_client_id, v_invite.agent_id, p_redirect_uri,
          p_code_challenge, 'museos',
          now() + interval '10 minutes');
  perform public.agent_log_activity(v_invite.agent_id, 'oauth_grant', 'agent', v_invite.agent_id,
    'OAuth grant disetujui via invite untuk client ' || p_client_id);
  return jsonb_build_object('ok', true, 'agent_id', v_invite.agent_id);
end; $$;

revoke all on function public.oauth_redeem_invite(text,text,text,text,text,text,text,uuid) from public;
grant execute on function public.oauth_redeem_invite(text,text,text,text,text,text,text,uuid) to anon, authenticated;
