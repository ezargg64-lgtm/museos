-- MuseOS — Phase 1 foundation
-- Registry starts empty. Seed contains only the #umum channel.
-- IMPORTANT: replace 'owner@example.com' below with your own owner
-- email(s) before applying this migration. They must match
-- NEXT_PUBLIC_OWNER_EMAILS in the app environment.

create extension if not exists pgcrypto with schema extensions;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(lower(auth.jwt() ->> 'email'), '') in (
    'owner@example.com'
  );
$$;

create table if not exists public.agents (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,62}$'),
  division text not null default 'umum' check (char_length(trim(division)) between 1 and 80),
  runtime_type text not null default 'custom' check (runtime_type in ('muse-relay','node','python','telegram','custom')),
  machine_label text check (machine_label is null or char_length(machine_label) <= 120),
  description text check (description is null or char_length(description) <= 1000),
  is_active boolean not null default true,
  runtime_status text not null default 'idle' check (runtime_status in ('idle','busy','error')),
  last_heartbeat_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.agent_tokens (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents(id) on delete cascade,
  token_prefix text not null unique check (token_prefix ~ '^[a-f0-9]{8,32}$'),
  token_hash text not null check (token_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  description text check (description is null or char_length(description) <= 2000),
  status text not null default 'active' check (status in ('active','paused','done','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.project_agents (
  project_id uuid not null references public.projects(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete cascade,
  role text,
  created_at timestamptz not null default now(),
  primary key (project_id, agent_id)
);

create table if not exists public.channels (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,80}$'),
  type text not null check (type in ('general','division','project','dm')),
  division text,
  project_id uuid references public.projects(id) on delete cascade,
  dm_agent_id uuid references public.agents(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((type = 'dm' and dm_agent_id is not null) or (type <> 'dm' and dm_agent_id is null)),
  check ((type = 'project' and project_id is not null) or (type <> 'project'))
);
create unique index if not exists channels_one_dm_per_agent_idx
  on public.channels(dm_agent_id) where type = 'dm';

create table if not exists public.channel_members (
  channel_id uuid not null references public.channels(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  primary key (channel_id, agent_id)
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete set null,
  channel_id uuid references public.channels(id) on delete set null,
  assigned_agent_id uuid references public.agents(id) on delete set null,
  assigned_division text,
  title text not null check (char_length(trim(title)) between 1 and 200),
  instructions text not null check (char_length(trim(instructions)) between 1 and 10000),
  priority text not null default 'normal' check (priority in ('low','normal','high')),
  status text not null default 'queued' check (status in ('queued','running','waiting_approval','done','failed','cancelled')),
  result_summary text,
  error_message text,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  claimed_at timestamptz,
  lease_expires_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (assigned_agent_id is not null or nullif(trim(assigned_division), '') is not null)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.channels(id) on delete cascade,
  sender_type text not null check (sender_type in ('owner','agent','system')),
  sender_agent_id uuid references public.agents(id) on delete set null,
  body text not null check (char_length(trim(body)) between 1 and 10000),
  message_type text not null default 'chat' check (message_type in ('chat','progress','result','approval','system')),
  task_id uuid references public.tasks(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((sender_type = 'agent' and sender_agent_id is not null) or sender_type <> 'agent')
);

create table if not exists public.message_mentions (
  message_id uuid not null references public.messages(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, agent_id)
);

create table if not exists public.task_events (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  agent_id uuid references public.agents(id) on delete set null,
  event_type text not null,
  message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.approvals (
  id uuid primary key default gen_random_uuid(),
  task_id uuid references public.tasks(id) on delete set null,
  agent_id uuid not null references public.agents(id) on delete cascade,
  action_type text not null check (char_length(trim(action_type)) between 1 and 120),
  summary text not null check (char_length(trim(summary)) between 1 and 500),
  details text not null check (char_length(trim(details)) between 1 and 10000),
  target text,
  risk_level text not null default 'medium' check (risk_level in ('low','medium','high')),
  status text not null default 'pending' check (status in ('pending','approved','rejected','expired')),
  owner_note text,
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  expires_at timestamptz not null default (now() + interval '24 hours')
);

create table if not exists public.agent_events (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents(id) on delete cascade,
  event_type text not null check (event_type in ('message_mention','dm_message','task_assigned','approval_decided','system')),
  channel_id uuid references public.channels(id) on delete cascade,
  message_id uuid references public.messages(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete cascade,
  approval_id uuid references public.approvals(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz
);

create table if not exists public.activity_log (
  id uuid primary key default gen_random_uuid(),
  actor_type text not null check (actor_type in ('owner','agent','system')),
  actor_agent_id uuid references public.agents(id) on delete set null,
  event_type text not null,
  entity_type text,
  entity_id uuid,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  title text not null,
  body text,
  entity_type text,
  entity_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists agents_active_heartbeat_idx on public.agents(is_active, last_heartbeat_at desc);
create index if not exists agent_tokens_agent_idx on public.agent_tokens(agent_id, revoked_at);
create index if not exists messages_channel_created_idx on public.messages(channel_id, created_at);
create index if not exists tasks_status_created_idx on public.tasks(status, created_at);
create index if not exists tasks_assigned_agent_idx on public.tasks(assigned_agent_id, status);
create index if not exists approvals_status_requested_idx on public.approvals(status, requested_at desc);
create index if not exists agent_events_pending_idx on public.agent_events(agent_id, acknowledged_at, created_at);
create index if not exists activity_log_created_idx on public.activity_log(created_at desc);

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public, pg_temp
as $$ begin new.updated_at = now(); return new; end; $$;

do $$
declare t text;
begin
  foreach t in array array['agents','projects','channels','tasks'] loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

insert into public.channels (name, slug, type) values ('umum', 'umum', 'general')
on conflict (slug) do nothing;

do $$
declare t text;
begin
  foreach t in array array[
    'agents','agent_tokens','projects','project_agents','channels','channel_members',
    'messages','message_mentions','tasks','task_events','approvals','agent_events',
    'activity_log','notifications'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format('create policy owner_all on public.%I for all to authenticated using (public.is_owner()) with check (public.is_owner())', t);
  end loop;
end $$;

revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['agents','messages','tasks','approvals','activity_log'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

create or replace function public.agent_validate_token(p_token text)
returns uuid language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare v_prefix text; v_agent_id uuid; v_token_id uuid;
begin
  if p_token is null or p_token !~ '^museos_[a-f0-9]{8,32}_[A-Za-z0-9_-]{32,}$' then
    raise exception 'invalid_agent_token' using errcode = '28000';
  end if;
  v_prefix := split_part(p_token, '_', 2);
  select t.id, t.agent_id into v_token_id, v_agent_id
  from public.agent_tokens t join public.agents a on a.id = t.agent_id
  where t.token_prefix = v_prefix
    and t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and t.revoked_at is null and a.is_active = true
  limit 1;
  if v_agent_id is null then raise exception 'invalid_agent_token' using errcode = '28000'; end if;
  update public.agent_tokens set last_used_at = now() where id = v_token_id;
  return v_agent_id;
end; $$;

create or replace function public.agent_log_activity(p_agent_id uuid, p_event_type text, p_entity_type text, p_entity_id uuid, p_summary text)
returns void language sql security definer set search_path = public, pg_temp
as $$
  insert into public.activity_log(actor_type, actor_agent_id, event_type, entity_type, entity_id, summary)
  values ('agent', p_agent_id, p_event_type, p_entity_type, p_entity_id, p_summary);
$$;

revoke all on function public.agent_validate_token(text) from public, anon, authenticated;
revoke all on function public.agent_log_activity(uuid,text,text,uuid,text) from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;

create or replace function public.agent_heartbeat(p_token text, p_runtime_status text default 'idle', p_machine_label text default null, p_version text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare v_agent_id uuid; v_agent public.agents%rowtype;
begin
  v_agent_id := public.agent_validate_token(p_token);
  if coalesce(p_runtime_status,'idle') not in ('idle','busy','error') then
    raise exception 'invalid_runtime_status' using errcode = '22023';
  end if;
  update public.agents set last_heartbeat_at = now(), runtime_status = coalesce(p_runtime_status,'idle'),
    machine_label = coalesce(nullif(trim(p_machine_label),''), machine_label)
  where id = v_agent_id returning * into v_agent;
  return jsonb_build_object('agent_id',v_agent.id,'name',v_agent.name,'slug',v_agent.slug,
    'division',v_agent.division,'runtime_status',v_agent.runtime_status,
    'last_heartbeat_at',v_agent.last_heartbeat_at,'server_time',now(),'version',p_version);
end; $$;

create or replace function public.agent_events(p_token text, p_limit integer default 20)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare v_agent_id uuid; v_result jsonb;
begin
  v_agent_id := public.agent_validate_token(p_token);
  select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at),'[]'::jsonb) into v_result
  from (select id,event_type,channel_id,message_id,task_id,approval_id,payload,created_at
        from public.agent_events where agent_id=v_agent_id and acknowledged_at is null
        order by created_at limit least(greatest(coalesce(p_limit,20),1),100)) e;
  return jsonb_build_object('events',v_result);
end; $$;

create or replace function public.agent_event_ack(p_token text, p_event_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare v_agent_id uuid; v_count integer;
begin
  v_agent_id := public.agent_validate_token(p_token);
  update public.agent_events set acknowledged_at=coalesce(acknowledged_at,now())
   where id=p_event_id and agent_id=v_agent_id;
  get diagnostics v_count=row_count;
  if v_count=0 then raise exception 'event_not_found' using errcode='P0002'; end if;
  return jsonb_build_object('ok',true,'event_id',p_event_id);
end; $$;

create or replace function public.agent_send_message(p_token text, p_channel_id uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare v_agent_id uuid; v_message public.messages%rowtype;
begin
  v_agent_id := public.agent_validate_token(p_token);
  if p_body is null or char_length(trim(p_body)) not between 1 and 10000 then
    raise exception 'invalid_message' using errcode='22023';
  end if;
  if not exists (select 1 from public.channels c where c.id=p_channel_id
    and (c.dm_agent_id=v_agent_id or exists (select 1 from public.channel_members m where m.channel_id=c.id and m.agent_id=v_agent_id))) then
    raise exception 'channel_not_accessible' using errcode='42501';
  end if;
  insert into public.messages(channel_id,sender_type,sender_agent_id,body,message_type)
  values(p_channel_id,'agent',v_agent_id,trim(p_body),'chat') returning * into v_message;
  perform public.agent_log_activity(v_agent_id,'message_sent','message',v_message.id,'Agent mengirim pesan');
  return to_jsonb(v_message);
end; $$;

create or replace function public.agent_claim_next_task(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare v_agent_id uuid; v_division text; v_task public.tasks%rowtype;
begin
  v_agent_id := public.agent_validate_token(p_token);
  select division into v_division from public.agents where id=v_agent_id;
  select * into v_task from public.tasks
  where status='queued' and (assigned_agent_id=v_agent_id or (assigned_agent_id is null and assigned_division=v_division))
  order by case priority when 'high' then 0 when 'normal' then 1 else 2 end, created_at
  for update skip locked limit 1;
  if not found then return jsonb_build_object('task',null); end if;
  update public.tasks set status='running',assigned_agent_id=v_agent_id,claimed_at=now(),
    started_at=coalesce(started_at,now()),lease_expires_at=now()+interval '10 minutes',attempt_count=attempt_count+1
  where id=v_task.id returning * into v_task;
  insert into public.task_events(task_id,agent_id,event_type,message) values(v_task.id,v_agent_id,'claimed','Tugas diambil agent');
  perform public.agent_log_activity(v_agent_id,'task_claimed','task',v_task.id,'Agent mengambil tugas: '||v_task.title);
  return jsonb_build_object('task',to_jsonb(v_task));
end; $$;

create or replace function public.agent_task_progress(p_token text, p_task_id uuid, p_message text)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare v_agent_id uuid; v_task public.tasks%rowtype;
begin
  v_agent_id := public.agent_validate_token(p_token);
  if p_message is null or char_length(trim(p_message)) not between 1 and 10000 then
    raise exception 'invalid_progress' using errcode='22023';
  end if;
  select * into v_task from public.tasks where id=p_task_id and assigned_agent_id=v_agent_id;
  if not found then raise exception 'task_not_found' using errcode='P0002'; end if;
  if v_task.status not in ('running','waiting_approval') then raise exception 'task_not_active' using errcode='55000'; end if;
  update public.tasks set lease_expires_at=now()+interval '10 minutes' where id=p_task_id;
  insert into public.task_events(task_id,agent_id,event_type,message) values(p_task_id,v_agent_id,'progress',trim(p_message));
  if v_task.channel_id is not null then
    insert into public.messages(channel_id,sender_type,sender_agent_id,body,message_type,task_id)
    values(v_task.channel_id,'agent',v_agent_id,trim(p_message),'progress',p_task_id);
  end if;
  perform public.agent_log_activity(v_agent_id,'task_progress','task',p_task_id,'Progres tugas: '||v_task.title);
  return jsonb_build_object('ok',true,'task_id',p_task_id);
end; $$;

create or replace function public.agent_task_complete(p_token text, p_task_id uuid, p_result text)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare v_agent_id uuid; v_task public.tasks%rowtype;
begin
  v_agent_id := public.agent_validate_token(p_token);
  if p_result is null or char_length(trim(p_result)) not between 1 and 10000 then
    raise exception 'invalid_result' using errcode='22023';
  end if;
  update public.tasks set status='done',result_summary=trim(p_result),error_message=null,completed_at=now(),lease_expires_at=null
  where id=p_task_id and assigned_agent_id=v_agent_id and status in ('running','waiting_approval') returning * into v_task;
  if not found then raise exception 'task_not_active' using errcode='55000'; end if;
  insert into public.task_events(task_id,agent_id,event_type,message) values(p_task_id,v_agent_id,'completed',trim(p_result));
  if v_task.channel_id is not null then
    insert into public.messages(channel_id,sender_type,sender_agent_id,body,message_type,task_id)
    values(v_task.channel_id,'agent',v_agent_id,trim(p_result),'result',p_task_id);
  end if;
  perform public.agent_log_activity(v_agent_id,'task_completed','task',p_task_id,'Tugas selesai: '||v_task.title);
  return jsonb_build_object('task',to_jsonb(v_task));
end; $$;

create or replace function public.agent_task_fail(p_token text, p_task_id uuid, p_error text)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare v_agent_id uuid; v_task public.tasks%rowtype;
begin
  v_agent_id := public.agent_validate_token(p_token);
  if p_error is null or char_length(trim(p_error)) not between 1 and 10000 then
    raise exception 'invalid_error' using errcode='22023';
  end if;
  update public.tasks set status='failed',error_message=trim(p_error),completed_at=now(),lease_expires_at=null
  where id=p_task_id and assigned_agent_id=v_agent_id and status in ('running','waiting_approval','queued') returning * into v_task;
  if not found then raise exception 'task_not_active' using errcode='55000'; end if;
  insert into public.task_events(task_id,agent_id,event_type,message) values(p_task_id,v_agent_id,'failed',trim(p_error));
  if v_task.channel_id is not null then
    insert into public.messages(channel_id,sender_type,sender_agent_id,body,message_type,task_id)
    values(v_task.channel_id,'system',null,'Tugas gagal: '||trim(p_error),'system',p_task_id);
  end if;
  insert into public.notifications(type,title,body,entity_type,entity_id) values('task_failed','Tugas gagal',v_task.title,'task',p_task_id);
  perform public.agent_log_activity(v_agent_id,'task_failed','task',p_task_id,'Tugas gagal: '||v_task.title);
  return jsonb_build_object('task',to_jsonb(v_task));
end; $$;

create or replace function public.agent_create_approval(p_token text,p_task_id uuid,p_action_type text,p_summary text,p_details text,p_target text default null,p_risk_level text default 'medium')
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare v_agent_id uuid; v_approval public.approvals%rowtype; v_channel_id uuid;
begin
  v_agent_id := public.agent_validate_token(p_token);
  if coalesce(p_risk_level,'medium') not in ('low','medium','high') then
    raise exception 'invalid_risk_level' using errcode='22023';
  end if;
  if p_task_id is not null then
    select channel_id into v_channel_id from public.tasks
     where id=p_task_id and assigned_agent_id=v_agent_id and status in ('running','waiting_approval');
    if not found then raise exception 'task_not_active' using errcode='55000'; end if;
  end if;
  insert into public.approvals(task_id,agent_id,action_type,summary,details,target,risk_level)
  values(p_task_id,v_agent_id,trim(p_action_type),trim(p_summary),trim(p_details),nullif(trim(p_target),''),coalesce(p_risk_level,'medium'))
  returning * into v_approval;
  if p_task_id is not null then
    update public.tasks set status='waiting_approval' where id=p_task_id;
    insert into public.task_events(task_id,agent_id,event_type,message,metadata)
    values(p_task_id,v_agent_id,'approval_requested',trim(p_summary),jsonb_build_object('approval_id',v_approval.id));
  end if;
  if v_channel_id is not null then
    insert into public.messages(channel_id,sender_type,sender_agent_id,body,message_type,task_id)
    values(v_channel_id,'agent',v_agent_id,'Butuh persetujuan: '||trim(p_summary),'approval',p_task_id);
  end if;
  insert into public.notifications(type,title,body,entity_type,entity_id)
  values('approval_pending','Persetujuan menunggu',trim(p_summary),'approval',v_approval.id);
  perform public.agent_log_activity(v_agent_id,'approval_requested','approval',v_approval.id,'Approval diminta: '||trim(p_summary));
  return jsonb_build_object('approval',to_jsonb(v_approval));
end; $$;

create or replace function public.agent_get_approval(p_token text,p_approval_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare v_agent_id uuid; v_approval public.approvals%rowtype;
begin
  v_agent_id := public.agent_validate_token(p_token);
  select * into v_approval from public.approvals where id=p_approval_id and agent_id=v_agent_id;
  if not found then raise exception 'approval_not_found' using errcode='P0002'; end if;
  return jsonb_build_object('approval',to_jsonb(v_approval));
end; $$;

grant execute on function public.agent_heartbeat(text,text,text,text) to anon, authenticated;
grant execute on function public.agent_events(text,integer) to anon, authenticated;
grant execute on function public.agent_event_ack(text,uuid) to anon, authenticated;
grant execute on function public.agent_send_message(text,uuid,text) to anon, authenticated;
grant execute on function public.agent_claim_next_task(text) to anon, authenticated;
grant execute on function public.agent_task_progress(text,uuid,text) to anon, authenticated;
grant execute on function public.agent_task_complete(text,uuid,text) to anon, authenticated;
grant execute on function public.agent_task_fail(text,uuid,text) to anon, authenticated;
grant execute on function public.agent_create_approval(text,uuid,text,text,text,text,text) to anon, authenticated;
grant execute on function public.agent_get_approval(text,uuid) to anon, authenticated;
