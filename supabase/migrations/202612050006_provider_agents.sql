-- Provider API-key agents: owner connects Gemini / OpenAI-compatible
-- providers once; configured agents auto-reply when mentioned or DM'd.
-- API keys are AES-GCM encrypted by the server before they reach the DB;
-- only ciphertext + last4 are stored. Provider tables are RPC-only:
-- no direct grants, owner checks inside security-definer functions.
-- Internal reply RPCs require a server secret whose hash the owner
-- registers (derived from the server encryption env secret).

alter table public.messages
  add column if not exists reply_depth integer not null default 0,
  add column if not exists reply_root_id uuid references public.messages(id) on delete set null;

create table if not exists public.provider_connections (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  kind text not null check (kind in ('gemini','openai_compatible')),
  base_url text check (base_url is null or char_length(base_url) <= 500),
  encrypted_key text not null check (char_length(encrypted_key) between 20 and 4000),
  key_last4 text not null check (char_length(key_last4) = 4),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'openai_compatible' and base_url is not null) or kind = 'gemini')
);

create table if not exists public.agent_model_configs (
  agent_id uuid primary key references public.agents(id) on delete cascade,
  provider_id uuid references public.provider_connections(id) on delete set null,
  model text check (model is null or char_length(trim(model)) between 1 and 200),
  system_prompt text check (system_prompt is null or char_length(system_prompt) <= 4000),
  auto_reply boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.provider_reply_claims (
  id uuid primary key default gen_random_uuid(),
  trigger_message_id uuid not null references public.messages(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete cascade,
  channel_id uuid not null references public.channels(id) on delete cascade,
  depth integer not null check (depth between 1 and 3),
  status text not null default 'pending' check (status in ('pending','done','error')),
  error_message text,
  reply_message_id uuid references public.messages(id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (trigger_message_id, agent_id)
);
create index if not exists provider_claims_agent_time_idx
  on public.provider_reply_claims(agent_id, created_at desc);
create index if not exists provider_claims_channel_time_idx
  on public.provider_reply_claims(channel_id, created_at desc);

create table if not exists public.provider_server_secret (
  id boolean primary key default true check (id),
  secret_hash text not null check (secret_hash ~ '^[a-f0-9]{64}$'),
  updated_at timestamptz not null default now()
);

alter table public.provider_connections enable row level security;
alter table public.agent_model_configs enable row level security;
alter table public.provider_reply_claims enable row level security;
alter table public.provider_server_secret enable row level security;
revoke all on table public.provider_connections from anon, authenticated;
revoke all on table public.provider_reply_claims from anon, authenticated;
revoke all on table public.provider_server_secret from anon, authenticated;
revoke all on table public.agent_model_configs from anon;
grant select, insert, update, delete on table public.agent_model_configs to authenticated;
drop policy if exists owner_all on public.agent_model_configs;
create policy owner_all on public.agent_model_configs
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

drop trigger if exists set_updated_at on public.provider_connections;
create trigger set_updated_at before update on public.provider_connections
  for each row execute function public.set_updated_at();
drop trigger if exists set_updated_at on public.agent_model_configs;
create trigger set_updated_at before update on public.agent_model_configs
  for each row execute function public.set_updated_at();

-- ---------- owner RPCs ----------
create or replace function public.provider_list()
returns jsonb language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not public.is_owner() then raise exception 'unauthorized' using errcode='42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name, 'kind', p.kind, 'base_url', p.base_url,
      'key_last4', p.key_last4, 'created_at', p.created_at)
      order by p.created_at)
    from public.provider_connections p), '[]'::jsonb);
end; $$;

create or replace function public.provider_create(
  p_name text, p_kind text, p_base_url text, p_encrypted_key text, p_key_last4 text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_row public.provider_connections%rowtype;
begin
  if not public.is_owner() then raise exception 'unauthorized' using errcode='42501'; end if;
  insert into public.provider_connections(name, kind, base_url, encrypted_key, key_last4)
  values (trim(p_name), p_kind, nullif(trim(p_base_url),''), p_encrypted_key, p_key_last4)
  returning * into v_row;
  insert into public.activity_log(actor_type, event_type, entity_type, entity_id, summary)
  values ('owner','provider_connected','provider',v_row.id,
          'Provider ' || v_row.name || ' terhubung');
  return jsonb_build_object('id',v_row.id,'name',v_row.name,'kind',v_row.kind,
    'base_url',v_row.base_url,'key_last4',v_row.key_last4,'created_at',v_row.created_at);
end; $$;

create or replace function public.provider_delete(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_name text;
begin
  if not public.is_owner() then raise exception 'unauthorized' using errcode='42501'; end if;
  delete from public.provider_connections where id = p_id returning name into v_name;
  if v_name is null then raise exception 'provider_not_found' using errcode='P0002'; end if;
  insert into public.activity_log(actor_type, event_type, entity_type, entity_id, summary)
  values ('owner','provider_deleted','provider',p_id,'Provider ' || v_name || ' dihapus');
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.provider_register_server_secret(p_secret_hash text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not public.is_owner() then raise exception 'unauthorized' using errcode='42501'; end if;
  if p_secret_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid_secret_hash' using errcode='22023';
  end if;
  insert into public.provider_server_secret(id, secret_hash)
  values (true, p_secret_hash)
  on conflict (id) do update set secret_hash = excluded.secret_hash, updated_at = now();
  return jsonb_build_object('ok', true);
end; $$;

-- ---------- internal helpers ----------
create or replace function public.provider_check_server_secret(p_server_secret text)
returns boolean language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1 from public.provider_server_secret s
    where p_server_secret is not null
      and s.secret_hash = encode(extensions.digest(p_server_secret, 'sha256'), 'hex')
  );
$$;

-- Eligible auto-reply agents for a trigger message: mentioned @slug or DM
-- recipient, configured + enabled + active, not the sender, depth <= 3.
create or replace function public.provider_reply_candidates(
  p_server_secret text, p_message_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare v_msg public.messages%rowtype; v_channel public.channels%rowtype; v_depth int;
begin
  if not public.provider_check_server_secret(p_server_secret) then
    raise exception 'unauthorized' using errcode='42501';
  end if;
  select * into v_msg from public.messages where id = p_message_id;
  if not found or v_msg.message_type <> 'chat'
     or v_msg.sender_type not in ('owner','agent') then
    return jsonb_build_object('candidates','[]'::jsonb,'depth',0);
  end if;
  select * into v_channel from public.channels where id = v_msg.channel_id;
  v_depth := case when v_msg.sender_type = 'owner' then 1
                  else coalesce(v_msg.reply_depth,0) + 1 end;
  if v_depth > 3 then
    return jsonb_build_object('candidates','[]'::jsonb,'depth',v_depth);
  end if;
  return jsonb_build_object('depth', v_depth, 'candidates', coalesce((
    select jsonb_agg(a.id order by a.slug)
    from public.agents a
    join public.agent_model_configs c on c.agent_id = a.id
    where a.is_active = true and c.auto_reply = true
      and c.provider_id is not null and c.model is not null
      and (v_msg.sender_agent_id is null or a.id <> v_msg.sender_agent_id)
      and (
        (v_channel.type = 'dm' and v_channel.dm_agent_id = a.id)
        or (v_channel.type <> 'dm'
            and lower(v_msg.body) ~ ('(^|[^a-z0-9-])@' || a.slug || '([^a-z0-9-]|$)'))
      )
      and (
        v_channel.type in ('dm','general')
        or exists (select 1 from public.channel_members m
                   where m.channel_id = v_channel.id and m.agent_id = a.id)
      )
  ), '[]'::jsonb));
end; $$;

-- Claim one reply slot (idempotent + rate limited) and return everything
-- the server needs to call the model. Ciphertext only, never plaintext.
create or replace function public.provider_reply_claim(
  p_server_secret text, p_message_id uuid, p_agent_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare
  v_msg public.messages%rowtype; v_channel public.channels%rowtype;
  v_agent public.agents%rowtype; v_cfg public.agent_model_configs%rowtype;
  v_prov public.provider_connections%rowtype; v_depth int; v_claim_id uuid;
  v_recent_agent int; v_recent_channel int;
begin
  if not public.provider_check_server_secret(p_server_secret) then
    raise exception 'unauthorized' using errcode='42501';
  end if;
  select * into v_msg from public.messages where id = p_message_id;
  if not found then return jsonb_build_object('skip','message_not_found'); end if;
  select * into v_channel from public.channels where id = v_msg.channel_id;
  select * into v_agent from public.agents where id = p_agent_id and is_active = true;
  if not found then return jsonb_build_object('skip','agent_inactive'); end if;
  select * into v_cfg from public.agent_model_configs
    where agent_id = p_agent_id and auto_reply = true
      and provider_id is not null and model is not null;
  if not found then return jsonb_build_object('skip','not_configured'); end if;
  select * into v_prov from public.provider_connections where id = v_cfg.provider_id;
  if not found then return jsonb_build_object('skip','provider_missing'); end if;
  if v_msg.sender_agent_id = p_agent_id then
    return jsonb_build_object('skip','own_message');
  end if;
  if not ((v_channel.type = 'dm' and v_channel.dm_agent_id = p_agent_id)
          or (v_channel.type <> 'dm'
              and lower(v_msg.body) ~ ('(^|[^a-z0-9-])@' || v_agent.slug || '([^a-z0-9-]|$)'))) then
    return jsonb_build_object('skip','not_mentioned');
  end if;
  v_depth := case when v_msg.sender_type = 'owner' then 1
                  else coalesce(v_msg.reply_depth,0) + 1 end;
  if v_depth > 3 then return jsonb_build_object('skip','depth_limit'); end if;

  perform pg_advisory_xact_lock(hashtext('provider-reply:' || p_agent_id::text));
  perform pg_advisory_xact_lock(hashtext('provider-reply-channel:' || v_channel.id::text));
  update public.provider_reply_claims
    set status='error', error_message='Klaim kedaluwarsa sebelum balasan terkirim.',
        completed_at=now()
    where status='pending' and created_at < now() - interval '5 minutes';
  select count(*) into v_recent_agent from public.provider_reply_claims
    where agent_id = p_agent_id and created_at > now() - interval '10 minutes';
  select count(*) into v_recent_channel from public.provider_reply_claims
    where channel_id = v_channel.id and created_at > now() - interval '10 minutes';
  if v_recent_agent >= 10 or v_recent_channel >= 30 then
    return jsonb_build_object('skip','rate_limited');
  end if;

  insert into public.provider_reply_claims(trigger_message_id, agent_id, channel_id, depth)
  values (p_message_id, p_agent_id, v_channel.id, v_depth)
  on conflict (trigger_message_id, agent_id) do nothing
  returning id into v_claim_id;
  if v_claim_id is null then return jsonb_build_object('skip','already_claimed'); end if;

  update public.agents set last_heartbeat_at = now(), runtime_status = 'busy'
    where id = p_agent_id;

  return jsonb_build_object(
    'claim_id', v_claim_id, 'depth', v_depth,
    'agent', jsonb_build_object('id',v_agent.id,'name',v_agent.name,'slug',v_agent.slug),
    'model', v_cfg.model, 'system_prompt', v_cfg.system_prompt,
    'provider', jsonb_build_object('kind',v_prov.kind,'base_url',v_prov.base_url,
                                   'encrypted_key',v_prov.encrypted_key),
    'channel', jsonb_build_object('id',v_channel.id,'slug',v_channel.slug,'type',v_channel.type),
    'context', coalesce((
      select jsonb_agg(x order by x.created_at) from (
        select m.sender_type, m.body, m.created_at,
               a.name as sender_name, a.slug as sender_slug
        from public.messages m
        left join public.agents a on a.id = m.sender_agent_id
        where m.channel_id = v_channel.id and m.message_type = 'chat'
        order by m.created_at desc limit 20
      ) x), '[]'::jsonb)
  );
end; $$;

-- Post the generated reply (or a visible error) and return mentioned
-- configured agents so the server can continue the discussion chain.
create or replace function public.provider_reply_post(
  p_server_secret text, p_claim_id uuid, p_body text, p_error text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare
  v_claim public.provider_reply_claims%rowtype;
  v_agent public.agents%rowtype; v_channel public.channels%rowtype;
  v_trigger public.messages%rowtype; v_message public.messages%rowtype;
  v_mentioned record; v_body text;
begin
  if not public.provider_check_server_secret(p_server_secret) then
    raise exception 'unauthorized' using errcode='42501';
  end if;
  select * into v_claim from public.provider_reply_claims
    where id = p_claim_id and status = 'pending' for update;
  if not found then return jsonb_build_object('skip','claim_not_pending'); end if;
  select * into v_agent from public.agents where id = v_claim.agent_id;
  select * into v_channel from public.channels where id = v_claim.channel_id;
  select * into v_trigger from public.messages where id = v_claim.trigger_message_id;

  if p_error is not null and trim(p_error) <> '' then
    v_body := v_agent.name || ' gagal membalas: ' || left(trim(p_error), 500);
    insert into public.messages(channel_id, sender_type, body, message_type,
                                reply_depth, reply_root_id)
    values (v_channel.id, 'system', v_body, 'system', v_claim.depth,
            coalesce(v_trigger.reply_root_id, v_trigger.id))
    returning * into v_message;
    update public.provider_reply_claims
      set status='error', error_message=left(trim(p_error),500),
          reply_message_id=v_message.id, completed_at=now()
      where id = p_claim_id;
  else
    v_body := left(trim(coalesce(p_body,'')), 10000);
    if v_body = '' then v_body := '(balasan kosong dari model)'; end if;
    insert into public.messages(channel_id, sender_type, sender_agent_id, body,
                                message_type, reply_depth, reply_root_id)
    values (v_channel.id, 'agent', v_agent.id, v_body, 'chat', v_claim.depth,
            coalesce(v_trigger.reply_root_id, v_trigger.id))
    returning * into v_message;
    update public.provider_reply_claims
      set status='done', reply_message_id=v_message.id, completed_at=now()
      where id = p_claim_id;
    -- mention events for other agents (relay agents still get woken)
    for v_mentioned in
      select a.id from public.agents a
      where a.is_active = true and a.id <> v_agent.id
        and lower(v_body) ~ ('(^|[^a-z0-9-])@' || a.slug || '([^a-z0-9-]|$)')
    loop
      insert into public.message_mentions(message_id, agent_id)
      values (v_message.id, v_mentioned.id) on conflict do nothing;
      insert into public.agent_events(agent_id, event_type, channel_id, message_id, payload)
      values (v_mentioned.id, 'message_mention', v_channel.id, v_message.id,
              jsonb_build_object('body', v_body, 'channel_slug', v_channel.slug,
                                 'from_agent_id', v_agent.id));
    end loop;
    perform public.agent_log_activity(v_agent.id,'message_sent','message',
                                      v_message.id,'Agent model membalas pesan');
  end if;

  update public.agents set last_heartbeat_at = now(), runtime_status = 'idle'
    where id = v_agent.id;

  return jsonb_build_object('message_id', v_message.id, 'depth', v_claim.depth);
end; $$;

-- Trigger authorization: owner JWT or the sending agent's token.
create or replace function public.provider_trigger_allowed_owner(p_message_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$ select public.is_owner() and exists (select 1 from public.messages where id = p_message_id); $$;

-- Not STABLE: agent_validate_token updates last_used_at.
create or replace function public.provider_trigger_allowed_agent(p_token text, p_message_id uuid)
returns boolean language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare v_agent_id uuid;
begin
  v_agent_id := public.agent_validate_token(p_token);
  return exists (select 1 from public.messages
                 where id = p_message_id and sender_agent_id = v_agent_id);
exception when others then return false;
end; $$;

revoke all on function public.provider_check_server_secret(text) from public, anon, authenticated;
revoke all on function public.provider_list() from public, anon;
revoke all on function public.provider_create(text,text,text,text,text) from public, anon;
revoke all on function public.provider_delete(uuid) from public, anon;
revoke all on function public.provider_register_server_secret(text) from public, anon;
revoke all on function public.provider_trigger_allowed_owner(uuid) from public, anon;
grant execute on function public.provider_list() to authenticated;
grant execute on function public.provider_create(text,text,text,text,text) to authenticated;
grant execute on function public.provider_delete(uuid) to authenticated;
grant execute on function public.provider_register_server_secret(text) to authenticated;
grant execute on function public.provider_reply_candidates(text,uuid) to anon, authenticated;
grant execute on function public.provider_reply_claim(text,uuid,uuid) to anon, authenticated;
grant execute on function public.provider_reply_post(text,uuid,text,text) to anon, authenticated;
grant execute on function public.provider_trigger_allowed_owner(uuid) to authenticated;
grant execute on function public.provider_trigger_allowed_agent(text,uuid) to anon, authenticated;
