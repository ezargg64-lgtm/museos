import type { Agent, AgentPresence, Task } from "./types";

export const HEARTBEAT_ONLINE_MS = 120_000;

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || "agent";
}

export function uniqueSlug(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base;
  let i = 2;
  while (taken.has(`${base}-${i}`)) i += 1;
  return `${base}-${i}`;
}

const TOKEN_ALPHABET =
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

function randomString(length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += TOKEN_ALPHABET[b % TOKEN_ALPHABET.length];
  return out;
}

export interface GeneratedToken {
  token: string;
  prefix: string;
  hash: string;
}

/**
 * Token format: museos_<prefix>_<secret>.
 * Only the SHA-256 hex of the full token is stored (agent_tokens.token_hash).
 */
export async function generateAgentToken(): Promise<GeneratedToken> {
  // DB constraint + RPC expect a hex prefix: ^[a-f0-9]{8,32}$
  const prefixBytes = new Uint8Array(4);
  crypto.getRandomValues(prefixBytes);
  const prefix = Array.from(prefixBytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const secret = randomString(40);
  const token = `museos_${prefix}_${secret}`;
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  const hash = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return { token, prefix, hash };
}

export interface GeneratedInvite {
  code: string;
  hash: string;
}

/**
 * Invite code format: minv_<256-bit base64url>. Only the SHA-256 hex of
 * the full code is stored (oauth_agent_invites.code_hash). Shown once.
 */
export async function generateInviteCode(): Promise<GeneratedInvite> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const secret = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const code = `minv_${secret}`;
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(code),
  );
  const hash = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return { code, hash };
}

export function agentPresence(
  agent: Agent,
  tasks: Task[],
  now: number,
): AgentPresence {
  if (!agent.is_active) return "inactive";
  const last = agent.last_heartbeat_at
    ? new Date(agent.last_heartbeat_at).getTime()
    : NaN;
  if (!Number.isFinite(last) || now - last > HEARTBEAT_ONLINE_MS) {
    return "offline";
  }
  const mine = tasks.filter((t) => t.assigned_agent_id === agent.id);
  if (mine.some((t) => t.status === "waiting_approval")) {
    return "waiting_approval";
  }
  if (
    mine.some((t) => t.status === "running") ||
    agent.runtime_status === "busy"
  ) {
    return "busy";
  }
  return "standby";
}

export const PRESENCE_LABEL: Record<AgentPresence, string> = {
  standby: "Online · standby",
  busy: "Sibuk",
  waiting_approval: "Menunggu approval",
  offline: "Offline",
  inactive: "Nonaktif",
};

export function timeAgo(iso: string | null | undefined, now: number): string {
  if (!iso) return "belum pernah";
  const diff = now - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return "—";
  if (diff < 5_000) return "baru saja";
  if (diff < 60_000) return `${Math.floor(diff / 1000)} dtk lalu`;
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} mnt lalu`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} jam lalu`;
  return `${Math.floor(diff / 86_400_000)} hari lalu`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const TASK_STATUS_LABEL: Record<string, string> = {
  queued: "Antre",
  running: "Berjalan",
  waiting_approval: "Menunggu approval",
  done: "Selesai",
  failed: "Gagal",
  cancelled: "Dibatalkan",
};

export const PRIORITY_LABEL: Record<string, string> = {
  low: "Rendah",
  normal: "Normal",
  high: "Tinggi",
};

export const APPROVAL_STATUS_LABEL: Record<string, string> = {
  pending: "Menunggu keputusan",
  approved: "Disetujui",
  rejected: "Ditolak",
  expired: "Kedaluwarsa",
};

export const RUNTIME_OPTIONS = [
  { value: "muse-relay", label: "Muse relay" },
  { value: "nodejs", label: "Node.js" },
  { value: "python", label: "Python" },
  { value: "telegram-bot", label: "Telegram bot" },
  { value: "rust-connector", label: "Rust connector" },
  { value: "custom-https", label: "Custom HTTPS client" },
];

export function runtimeLabel(value: string | null | undefined): string {
  if (!value) return "—";
  return RUNTIME_OPTIONS.find((o) => o.value === value)?.label ?? value;
}

export function renderUnknown(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export const RISK_LABEL: Record<string, string> = {
  low: "rendah",
  normal: "normal",
  medium: "sedang",
  high: "tinggi",
  critical: "kritis",
};

export const RUNTIME_STATUS_LABEL: Record<string, string> = {
  idle: "Siaga",
  busy: "Sibuk",
  error: "Error",
};

export const MESSAGE_TYPE_LABEL: Record<string, string> = {
  chat: "Chat",
  progress: "Progres",
  result: "Hasil",
  approval: "Approval",
  system: "Sistem",
};

export const EVENT_TYPE_LABEL: Record<string, string> = {
  agent_created: "Agent ditambahkan",
  agent_deactivated: "Agent dinonaktifkan",
  agent_reactivated: "Agent diaktifkan lagi",
  token_regenerated: "Token diganti",
  token_revoked: "Token dicabut",
  message_sent: "Pesan terkirim",
  task_created: "Tugas dibuat",
  task_claimed: "Tugas diambil",
  task_progress: "Progres tugas",
  progress: "Progres",
  task_completed: "Tugas selesai",
  completed: "Selesai",
  task_failed: "Tugas gagal",
  failed: "Gagal",
  task_cancelled: "Tugas dibatalkan",
  task_requeued: "Tugas diantrekan lagi",
  approval_requested: "Approval diminta",
  approval_decided: "Approval diputuskan",
  project_created: "Proyek dibuat",
  project_status_changed: "Status proyek berubah",
  heartbeat: "Heartbeat",
  oauth_grant: "OAuth terhubung",
  oauth_invite_created: "Invite OAuth dibuat",
  oauth_invite_revoked: "Invite OAuth dicabut",
  system: "Sistem",
};

export function eventTypeLabel(value: string | null | undefined): string {
  if (!value) return "Kejadian";
  return EVENT_TYPE_LABEL[value] ?? value.replace(/_/g, " ");
}
