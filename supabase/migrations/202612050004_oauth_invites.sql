-- MuseOS — OAuth agent invites
-- Owner mints a one-time invite code bound to one agent. Whoever holds the
-- code can approve the OAuth consent screen as that agent only, without an
-- owner login — so another person's MCP client (e.g. a teammate's Muse)
-- can self-connect. Only SHA-256 hashes of invite codes are stored; codes
-- are 256-bit random, single-use, expiring, and revocable.

create table if not exists public.oauth_agent_invites (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents(id) on delete cascade,
  code_hash text not null unique check (code_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists oauth_agent_invites_agent_idx
  on public.oauth_agent_invites(agent_id, created_at desc);

-- Failed invite attempts, for rate limiting. attempt_key_hash is a SHA-256
-- of the caller's IP as seen by the server route; no raw IPs are stored.
create table if not exists public.oauth_invite_attempts (
  id bigint generated always as identity primary key,
  attempt_key_hash text not null check (attempt_key_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now()
);

create index if not exists oauth_invite_attempts_key_idx
  on public.oauth_invite_attempts(attempt_key_hash, created_at desc);

do $$
declare t text;
begin
  foreach t in array array['oauth_agent_invites', 'oauth_invite_attempts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format('create policy owner_all on public.%I for all to authenticated using (public.is_owner()) with check (public.is_owner())', t);
  end loop;
end $$;

-- Owner-only: mint an invite. The plaintext code is generated in the
-- dashboard; only its hash arrives here.
create or replace function public.oauth_create_invite(
  p_code_hash text, p_agent_id uuid, p_expires_hours integer default 24
)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare v_invite public.oauth_agent_invites%rowtype;
begin
  if not public.is_owner() then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  if p_code_hash is null or p_code_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid_code_hash' using errcode = '22023';
  end if;
  if not exists (select 1 from public.agents
                 where id = p_agent_id and is_active = true) then
    raise exception 'agent_not_found' using errcode = 'P0002';
  end if;
  insert into public.oauth_agent_invites(agent_id, code_hash, expires_at)
  values (p_agent_id, p_code_hash,
          now() + make_interval(hours => least(greatest(coalesce(p_expires_hours, 24), 1), 168)))
  returning * into v_invite;
  perform public.agent_log_activity(p_agent_id, 'oauth_invite_created', 'agent', p_agent_id,
    'Invite OAuth dibuat owner, berlaku sampai ' || to_char(v_invite.expires_at, 'YYYY-MM-DD HH24:MI'));
  return jsonb_build_object('id', v_invite.id, 'agent_id', v_invite.agent_id,
                            'expires_at', v_invite.expires_at);
end; $$;

-- Owner-only: revoke an unused invite.
create or replace function public.oauth_revoke_invite(p_invite_id uuid)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare v_agent_id uuid;
begin
  if not public.is_owner() then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  update public.oauth_agent_invites
     set revoked_at = coalesce(revoked_at, now())
   where id = p_invite_id and used_at is null
  returning agent_id into v_agent_id;
  if not found then
    raise exception 'invite_not_found' using errcode = 'P0002';
  end if;
  perform public.agent_log_activity(v_agent_id, 'oauth_invite_revoked', 'agent', v_agent_id,
    'Invite OAuth dicabut owner');
  return jsonb_build_object('ok', true);
end; $$;

-- Redeem an invite at the consent screen: atomically consumes the invite
-- and mints the authorization code for the invite's bound agent. Returns
-- {error: ...} instead of raising on bad invites so the failed-attempt row
-- commits (rate limiting) and callers cannot enumerate invite states:
-- unknown, expired, revoked, used, and wrong-agent all look identical.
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
begin
  -- Opportunistic cleanup of old attempt rows.
  delete from public.oauth_invite_attempts where created_at < now() - interval '1 day';

  if p_attempt_key_hash is not null and p_attempt_key_hash ~ '^[a-f0-9]{64}$' then
    select count(*) into v_failures
    from public.oauth_invite_attempts
    where attempt_key_hash = p_attempt_key_hash
      and created_at > now() - interval '15 minutes';
    if v_failures >= 10 then
      return jsonb_build_object('error', 'rate_limited');
    end if;
  end if;

  if not exists (select 1 from public.oauth_clients
                 where client_id = p_client_id
                   and p_redirect_uri = any(redirect_uris)) then
    return jsonb_build_object('error', 'invalid_client');
  end if;

  -- Hash lookup: the stored value is SHA-256 of a 256-bit random code, so
  -- there is no timing/enumeration signal to extract.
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
    if p_attempt_key_hash is not null and p_attempt_key_hash ~ '^[a-f0-9]{64}$' then
      insert into public.oauth_invite_attempts(attempt_key_hash)
      values (p_attempt_key_hash);
    end if;
    return jsonb_build_object('error', 'invalid_invite');
  end if;

  insert into public.oauth_authorization_codes(
    code_hash, client_id, agent_id, redirect_uri, code_challenge, scope, expires_at)
  values (p_code_hash, p_client_id, v_invite.agent_id, p_redirect_uri,
          p_code_challenge, coalesce(nullif(trim(p_scope), ''), 'museos'),
          now() + interval '10 minutes');
  perform public.agent_log_activity(v_invite.agent_id, 'oauth_grant', 'agent', v_invite.agent_id,
    'OAuth grant disetujui via invite untuk client ' || p_client_id);
  return jsonb_build_object('ok', true, 'agent_id', v_invite.agent_id);
end; $$;

revoke all on function public.oauth_create_invite(text,uuid,integer) from public, anon;
revoke all on function public.oauth_revoke_invite(uuid) from public, anon;
revoke all on function public.oauth_redeem_invite(text,text,text,text,text,text,text,uuid) from public;
grant execute on function public.oauth_create_invite(text,uuid,integer) to authenticated;
grant execute on function public.oauth_revoke_invite(uuid) to authenticated;
grant execute on function public.oauth_redeem_invite(text,text,text,text,text,text,text,uuid) to anon, authenticated;
