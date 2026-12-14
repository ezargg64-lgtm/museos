-- Owner chat approval: the owner can decide a pending approval without
-- opening the dashboard, e.g. by telling the head agent "approve" in chat
-- and letting it call this RPC with the owner approval secret.
--
-- Trust model, stated plainly: whoever holds the secret can decide
-- approvals, so the secret belongs only to the owner and to the one
-- trusted head agent acting on the owner's explicit word in chat.
-- Other agents never receive it, so they still cannot approve their
-- own write actions. Every decision is written to activity_log with
-- via='chat' so it stays auditable next to dashboard decisions.
--
-- Setup (owner, once, in the Supabase SQL editor): pick a long random
-- secret (40+ chars) and store only its hash:
--   insert into public.owner_approval_secrets (label, secret_hash)
--   values ('chat', encode(extensions.digest('SECRET-HERE', 'sha256'), 'hex'));
-- Revoke by setting revoked_at; rotate by revoking and inserting a new row.

create table if not exists public.owner_approval_secrets (
  id uuid primary key default gen_random_uuid(),
  label text not null default 'chat',
  secret_hash text not null check (secret_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

alter table public.owner_approval_secrets enable row level security;
revoke all on table public.owner_approval_secrets from public, anon, authenticated;

create or replace function public.owner_validate_approval_secret(p_secret text)
returns uuid language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare v_id uuid;
begin
  if p_secret is null or char_length(p_secret) < 32 then
    raise exception 'invalid_owner_secret' using errcode = '28000';
  end if;
  select id into v_id from public.owner_approval_secrets
  where secret_hash = encode(extensions.digest(p_secret, 'sha256'), 'hex')
    and revoked_at is null
  limit 1;
  if v_id is null then
    raise exception 'invalid_owner_secret' using errcode = '28000';
  end if;
  update public.owner_approval_secrets set last_used_at = now() where id = v_id;
  return v_id;
end; $$;

create or replace function public.owner_list_pending_approvals(p_secret text)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
begin
  perform public.owner_validate_approval_secret(p_secret);
  return jsonb_build_object('approvals', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', a.id, 'task_id', a.task_id, 'agent_id', a.agent_id,
      'agent_slug', ag.slug, 'action_type', a.action_type,
      'summary', a.summary, 'target', a.target, 'risk_level', a.risk_level,
      'requested_at', a.requested_at, 'expires_at', a.expires_at
    ) order by a.requested_at)
    from public.approvals a
    left join public.agents ag on ag.id = a.agent_id
    where a.status = 'pending' and a.expires_at > now()
  ), '[]'::jsonb));
end; $$;

create or replace function public.owner_decide_approval(
  p_secret text, p_approval_id uuid, p_decision text, p_note text default null
)
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare v_approval public.approvals%rowtype;
begin
  perform public.owner_validate_approval_secret(p_secret);
  if p_decision not in ('approved', 'rejected') then
    raise exception 'invalid_decision' using errcode = '22023';
  end if;
  update public.approvals
  set status = p_decision,
      owner_note = nullif(trim(coalesce(p_note, '')), ''),
      decided_at = now()
  where id = p_approval_id and status = 'pending' and expires_at > now()
  returning * into v_approval;
  if not found then
    raise exception 'approval_not_pending' using errcode = 'P0002';
  end if;
  if v_approval.task_id is not null then
    update public.tasks set status = 'running'
    where id = v_approval.task_id and status = 'waiting_approval';
  end if;
  insert into public.agent_events(agent_id, event_type, task_id, approval_id, payload)
  values (v_approval.agent_id, 'approval_decided', v_approval.task_id, v_approval.id,
          jsonb_build_object('decision', p_decision,
                             'owner_note', v_approval.owner_note,
                             'via', 'chat'));
  insert into public.activity_log(actor_type, event_type, entity_type, entity_id, summary, metadata)
  values ('owner', 'approval_decided', 'approval', v_approval.id,
          'Approval "' || v_approval.summary || '" ' ||
            case when p_decision = 'approved' then 'disetujui' else 'ditolak' end ||
            ' lewat chat',
          jsonb_build_object('via', 'chat', 'decision', p_decision));
  return jsonb_build_object('approval', to_jsonb(v_approval));
end; $$;

revoke all on function public.owner_validate_approval_secret(text) from public, anon, authenticated;
revoke all on function public.owner_list_pending_approvals(text) from public;
revoke all on function public.owner_decide_approval(text, uuid, text, text) from public;
grant execute on function public.owner_list_pending_approvals(text) to anon, authenticated;
grant execute on function public.owner_decide_approval(text, uuid, text, text) to anon, authenticated;
