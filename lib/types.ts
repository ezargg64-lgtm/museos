export interface Agent {
  id: string;
  name: string;
  slug: string;
  division: string | null;
  runtime_type: string | null;
  machine_label: string | null;
  description: string | null;
  is_active: boolean;
  runtime_status: string | null;
  last_heartbeat_at: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface AgentTokenMeta {
  id: string;
  agent_id: string;
  token_prefix: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export interface OAuthInviteMeta {
  id: string;
  agent_id: string;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface Channel {
  id: string;
  name: string;
  slug: string | null;
  type: string;
  division: string | null;
  project_id: string | null;
  dm_agent_id: string | null;
  created_at: string;
}

export interface ChannelMember {
  channel_id: string;
  agent_id: string;
  joined_at?: string | null;
  last_read_at?: string | null;
}

export interface Message {
  id: string;
  channel_id: string;
  sender_type: string;
  sender_agent_id: string | null;
  body: string;
  message_type: string | null;
  task_id: string | null;
  created_at: string;
}

export interface Task {
  id: string;
  project_id: string | null;
  channel_id: string | null;
  assigned_agent_id: string | null;
  assigned_division: string | null;
  title: string;
  instructions: string | null;
  priority: string | null;
  status: string;
  result_summary: string | null;
  error_message: string | null;
  attempt_count: number | null;
  claimed_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface TaskEvent {
  id: string;
  task_id: string;
  agent_id: string | null;
  event_type: string;
  message: string | null;
  metadata: unknown;
  created_at: string;
}

export interface Approval {
  id: string;
  task_id: string | null;
  agent_id: string;
  action_type: string;
  summary: string;
  details: unknown;
  target: string | null;
  risk_level: string | null;
  status: string;
  owner_note: string | null;
  requested_at: string;
  decided_at: string | null;
  expires_at: string | null;
}

export interface Project {
  id: string;
  name: string;
  description: string | null;
  status: string;
  created_at: string;
  updated_at?: string | null;
}

export interface ProjectAgent {
  project_id: string;
  agent_id: string;
  role: string | null;
  created_at?: string | null;
}

export interface ActivityItem {
  id: string;
  actor_type: string;
  actor_agent_id: string | null;
  event_type: string;
  entity_type: string | null;
  entity_id: string | null;
  summary: string;
  metadata: unknown;
  created_at: string;
}

export type AgentPresence =
  | "standby"
  | "busy"
  | "waiting_approval"
  | "offline"
  | "inactive";

export interface ProviderConnection {
  id: string;
  name: string;
  kind: "gemini" | "openai_compatible";
  base_url: string | null;
  key_last4: string;
  created_at: string;
}

export interface AgentModelConfig {
  agent_id: string;
  provider_id: string | null;
  model: string | null;
  system_prompt: string | null;
  auto_reply: boolean;
  created_at?: string;
  updated_at?: string | null;
}

export type View =
  | "home"
  | "chat"
  | "agents"
  | "tasks"
  | "projects"
  | "approvals"
  | "activity"
  | "providers";
