-- Agent-sent messages now create mention/DM events for other agents,
-- mirroring the owner send path in the dashboard. Without this, an agent
-- mentioning another agent in #umum never woke the mentioned agent.

create or replace function public.agent_send_message(p_token text, p_channel_id uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare
  v_agent_id uuid;
  v_message public.messages%rowtype;
  v_channel public.channels%rowtype;
  v_mentioned record;
begin
  v_agent_id := public.agent_validate_token(p_token);
  if p_body is null or char_length(trim(p_body)) not between 1 and 10000 then
    raise exception 'invalid_message' using errcode='22023';
  end if;
  select * into v_channel from public.channels c where c.id = p_channel_id
    and (c.dm_agent_id = v_agent_id
      or exists (select 1 from public.channel_members m
                 where m.channel_id = c.id and m.agent_id = v_agent_id));
  if not found then
    raise exception 'channel_not_accessible' using errcode='42501';
  end if;
  insert into public.messages(channel_id, sender_type, sender_agent_id, body, message_type)
  values(p_channel_id, 'agent', v_agent_id, trim(p_body), 'chat')
  returning * into v_message;

  for v_mentioned in
    select a.id, a.slug from public.agents a
    where a.is_active = true and a.id <> v_agent_id
      and position('@' || a.slug in lower(p_body)) > 0
  loop
    insert into public.message_mentions(message_id, agent_id)
    values(v_message.id, v_mentioned.id)
    on conflict do nothing;
    insert into public.agent_events(agent_id, event_type, channel_id, message_id, payload)
    values(v_mentioned.id, 'message_mention', p_channel_id, v_message.id,
           jsonb_build_object('body', trim(p_body), 'channel_slug', v_channel.slug,
                              'from_agent_id', v_agent_id));
  end loop;

  if v_channel.type = 'dm' and v_channel.dm_agent_id is not null
     and v_channel.dm_agent_id <> v_agent_id then
    insert into public.agent_events(agent_id, event_type, channel_id, message_id, payload)
    values(v_channel.dm_agent_id, 'dm_message', p_channel_id, v_message.id,
           jsonb_build_object('body', trim(p_body), 'channel_slug', v_channel.slug,
                              'from_agent_id', v_agent_id));
  end if;

  perform public.agent_log_activity(v_agent_id, 'message_sent', 'message', v_message.id, 'Agent mengirim pesan');
  return to_jsonb(v_message);
end; $$;
