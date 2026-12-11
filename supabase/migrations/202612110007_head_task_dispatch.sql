-- Head-agent task dispatch: the head agent (division 'head') can list
-- agents, create tasks for other agents, and read task results, so the
-- owner does not have to create every task by hand in the dashboard.
-- Write actions by the receiving agent still go through approvals.

create or replace function public.agent_require_head(p_token text)
returns uuid language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare v_agent_id uuid; v_division text;
begin
  v_agent_id := public.agent_validate_token(p_token);
  select division into v_division from public.agents where id = v_agent_id;
  if v_division is distinct from 'head' then
    raise exception 'head_agent_only' using errcode = '42501';
  end if;
  return v_agent_id;
end; $$;

create or replace function public.agent_list_agents(p_token text)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare v_head uuid;
begin
  v_head := public.agent_require_head(p_token);
  return jsonb_build_object('agents', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', a.id, 'name', a.name, 'slug', a.slug, 'division', a.division,
      'is_active', a.is_active, 'runtime_type', a.runtime_type,
      'runtime_status', a.runtime_status, 'machine_label', a.machine_label,
      'last_heartbeat_at', a.last_heartbeat_at,
      'online', a.last_heartbeat_at is not null
        and a.last_heartbeat_at > now() - interval '120 seconds'
    ) order by a.created_at)
    from public.agents a
  ), '[]'::jsonb));
end; $$;

create or replace function public.agent_create_task(
  p_token text, p_title text, p_instructions text,
  p_assigned_agent_slug text default null,
  p_assigned_division text default null,
  p_priority text default 'normal'
)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare v_head uuid; v_target uuid; v_task public.tasks%rowtype;
begin
  v_head := public.agent_require_head(p_token);
  if p_assigned_agent_slug is not null and trim(p_assigned_agent_slug) <> '' then
    select id into v_target from public.agents
    where slug = trim(p_assigned_agent_slug) and is_active = true;
    if v_target is null then
      raise exception 'assigned_agent_not_found' using errcode = 'P0002';
    end if;
  elsif p_assigned_division is null or trim(p_assigned_division) = '' then
    raise exception 'assignee_required' using errcode = '22023';
  end if;
  insert into public.tasks (assigned_agent_id, assigned_division, title, instructions, priority)
  values (v_target, nullif(trim(p_assigned_division), ''), trim(p_title), p_instructions,
          coalesce(nullif(trim(p_priority), ''), 'normal'))
  returning * into v_task;
  insert into public.task_events(task_id, agent_id, event_type, message)
  values (v_task.id, v_head, 'created', 'Tugas dibuat head agent');
  if v_target is not null then
    insert into public.agent_events(agent_id, event_type, task_id, payload)
    values (v_target, 'task_assigned', v_task.id,
            jsonb_build_object('title', v_task.title, 'priority', v_task.priority));
  end if;
  perform public.agent_log_activity(v_head, 'task_created', 'task', v_task.id,
    'Head agent membuat tugas: ' || v_task.title);
  return jsonb_build_object('task', to_jsonb(v_task));
end; $$;

create or replace function public.agent_get_task(p_token text, p_task_id uuid)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare v_agent_id uuid; v_division text; v_task public.tasks%rowtype;
begin
  v_agent_id := public.agent_validate_token(p_token);
  select division into v_division from public.agents where id = v_agent_id;
  select * into v_task from public.tasks where id = p_task_id;
  if not found then
    raise exception 'task_not_found' using errcode = 'P0002';
  end if;
  if v_division is distinct from 'head' and v_task.assigned_agent_id is distinct from v_agent_id then
    raise exception 'task_not_visible' using errcode = '42501';
  end if;
  return jsonb_build_object('task', to_jsonb(v_task), 'events', coalesce((
    select jsonb_agg(jsonb_build_object(
      'event_type', e.event_type, 'message', e.message, 'created_at', e.created_at
    ) order by e.created_at)
    from public.task_events e where e.task_id = v_task.id
  ), '[]'::jsonb));
end; $$;

revoke all on function public.agent_require_head(text) from public, anon, authenticated;
revoke all on function public.agent_list_agents(text) from public;
revoke all on function public.agent_create_task(text, text, text, text, text, text) from public;
revoke all on function public.agent_get_task(text, uuid) from public;
grant execute on function public.agent_list_agents(text) to anon, authenticated;
grant execute on function public.agent_create_task(text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.agent_get_task(text, uuid) to anon, authenticated;
