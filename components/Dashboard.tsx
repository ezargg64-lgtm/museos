"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity as ActivityIcon,
  Bot,
  FolderKanban,
  House,
  ListChecks,
  LogOut,
  MessageSquare,
  MoreHorizontal,
  Plus,
  RefreshCw,
  ShieldCheck,
  KeyRound,
} from "lucide-react";
import { getSupabase, isConfigured, OWNER_ALLOWLIST } from "@/lib/supabase";
import type {
  ActivityItem,
  Agent,
  AgentTokenMeta,
  Approval,
  Channel,
  ChannelMember,
  Message,
  OAuthInviteMeta,
  AgentModelConfig,
  Project,
  ProviderConnection,
  ProjectAgent,
  Task,
  TaskEvent,
  View,
} from "@/lib/types";
import {
  agentPresence,
  formatDateTime,
  generateAgentToken,
  generateInviteCode,
  slugify,
  timeAgo,
  uniqueSlug,
} from "@/lib/utils";
import AgentsView from "./AgentsView";
import ChatView from "./ChatView";
import TasksView from "./TasksView";
import ApprovalsView from "./ApprovalsView";
import ProjectsView from "./ProjectsView";
import ActivityView, { activityActor } from "./ActivityView";
import ProvidersView from "./ProvidersView";
import { EmptyState, Notice, PresenceStatus, TaskStatus } from "./ui";
import AgentAvatar from "./AgentAvatar";

/* ---------------- login / config screens ---------------- */

function ConfigErrorScreen() {
  return (
    <div className="center-screen">
      <div className="login-panel">
        <div className="brand">
          <AgentAvatar slug="muse" status="standby" size={40} />
          <span>
            <span className="brand-name" style={{ display: "block" }}>
              MuseOS
            </span>
            <span className="brand-sub">versi Ezar</span>
          </span>
        </div>
        <h1>Konfigurasi belum diisi</h1>
        <p className="sub">
          Dashboard belum terhubung ke Supabase. Isi dua environment variable
          publik ini lalu restart / redeploy:
        </p>
        <pre className="block">
          {`NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-public-key>`}
        </pre>
        <p className="sub" style={{ marginTop: 16, marginBottom: 0 }}>
          Lihat <strong>.env.example</strong> dan README. Jangan pernah
          menaruh service-role key di browser.
        </p>
      </div>
    </div>
  );
}

function LoginScreen() {
  const supabase = getSupabase();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    if (!supabase) return;
    const normalized = email.trim().toLowerCase();
    setError(null);
    setInfo(null);
    if (!OWNER_ALLOWLIST.includes(normalized)) {
      setError(
        "Email ini tidak ada di allowlist owner MuseOS. Login hanya untuk owner.",
      );
      return;
    }
    setBusy(true);
    const { error: err } = await supabase.auth.signInWithOtp({
      email: normalized,
      options: { shouldCreateUser: true },
    });
    setBusy(false);
    if (err) {
      setError(`Gagal mengirim kode: ${err.message}`);
      return;
    }
    setEmail(normalized);
    setStep("code");
    setInfo(`Kode login dikirim ke ${normalized}. Cek inbox (dan spam).`);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setError(null);
    setBusy(true);
    const { error: err } = await supabase.auth.verifyOtp({
      email,
      token: code.trim(),
      type: "email",
    });
    setBusy(false);
    if (err) {
      setError(`Kode tidak valid atau kedaluwarsa: ${err.message}`);
    }
  }

  return (
    <div className="center-screen">
      <div className="login-panel">
        <div className="brand">
          <AgentAvatar slug="muse" status="standby" size={40} />
          <span>
            <span className="brand-name" style={{ display: "block" }}>
              MuseOS
            </span>
            <span className="brand-sub">versi Ezar</span>
          </span>
        </div>
        <h1>Login owner</h1>
        <p className="sub">
          Control room pribadi untuk agent kamu. Login memakai kode OTP yang
          dikirim ke email owner.
        </p>
        {error ? <Notice kind="error">{error}</Notice> : null}
        {info ? <Notice kind="ok">{info}</Notice> : null}
        {step === "email" ? (
          <form onSubmit={sendCode}>
            <div className="field">
              <label htmlFor="login-email">Email owner</label>
              <input
                id="login-email"
                className="input"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@kamu.com"
                autoFocus
                required
              />
            </div>
            <button
              type="submit"
              className="btn primary full"
              disabled={busy || !email.trim()}
            >
              {busy ? "Mengirim kode…" : "Kirim kode login"}
            </button>
          </form>
        ) : (
          <form onSubmit={verify}>
            <div className="field">
              <label htmlFor="login-code">Kode dari email</label>
              <input
                id="login-code"
                className="input code-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) =>
                  setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 8))
                }
                placeholder="••••••"
                autoFocus
                required
              />
            </div>
            <button
              type="submit"
              className="btn primary full"
              disabled={busy || code.length < 6}
            >
              {busy ? "Memverifikasi…" : "Masuk"}
            </button>
            <div
              className="row-actions"
              style={{ justifyContent: "space-between", marginTop: 12 }}
            >
              <button
                type="button"
                className="btn ghost small"
                onClick={() => {
                  setStep("email");
                  setCode("");
                  setInfo(null);
                }}
              >
                Ganti email
              </button>
              <button
                type="button"
                className="btn ghost small"
                disabled={busy}
                onClick={() => void sendCode()}
              >
                Kirim ulang kode
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function DeniedScreen({ email }: { email: string }) {
  const supabase = getSupabase();
  return (
    <div className="center-screen">
      <div className="login-panel">
        <h1 style={{ marginTop: 0 }}>Akses ditolak</h1>
        <p className="sub">
          Kamu login sebagai <strong>{email}</strong>, tapi email ini tidak ada
          di allowlist owner MuseOS. Keluar lalu login dengan email owner.
        </p>
        <button
          type="button"
          className="btn primary full"
          onClick={() => void supabase?.auth.signOut()}
        >
          <LogOut size={16} /> Keluar
        </button>
      </div>
    </div>
  );
}

/* ---------------- home ---------------- */

function HomeView({ ctx }: { ctx: any }) {
  const { agents, tasks, approvals, projects, activity, now } = ctx;
  const presences = agents.map((a: Agent) => agentPresence(a, tasks, now));
  const counts = {
    standby: presences.filter((p: string) => p === "standby").length,
    busy: presences.filter((p: string) => p === "busy").length,
    waiting: presences.filter((p: string) => p === "waiting_approval")
      .length,
    offline: presences.filter((p: string) => p === "offline").length,
    inactive: presences.filter((p: string) => p === "inactive").length,
  };
  const pendingApprovals = approvals.filter(
    (a: Approval) => a.status === "pending",
  );
  const activeTasks = tasks.filter((t: Task) =>
    ["queued", "running", "waiting_approval"].includes(t.status),
  );
  const failedTasks = tasks.filter((t: Task) => t.status === "failed");
  const activeProjects = projects.filter(
    (p: Project) => p.status === "active",
  );
  const umum = ctx.channels.find(
    (c: Channel) => c.slug === "umum" || c.type === "general",
  );
  const fullyEmpty =
    agents.length === 0 &&
    tasks.length === 0 &&
    approvals.length === 0 &&
    projects.length === 0 &&
    activity.length === 0;
  const urgency: Record<string, number> = {
    waiting_approval: 0,
    busy: 1,
    standby: 2,
    offline: 3,
    inactive: 4,
  };
  const sortedAgents = [...agents].sort(
    (a: Agent, b: Agent) =>
      urgency[agentPresence(a, tasks, now)] -
      urgency[agentPresence(b, tasks, now)],
  );

  return (
    <div>
      <div className="page-head greeting">
        <div>
          <h1>Agent room</h1>
          <p className="sub">
            {counts.standby + counts.busy} agent online
            {counts.waiting > 0
              ? `, ${counts.waiting} menunggu approval`
              : ""}
            .
          </p>
          <div className="status-pills">
            <span className="tag pill-ok">OAuth terhubung</span>
            <span className="tag">
              Provider:{" "}
              {ctx.providers?.length
                ? `${ctx.providers.length} terhubung`
                : "belum diset"}
            </span>
          </div>
        </div>
        <div className="orb" aria-hidden="true" />
        <div className="head-actions">
          {umum ? (
            <button
              type="button"
              className="btn"
              onClick={() => ctx.openChat(umum.id)}
            >
              <MessageSquare size={16} /> Buka #umum
            </button>
          ) : null}
          <button
            type="button"
            className="btn"
            onClick={() => ctx.openCreateTask({})}
          >
            <ListChecks size={16} /> Buat tugas
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              ctx.setView("agents");
              ctx.setShowAddAgent(true);
            }}
          >
            <Plus size={16} /> Add Agent
          </button>
        </div>
      </div>

      {agents.length > 0 ? (
      <div className="count-strip" aria-label="Ringkasan status agent">
        <div className="count-cell">
          <div className="count-num">{counts.standby}</div>
          <div className="count-label">
            <span className="dot standby" aria-hidden="true" /> Online, standby
          </div>
        </div>
        <div className="count-cell">
          <div className="count-num">{counts.busy}</div>
          <div className="count-label">
            <span className="dot busy" aria-hidden="true" /> Sibuk
          </div>
        </div>
        <div className="count-cell">
          <div className="count-num">{counts.waiting}</div>
          <div className="count-label">
            <span className="dot waiting_approval" aria-hidden="true" />{" "}
            Menunggu approval
          </div>
        </div>
        <div className="count-cell">
          <div className="count-num">{counts.offline}</div>
          <div className="count-label">
            <span className="dot offline" aria-hidden="true" /> Offline
          </div>
        </div>
        <div className="count-cell">
          <div className="count-num">{counts.inactive}</div>
          <div className="count-label">
            <span className="dot inactive" aria-hidden="true" /> Nonaktif
          </div>
        </div>
      </div>
      ) : null}

      {agents.length === 0 ? (
        <section className="panel">
          <EmptyState
            title="Belum ada agent"
            body="Tambahkan agent pertama untuk mulai. Kamu mendapat token sekali tampil untuk dipasang di runtime agent."
            action={
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  ctx.setView("agents");
                  ctx.setShowAddAgent(true);
                }}
              >
                <Plus size={16} /> Add Agent
              </button>
            }
          />
        </section>
      ) : (
        <section aria-label="Agent">
          <div className="panel-head" style={{ padding: "0 2px 10px" }}>
            <h2>Agent</h2>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => ctx.setView("agents")}
            >
              Semua agent ({agents.length})
            </button>
          </div>
          <div className="agent-grid">
            {sortedAgents.slice(0, 6).map((agent: Agent, i: number) => (
              <button
                key={agent.id}
                type="button"
                className="agent-card"
                onClick={() => ctx.openAgent(agent.id)}
                onPointerMove={(e) => {
                  if (e.pointerType === "touch") return;
                  const r = e.currentTarget.getBoundingClientRect();
                  const px = (e.clientX - r.left) / r.width;
                  const py = (e.clientY - r.top) / r.height;
                  const x = px - 0.5;
                  const y = py - 0.5;
                  e.currentTarget.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
                  e.currentTarget.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
                  e.currentTarget.style.transform = `rotateY(${x * 14}deg) rotateX(${-y * 14}deg) translateY(-3px)`;
                }}
                onPointerLeave={(e) => {
                  e.currentTarget.style.transform = "";
                  e.currentTarget.style.removeProperty("--mx");
                  e.currentTarget.style.removeProperty("--my");
                }}
              >
                <AgentAvatar
                  slug={agent.slug}
                  status={agentPresence(agent, tasks, now)}
                  size={64}
                  floatDelay={i * 0.7}
                />
                <div className="agent-name">{agent.name}</div>
                <div className="agent-meta">
                  @{agent.slug}, {agent.division || "tanpa divisi"}
                </div>
                <div className="agent-meta">
                  heartbeat {timeAgo(agent.last_heartbeat_at, now)}
                </div>
                <PresenceStatus agent={agent} tasks={tasks} now={now} />
              </button>
            ))}
          </div>
        </section>
      )}

      {fullyEmpty ? (
        <section className="panel">
          <div className="panel-head">
            <h2>Langkah awal</h2>
          </div>
          <div className="panel-body">
            <div className="row">
              <span className="tag">1</span>
              <div className="row-main">
                <div className="row-title">Add Agent</div>
                <div className="row-meta">
                  Buat agent dan salin token sekali tampilnya.
                </div>
              </div>
            </div>
            <div className="row">
              <span className="tag">2</span>
              <div className="row-main">
                <div className="row-title">Pasang token di runtime</div>
                <div className="row-meta">
                  Agent terlihat online setelah heartbeat pertama.
                </div>
              </div>
            </div>
            <div className="row">
              <span className="tag">3</span>
              <div className="row-main">
                <div className="row-title">Kirim pesan atau tugas pertama</div>
                <div className="row-meta">
                  Lewat #umum, DM agent, atau tombol Buat tugas.
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : (
      <div className="home-grid">
        <section
          className={`panel${pendingApprovals.length > 0 ? " urgent" : ""}`}
        >
          <div className="panel-head">
            <h2>Perlu keputusan</h2>
            <span className="tag">{pendingApprovals.length} menunggu</span>
          </div>
          <div className="panel-body">
            {pendingApprovals.length === 0 ? (
              <p className="row-meta" style={{ padding: "12px 0" }}>
                Tidak ada approval menunggu. Aksi sensitif agent akan berhenti
                di sini untuk kamu putuskan.
              </p>
            ) : (
              pendingApprovals.slice(0, 5).map((a: Approval) => (
                <button
                  key={a.id}
                  type="button"
                  className="row"
                  onClick={() => ctx.setView("approvals")}
                >
                  <span className="row-main">
                    <span className="row-title">{a.summary}</span>
                    <span className="row-meta" style={{ display: "block" }}>
                      {ctx.agents.find((x: Agent) => x.id === a.agent_id)
                        ?.name ?? "Agent"}{" "}
                      · {a.action_type} · {formatDateTime(a.requested_at)}
                    </span>
                  </span>
                  <span className="status">
                    <span className="dot pending" aria-hidden="true" />
                    Menunggu keputusan
                  </span>
                </button>
              ))
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Tugas aktif &amp; gagal</h2>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => ctx.setView("tasks")}
            >
              Semua tugas
            </button>
          </div>
          <div className="panel-body">
            {activeTasks.length === 0 && failedTasks.length === 0 ? (
              <p className="row-meta" style={{ padding: "12px 0" }}>
                Tidak ada tugas aktif atau gagal.
              </p>
            ) : (
              [...activeTasks.slice(0, 4), ...failedTasks.slice(0, 2)].map(
                (t: Task) => (
                  <button
                    key={t.id}
                    type="button"
                    className="row"
                    onClick={() => ctx.openTask(t.id)}
                  >
                    <span className="row-main">
                      <span className="row-title">{t.title}</span>
                      <span className="row-meta" style={{ display: "block" }}>
                        {ctx.agents.find(
                          (x: Agent) => x.id === t.assigned_agent_id,
                        )?.name ??
                          (t.assigned_division
                            ? `Divisi ${t.assigned_division}`
                            : "—")}{" "}
                        · {formatDateTime(t.created_at)}
                      </span>
                    </span>
                    <TaskStatus status={t.status} />
                  </button>
                ),
              )
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Proyek aktif</h2>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => ctx.setView("projects")}
            >
              Semua proyek
            </button>
          </div>
          <div className="panel-body">
            {activeProjects.length === 0 ? (
              <p className="row-meta" style={{ padding: "12px 0" }}>
                Belum ada proyek aktif.
              </p>
            ) : (
              activeProjects.slice(0, 5).map((p: Project) => (
                <div className="row" key={p.id}>
                  <div className="row-main">
                    <div className="row-title">{p.name}</div>
                    <div className="row-meta">
                      {
                        tasks.filter(
                          (t: Task) =>
                            t.project_id === p.id &&
                            ["queued", "running", "waiting_approval"].includes(
                              t.status,
                            ),
                        ).length
                      }{" "}
                      tugas terbuka
                    </div>
                  </div>
                  <span className="status">
                    <span className="dot active" aria-hidden="true" />
                    Aktif
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Aktivitas terbaru</h2>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => ctx.setView("activity")}
            >
              Semua aktivitas
            </button>
          </div>
          <div className="panel-body">
            {activity.length === 0 ? (
              <p className="row-meta" style={{ padding: "12px 0" }}>
                Belum ada aktivitas tercatat.
              </p>
            ) : (
              <div className="timeline">
                {activity.slice(0, 5).map((item: ActivityItem) => (
                  <div className="timeline-item" key={item.id}>
                    <p style={{ overflowWrap: "anywhere" }}>{item.summary}</p>
                    <div className="when">
                      {activityActor(ctx, item)} ·{" "}
                      {formatDateTime(item.created_at)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
      )}
    </div>
  );
}

/* ---------------- main dashboard ---------------- */

const NAV: { view: View; label: string; icon: any }[] = [
  { view: "home", label: "Beranda", icon: House },
  { view: "chat", label: "Chat", icon: MessageSquare },
  { view: "agents", label: "Agent", icon: Bot },
  { view: "tasks", label: "Tugas", icon: ListChecks },
  { view: "projects", label: "Proyek", icon: FolderKanban },
  { view: "approvals", label: "Approval", icon: ShieldCheck },
  { view: "activity", label: "Aktivitas", icon: ActivityIcon },
  { view: "providers", label: "Provider", icon: KeyRound },
];

function byTime(a: Message, b: Message): number {
  return (
    Date.parse(a.created_at) - Date.parse(b.created_at) ||
    a.id.localeCompare(b.id)
  );
}

export default function Dashboard() {
  const supabase = useMemo(() => getSupabase(), []);
  const [authLoading, setAuthLoading] = useState(true);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [view, setView] = useState<View>("home");
  const [viewDir, setViewDir] = useState(1);
  const [moreOpen, setMoreOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [agents, setAgents] = useState<Agent[]>([]);
  const [tokens, setTokens] = useState<AgentTokenMeta[]>([]);
  const [invites, setInvites] = useState<OAuthInviteMeta[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [members, setMembers] = useState<ChannelMember[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [messagePreviews, setMessagePreviews] = useState<
    Record<string, Message>
  >({});
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [messagesChannelId, setMessagesChannelId] = useState<string | null>(
    null,
  );
  const [tasks, setTasks] = useState<Task[]>([]);
  const [taskEvents, setTaskEvents] = useState<TaskEvent[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectAgents, setProjectAgents] = useState<ProjectAgent[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [providers, setProviders] = useState<ProviderConnection[]>([]);
  const [providersConfigured, setProvidersConfigured] = useState<boolean | null>(null);
  const [providersError, setProvidersError] = useState<string | null>(null);
  const [modelConfigs, setModelConfigs] = useState<AgentModelConfig[]>([]);

  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(
    null,
  );
  const [chatShowThread, setChatShowThread] = useState(false);
  const [showAddAgent, setShowAddAgent] = useState(false);
  const [tokenOnce, setTokenOnce] = useState<any>(null);
  const [inviteOnce, setInviteOnce] = useState<any>(null);
  const [showCreateTask, setShowCreateTask] = useState(false);
  const [taskPrefill, setTaskPrefill] = useState<any>({});
  const [showCreateProject, setShowCreateProject] = useState(false);

  const allowed =
    userEmail !== null && OWNER_ALLOWLIST.includes(userEmail.toLowerCase());

  useEffect(() => {
    if (!moreOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMoreOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [moreOpen]);

  /* auth session */
  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setUserEmail(data.session?.user?.email ?? null);
      setAuthLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserEmail(session?.user?.email ?? null);
      setAuthLoading(false);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase]);

  const selectedChannelRef = useRef<string | null>(null);
  selectedChannelRef.current = selectedChannelId;
  const messagesChannelRef = useRef<string | null>(null);
  const messagesRequestRef = useRef(0);
  const reloadPromiseRef = useRef<Promise<void> | null>(null);
  const reloadQueued = useRef(false);

  /* fetch with owner JWT; null when session is gone */
  const authedFetch = useCallback(
    async (path: string, init: RequestInit = {}) => {
      if (!supabase) return null;
      const { data } = await supabase.auth.getSession();
      const jwt = data.session?.access_token;
      if (!jwt) return null;
      return fetch(path, {
        ...init,
        headers: {
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          Authorization: `Bearer ${jwt}`,
        },
      });
    },
    [supabase],
  );

  const PAGE = 100;
  /* latest page for one channel; merges so loaded older pages survive */
  const loadChannelMessages = useCallback(
    async (channelId: string) => {
      if (!supabase) return;
      const request = ++messagesRequestRef.current;
      const switching = messagesChannelRef.current !== channelId;
      if (switching) {
        messagesChannelRef.current = channelId;
        setMessagesChannelId(channelId);
        setHasOlderMessages(false);
        setLoadingOlderMessages(false);
      }
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("channel_id", channelId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(PAGE);
      if (error || !data || request !== messagesRequestRef.current) return;
      const page = (data as Message[]).slice().sort(byTime);
      setMessages((prev) => {
        const keep = switching
          ? []
          : prev.filter((m) => m.channel_id === channelId);
        const byId = new Map(keep.map((m) => [m.id, m]));
        for (const m of page) byId.set(m.id, m);
        return [...byId.values()].sort(byTime);
      });
      if (switching) setHasOlderMessages(page.length === PAGE);
      else if (page.length < PAGE) setHasOlderMessages(false);
      const last = page[page.length - 1];
      if (last)
        setMessagePreviews((prev) => ({ ...prev, [channelId]: last }));
    },
    [supabase],
  );

  const loadOlderMessages = useCallback(async () => {
    const channelId = messagesChannelRef.current;
    if (!supabase || !channelId || loadingOlderMessages) return;
    const oldest = messages
      .filter((m) => m.channel_id === channelId)
      .sort(byTime)[0];
    if (!oldest) return;
    const session = messagesRequestRef.current;
    setLoadingOlderMessages(true);
    try {
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("channel_id", channelId)
        .or(
          `created_at.lt.${oldest.created_at},and(created_at.eq.${oldest.created_at},id.lt.${oldest.id})`,
        )
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(PAGE);
      if (
        error ||
        !data ||
        session !== messagesRequestRef.current ||
        messagesChannelRef.current !== channelId
      )
        return;
      const page = (data as Message[]).slice().sort(byTime);
      setHasOlderMessages(page.length === PAGE);
      setMessages((prev) => {
        const byId = new Map(prev.map((m) => [m.id, m]));
        for (const m of page) byId.set(m.id, m);
        return [...byId.values()].sort(byTime);
      });
    } finally {
      setLoadingOlderMessages(false);
    }
  }, [supabase, messages, loadingOlderMessages]);

  /* data loading */
  const reload = useCallback((): Promise<void> => {
    if (!supabase) return Promise.resolve();
    if (reloadPromiseRef.current) {
      reloadQueued.current = true;
      return reloadPromiseRef.current;
    }
    const run = (async () => {
    try {
    const results = await Promise.all([
      supabase.from("agents").select("*").order("created_at"),
      supabase
        .from("agent_tokens")
        .select("id,agent_id,token_prefix,created_at,last_used_at,revoked_at")
        .order("created_at", { ascending: false }),
      supabase
        .from("oauth_agent_invites")
        .select("id,agent_id,expires_at,used_at,revoked_at,created_at")
        .order("created_at", { ascending: false }),
      supabase.from("channels").select("*").order("created_at"),
      supabase.from("channel_members").select("*"),
      supabase
        .from("tasks")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(300),
      supabase
        .from("task_events")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("approvals")
        .select("*")
        .order("requested_at", { ascending: false })
        .limit(200),
      supabase.from("projects").select("*").order("created_at"),
      supabase.from("project_agents").select("*"),
      supabase
        .from("activity_log")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
      supabase.from("agent_model_configs").select("*"),
    ]);
    const [
      agentsRes,
      tokensRes,
      invitesRes,
      channelsRes,
      membersRes,
      tasksRes,
      taskEventsRes,
      approvalsRes,
      projectsRes,
      projectAgentsRes,
      activityRes,
      modelConfigsRes,
    ] = results;
    const firstError = results.find((r) => r.error)?.error;
    setLoadError(
      firstError
        ? `Sebagian data gagal dimuat: ${firstError.message}. Periksa skema/RLS Supabase, lalu muat ulang.`
        : null,
    );
    if (!agentsRes.error) setAgents((agentsRes.data ?? []) as Agent[]);
    if (!tokensRes.error)
      setTokens((tokensRes.data ?? []) as AgentTokenMeta[]);
    if (!invitesRes.error)
      setInvites((invitesRes.data ?? []) as OAuthInviteMeta[]);
    if (!channelsRes.error) setChannels((channelsRes.data ?? []) as Channel[]);
    if (!membersRes.error)
      setMembers((membersRes.data ?? []) as ChannelMember[]);
    // Messages load per channel (latest page + previews), not globally.
    if (!channelsRes.error) {
      const chans = (channelsRes.data ?? []) as Channel[];
      const previews = await Promise.all(
        chans.map((c) =>
          supabase
            .from("messages")
            .select("*")
            .eq("channel_id", c.id)
            .order("created_at", { ascending: false })
            .limit(1),
        ),
      );
      const previewMap: Record<string, Message> = {};
      previews.forEach((r, i) => {
        const last = (r.data?.[0] ?? null) as Message | null;
        if (last) previewMap[chans[i].id] = last;
      });
      setMessagePreviews((prev) => ({ ...prev, ...previewMap }));
      const active =
        chans.find((c) => c.id === selectedChannelRef.current) ??
        chans.find((c) => c.type === "general") ??
        chans[0];
      if (active) await loadChannelMessages(active.id);
    }
    if (!tasksRes.error) setTasks((tasksRes.data ?? []) as Task[]);
    if (!taskEventsRes.error)
      setTaskEvents((taskEventsRes.data ?? []) as TaskEvent[]);
    if (!approvalsRes.error)
      setApprovals((approvalsRes.data ?? []) as Approval[]);
    if (!projectsRes.error) setProjects((projectsRes.data ?? []) as Project[]);
    if (!projectAgentsRes.error)
      setProjectAgents((projectAgentsRes.data ?? []) as ProjectAgent[]);
    if (!activityRes.error)
      setActivity((activityRes.data ?? []) as ActivityItem[]);
    if (!modelConfigsRes.error)
      setModelConfigs((modelConfigsRes.data ?? []) as AgentModelConfig[]);
    // Providers come from the server API (masked metadata only).
    try {
      const res = await authedFetch("/api/providers");
      if (res) {
        const json = await res.json().catch(() => null);
        if (res.ok && json) {
          setProviders((json.providers ?? []) as ProviderConnection[]);
          setProvidersConfigured(json.configured !== false);
          setProvidersError(null);
        } else {
          setProvidersError(
            json?.error ?? "Gagal memuat provider dari server.",
          );
          if (json && typeof json.configured === "boolean") {
            setProvidersConfigured(json.configured);
          }
        }
      }
    } catch {
      setProvidersError("Gagal memuat provider dari server.");
    }
    setLoading(false);
    } finally {
      reloadPromiseRef.current = null;
      if (reloadQueued.current) {
        reloadQueued.current = false;
        await reloadRef.current();
      }
    }
    })();
    reloadPromiseRef.current = run;
    return run;
  }, [supabase, authedFetch, loadChannelMessages]);

  const reloadRef = useRef(reload);
  reloadRef.current = reload;

  useEffect(() => {
    if (!supabase || !allowed) return;
    void reloadRef.current();
    // Realtime is primary; poll is only a 60s fallback.
    const poll = setInterval(() => void reloadRef.current(), 60_000);
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel("museos-dashboard")
      .on(
        "postgres_changes",
        { event: "*", schema: "public" },
        () => {
          if (debounce) clearTimeout(debounce);
          debounce = setTimeout(() => void reloadRef.current(), 600);
        },
      )
      .subscribe();
    return () => {
      clearInterval(poll);
      clearInterval(tick);
      if (debounce) clearTimeout(debounce);
      void supabase.removeChannel(channel);
    };
  }, [supabase, allowed]);

  /* load latest page when the selected channel changes */
  useEffect(() => {
    if (!supabase || !allowed || !selectedChannelId) return;
    if (messagesChannelRef.current === selectedChannelId) return;
    void loadChannelMessages(selectedChannelId);
  }, [supabase, allowed, selectedChannelId, loadChannelMessages]);

  /* helpers */
  const logActivity = useCallback(
    async (
      eventType: string,
      summary: string,
      entityType?: string,
      entityId?: string,
    ) => {
      if (!supabase) return;
      await supabase.from("activity_log").insert({
        actor_type: "owner",
        event_type: eventType,
        entity_type: entityType ?? null,
        entity_id: entityId ?? null,
        summary,
        metadata: {},
      });
    },
    [supabase],
  );

  const pushAgentEvent = useCallback(
    async (event: Record<string, unknown>) => {
      if (!supabase) return null;
      const { error } = await supabase.from("agent_events").insert(event);
      return error ? error.message : null;
    },
    [supabase],
  );

  /* actions */
  const actions = useMemo(
    () => ({
      async addAgent(form: any) {
        if (!supabase) return { error: "Supabase belum terkonfigurasi." };
        setBusy("add-agent");
        setActionError(null);
        try {
          const taken = new Set(agents.map((a) => a.slug));
          let slug = uniqueSlug(slugify(form.name), taken);
          let agent: Agent | null = null;
          let lastError = "";
          for (let attempt = 0; attempt < 5 && !agent; attempt += 1) {
            const { data, error } = await supabase
              .from("agents")
              .insert({
                name: form.name.trim(),
                slug,
                division: form.division?.trim() || null,
                runtime_type: form.runtime_type || null,
                machine_label: form.machine_label?.trim() || null,
                description: form.description?.trim() || null,
                is_active: true,
                runtime_status: "idle",
              })
              .select("*")
              .single();
            if (!error && data) {
              agent = data as Agent;
            } else {
              lastError = error?.message ?? "Gagal membuat agent.";
              if (/duplicate|unique/i.test(lastError)) {
                taken.add(slug);
                slug = uniqueSlug(slugify(form.name), taken);
              } else {
                break;
              }
            }
          }
          if (!agent) return { error: lastError };

          const generated = await generateAgentToken();
          const { error: tokenError } = await supabase
            .from("agent_tokens")
            .insert({
              agent_id: agent.id,
              token_prefix: generated.prefix,
              token_hash: generated.hash,
            });
          if (tokenError) {
            return {
              error: `Agent ${agent.name} dibuat, tapi token gagal disimpan: ${tokenError.message}. Buat token baru dari halaman detail agent.`,
            };
          }

          const warnings: string[] = [];
          // ensure #umum exists
          let umum: Channel | undefined = channels.find(
            (c) => c.slug === "umum" || c.type === "general",
          );
          if (!umum) {
            const { data: existing } = await supabase
              .from("channels")
              .select("*")
              .eq("slug", "umum")
              .maybeSingle();
            if (existing) {
              umum = existing as Channel;
            } else {
              const { data: created, error: umumError } = await supabase
                .from("channels")
                .insert({ name: "umum", slug: "umum", type: "general" })
                .select("*")
                .single();
              if (created) umum = created as Channel;
              else warnings.push(`channel #umum: ${umumError?.message}`);
            }
          }
          if (umum) {
            const { error } = await supabase
              .from("channel_members")
              .insert({ channel_id: umum.id, agent_id: agent.id });
            if (error && !/duplicate|unique/i.test(error.message)) {
              warnings.push(`masuk #umum: ${error.message}`);
            }
          }
          // DM channel
          const channelSlugs = new Set(
            channels.map((c) => c.slug).filter(Boolean) as string[],
          );
          const dmSlug = uniqueSlug(`dm-${agent.slug}`, channelSlugs);
          const { data: dm, error: dmError } = await supabase
            .from("channels")
            .insert({
              name: agent.name,
              slug: dmSlug,
              type: "dm",
              dm_agent_id: agent.id,
            })
            .select("*")
            .single();
          if (dm) {
            const { error } = await supabase
              .from("channel_members")
              .insert({ channel_id: dm.id, agent_id: agent.id });
            if (error && !/duplicate|unique/i.test(error.message)) {
              warnings.push(`anggota DM: ${error.message}`);
            }
          } else {
            warnings.push(`DM channel: ${dmError?.message}`);
          }

          await logActivity(
            "agent_created",
            `Agent ${agent.name} (@${agent.slug}) ditambahkan`,
            "agent",
            agent.id,
          );
          setShowAddAgent(false);
          setSelectedAgentId(agent.id);
          setView("agents");
          setTokenOnce({ token: generated.token, agent, warnings });
          await reloadRef.current();
          return {};
        } finally {
          setBusy(null);
        }
      },

      async regenerateToken(agent: Agent) {
        if (!supabase) return;
        setBusy("token");
        setActionError(null);
        try {
          const nowIso = new Date().toISOString();
          const { error: revokeError } = await supabase
            .from("agent_tokens")
            .update({ revoked_at: nowIso })
            .eq("agent_id", agent.id)
            .is("revoked_at", null);
          if (revokeError) {
            setActionError(
              `Gagal mencabut token lama: ${revokeError.message}`,
            );
            return;
          }
          const generated = await generateAgentToken();
          const { error } = await supabase.from("agent_tokens").insert({
            agent_id: agent.id,
            token_prefix: generated.prefix,
            token_hash: generated.hash,
          });
          if (error) {
            setActionError(`Gagal membuat token baru: ${error.message}`);
            return;
          }
          // A fresh token implies the agent will connect; inactive agents
          // fail token validation, so reactivate alongside regeneration.
          await supabase
            .from("agents")
            .update({ is_active: true })
            .eq("id", agent.id);
          // Self-heal: agents whose first token insert failed never got
          // #umum membership or a DM channel (creation returned early).
          const umum = channels.find(
            (c) => c.slug === "umum" || c.type === "general",
          );
          if (umum) {
            await supabase
              .from("channel_members")
              .upsert(
                { channel_id: umum.id, agent_id: agent.id },
                { onConflict: "channel_id,agent_id", ignoreDuplicates: true },
              );
          }
          const hasDm = channels.some(
            (c) => c.type === "dm" && c.dm_agent_id === agent.id,
          );
          if (!hasDm) {
            const channelSlugs = new Set(
              channels.map((c) => c.slug).filter(Boolean) as string[],
            );
            await supabase.from("channels").insert({
              name: agent.name,
              slug: uniqueSlug(`dm-${agent.slug}`, channelSlugs),
              type: "dm",
              dm_agent_id: agent.id,
            });
          }
          await logActivity(
            "token_regenerated",
            `Token agent ${agent.name} diganti`,
            "agent",
            agent.id,
          );
          setTokenOnce({ token: generated.token, agent, warnings: [] });
          await reloadRef.current();
        } finally {
          setBusy(null);
        }
      },

      async revokeTokens(agent: Agent) {
        if (!supabase) return;
        setBusy("token");
        try {
          const { error } = await supabase
            .from("agent_tokens")
            .update({ revoked_at: new Date().toISOString() })
            .eq("agent_id", agent.id)
            .is("revoked_at", null);
          if (error) {
            setActionError(`Gagal mencabut token: ${error.message}`);
            return;
          }
          await logActivity(
            "token_revoked",
            `Token agent ${agent.name} dicabut`,
            "agent",
            agent.id,
          );
          setFlash(`Token ${agent.name} dicabut.`);
          await reloadRef.current();
        } finally {
          setBusy(null);
        }
      },

      async createInvite(agent: Agent) {
        if (!supabase) return;
        setBusy("invite");
        setActionError(null);
        try {
          const generated = await generateInviteCode();
          const { data, error } = await supabase.rpc("oauth_create_invite", {
            p_code_hash: generated.hash,
            p_agent_id: agent.id,
            p_expires_hours: 24,
          });
          if (error) {
            setActionError(`Gagal membuat invite: ${error.message}`);
            return;
          }
          const result = data as { id: string; expires_at: string };
          setInviteOnce({
            code: generated.code,
            agent,
            inviteId: result.id,
            expiresAt: result.expires_at,
          });
          await reloadRef.current();
        } finally {
          setBusy(null);
        }
      },

      async revokeInvite(invite: OAuthInviteMeta, agent: Agent) {
        if (!supabase) return;
        setBusy("invite");
        setActionError(null);
        try {
          const { error } = await supabase.rpc("oauth_revoke_invite", {
            p_invite_id: invite.id,
          });
          if (error) {
            setActionError(`Gagal mencabut invite: ${error.message}`);
            return;
          }
          setFlash(`Invite untuk ${agent.name} dicabut.`);
          await reloadRef.current();
        } finally {
          setBusy(null);
        }
      },

      async toggleAgentActive(agent: Agent) {
        if (!supabase) return;
        setBusy("agent");
        try {
          const next = !agent.is_active;
          const { error } = await supabase
            .from("agents")
            .update({ is_active: next })
            .eq("id", agent.id);
          if (error) {
            setActionError(`Gagal mengubah status agent: ${error.message}`);
            return;
          }
          await logActivity(
            next ? "agent_reactivated" : "agent_deactivated",
            `Agent ${agent.name} ${next ? "diaktifkan lagi" : "dinonaktifkan"}`,
            "agent",
            agent.id,
          );
          await reloadRef.current();
        } finally {
          setBusy(null);
        }
      },

      async updateAgent(id: string, form: any) {
        if (!supabase) return;
        setBusy("agent");
        try {
          const { error } = await supabase
            .from("agents")
            .update({
              name: form.name.trim(),
              division: form.division?.trim() || null,
              runtime_type: form.runtime_type || null,
              machine_label: form.machine_label?.trim() || null,
              description: form.description?.trim() || null,
            })
            .eq("id", id);
          if (error) {
            setActionError(`Gagal menyimpan agent: ${error.message}`);
            return;
          }
          setFlash("Detail agent disimpan.");
          await reloadRef.current();
        } finally {
          setBusy(null);
        }
      },

      async sendMessage(channel: Channel, body: string) {
        if (!supabase) return { error: "Supabase belum terkonfigurasi." };
        const { data: message, error } = await supabase
          .from("messages")
          .insert({
            channel_id: channel.id,
            sender_type: "owner",
            body,
            message_type: "chat",
          })
          .select("*")
          .single();
        if (error || !message) {
          return { error: `Gagal mengirim pesan: ${error?.message}` };
        }
        const mentionedSlugs = Array.from(
          new Set(
            Array.from(body.matchAll(/@([a-z0-9][a-z0-9-]*)/gi)).map((m) =>
              m[1].toLowerCase(),
            ),
          ),
        );
        const mentioned = agents.filter(
          (a) => a.is_active && mentionedSlugs.includes(a.slug.toLowerCase()),
        );
        for (const agent of mentioned) {
          await supabase.from("message_mentions").insert({
            message_id: message.id,
            agent_id: agent.id,
          });
          await pushAgentEvent({
            agent_id: agent.id,
            event_type: "message_mention",
            channel_id: channel.id,
            message_id: message.id,
            payload: { body, channel_slug: channel.slug },
          });
        }
        if (
          channel.type === "dm" &&
          channel.dm_agent_id &&
          !mentioned.some((a) => a.id === channel.dm_agent_id)
        ) {
          await pushAgentEvent({
            agent_id: channel.dm_agent_id,
            event_type: "dm_message",
            channel_id: channel.id,
            message_id: message.id,
            payload: { body, channel_slug: channel.slug },
          });
        }
        if (mentioned.length || channel.type === "dm") {
          await logActivity(
            "message_sent",
            channel.type === "dm"
              ? `Pesan DM dikirim ke ${
                  agents.find((a) => a.id === channel.dm_agent_id)?.name ??
                  "agent"
                }`
              : `Mention ${mentioned.map((a) => `@${a.slug}`).join(", ")} di #${channel.slug ?? channel.name}`,
            "message",
            message.id,
          );
        }
        await reloadRef.current();
        // Model-backed agents reply server-side; don't block the composer.
        void (async () => {
          try {
            const res = await authedFetch("/api/providers/reply", {
              method: "POST",
              body: JSON.stringify({ message_id: message.id }),
            });
            if (!res) return;
            if (!res.ok) {
              const json = await res.json().catch(() => null);
              // 503 = provider env not set up yet; only surface when a
              // configured agent was actually mentioned or DM'd.
              const mentionedConfigured = agents.some(
                (a) =>
                  a.is_active &&
                  (body.toLowerCase().includes(`@${a.slug}`) ||
                    channel.dm_agent_id === a.id) &&
                  modelConfigs.some(
                    (c) => c.agent_id === a.id && c.auto_reply,
                  ),
              );
              if (mentionedConfigured) {
                setActionError(
                  json?.error ?? "Auto-reply agent gagal dipicu.",
                );
              }
            }
            await reloadRef.current();
          } catch {
            /* reply failures surface as system messages in chat */
          }
        })();
        return {};
      },

      async createTask(form: any) {
        if (!supabase) return { error: "Supabase belum terkonfigurasi." };
        setBusy("create-task");
        try {
          let channelId: string | null = null;
          if (form.project_id) {
            channelId =
              channels.find(
                (c) => c.type === "project" && c.project_id === form.project_id,
              )?.id ?? null;
          } else if (form.assigned_agent_id) {
            channelId =
              channels.find(
                (c) =>
                  c.type === "dm" && c.dm_agent_id === form.assigned_agent_id,
              )?.id ?? null;
          }
          const { data: task, error } = await supabase
            .from("tasks")
            .insert({
              title: form.title.trim(),
              instructions: form.instructions?.trim() || null,
              assigned_agent_id: form.assigned_agent_id || null,
              assigned_division: form.assigned_division?.trim() || null,
              project_id: form.project_id || null,
              channel_id: channelId,
              priority: form.priority || "normal",
              status: "queued",
            })
            .select("*")
            .single();
          if (error || !task) {
            return { error: `Gagal membuat tugas: ${error?.message}` };
          }
          const targets = form.assigned_agent_id
            ? agents.filter((a) => a.id === form.assigned_agent_id)
            : agents.filter(
                (a) =>
                  a.is_active &&
                  a.division &&
                  form.assigned_division &&
                  a.division.toLowerCase() ===
                    String(form.assigned_division).toLowerCase(),
              );
          for (const agent of targets) {
            await pushAgentEvent({
              agent_id: agent.id,
              event_type: "task_assigned",
              channel_id: channelId,
              task_id: task.id,
              payload: { title: task.title },
            });
          }
          await logActivity(
            "task_created",
            `Tugas "${task.title}" dibuat${
              form.assigned_agent_id
                ? ` untuk ${agents.find((a) => a.id === form.assigned_agent_id)?.name ?? "agent"}`
                : form.assigned_division
                  ? ` untuk divisi ${form.assigned_division}`
                  : ""
            }`,
            "task",
            task.id,
          );
          setShowCreateTask(false);
          setSelectedTaskId(task.id);
          setView("tasks");
          await reloadRef.current();
          return {};
        } finally {
          setBusy(null);
        }
      },

      async updateTaskStatus(task: Task, status: string) {
        if (!supabase) return;
        setBusy("task");
        try {
          const patch: Record<string, unknown> = { status };
          if (status === "cancelled")
            patch.completed_at = new Date().toISOString();
          if (status === "queued") {
            patch.completed_at = null;
            patch.error_message = null;
          }
          const { error } = await supabase
            .from("tasks")
            .update(patch)
            .eq("id", task.id);
          if (error) {
            setActionError(`Gagal mengubah tugas: ${error.message}`);
            return;
          }
          if (status === "queued" && task.assigned_agent_id) {
            await pushAgentEvent({
              agent_id: task.assigned_agent_id,
              event_type: "task_assigned",
              channel_id: task.channel_id,
              task_id: task.id,
              payload: { title: task.title, requeued: true },
            });
          }
          await logActivity(
            status === "cancelled" ? "task_cancelled" : "task_requeued",
            `Tugas "${task.title}" ${
              status === "cancelled" ? "dibatalkan" : "diantrekan lagi"
            }`,
            "task",
            task.id,
          );
          await reloadRef.current();
        } finally {
          setBusy(null);
        }
      },

      async decideApproval(
        approval: Approval,
        decision: "approved" | "rejected",
        note: string,
      ) {
        if (!supabase) return;
        setBusy(`approval-${approval.id}`);
        setActionError(null);
        try {
          const { data: updated, error } = await supabase
            .from("approvals")
            .update({
              status: decision,
              owner_note: note.trim() || null,
              decided_at: new Date().toISOString(),
            })
            .eq("id", approval.id)
            .eq("status", "pending")
            .select("*");
          if (error) {
            setActionError(`Gagal memutuskan approval: ${error.message}`);
            return;
          }
          if (!updated?.length) {
            setActionError(
              "Approval ini sudah diputuskan sebelumnya. Muat ulang halaman.",
            );
            await reloadRef.current();
            return;
          }
          if (approval.task_id) {
            const task = tasks.find((t) => t.id === approval.task_id);
            if (task?.status === "waiting_approval") {
              await supabase
                .from("tasks")
                .update({ status: "running" })
                .eq("id", approval.task_id);
            }
          }
          await pushAgentEvent({
            agent_id: approval.agent_id,
            event_type: "approval_decided",
            task_id: approval.task_id,
            approval_id: approval.id,
            payload: { decision, owner_note: note.trim() || null },
          });
          await logActivity(
            "approval_decided",
            `Approval "${approval.summary}" ${
              decision === "approved" ? "disetujui" : "ditolak"
            }`,
            "approval",
            approval.id,
          );
          setFlash(
            decision === "approved"
              ? "Approval disetujui. Agent menerima event keputusan."
              : "Approval ditolak. Agent menerima event keputusan.",
          );
          await reloadRef.current();
        } finally {
          setBusy(null);
        }
      },

      async createProject(form: any) {
        if (!supabase) return { error: "Supabase belum terkonfigurasi." };
        setBusy("create-project");
        try {
          const { data: project, error } = await supabase
            .from("projects")
            .insert({
              name: form.name.trim(),
              description: form.description?.trim() || null,
              status: "active",
            })
            .select("*")
            .single();
          if (error || !project) {
            return { error: `Gagal membuat proyek: ${error?.message}` };
          }
          const warnings: string[] = [];
          const channelSlugs = new Set(
            channels.map((c) => c.slug).filter(Boolean) as string[],
          );
          const slug = uniqueSlug(
            `proyek-${slugify(form.name)}`,
            channelSlugs,
          );
          const { data: channel, error: channelError } = await supabase
            .from("channels")
            .insert({
              name: form.name.trim(),
              slug,
              type: "project",
              project_id: project.id,
            })
            .select("*")
            .single();
          if (!channel) warnings.push(`channel proyek: ${channelError?.message}`);
          for (const agentId of form.agentIds ?? []) {
            const { error: paError } = await supabase
              .from("project_agents")
              .insert({ project_id: project.id, agent_id: agentId });
            if (paError) warnings.push(`anggota proyek: ${paError.message}`);
            if (channel) {
              await supabase.from("channel_members").insert({
                channel_id: channel.id,
                agent_id: agentId,
              });
            }
          }
          await logActivity(
            "project_created",
            `Proyek ${project.name} dibuat`,
            "project",
            project.id,
          );
          if (warnings.length) {
            setActionError(
              `Proyek dibuat, tapi ada yang gagal: ${warnings.join("; ")}`,
            );
          }
          setShowCreateProject(false);
          await reloadRef.current();
          return {};
        } finally {
          setBusy(null);
        }
      },

      async addProvider(form: any) {
        if (!supabase) return { error: "Supabase belum terkonfigurasi." };
        setBusy("provider");
        setActionError(null);
        try {
          const res = await authedFetch("/api/providers", {
            method: "POST",
            body: JSON.stringify(form),
          });
          if (!res) return { error: "Sesi login habis. Login lagi." };
          const json = await res.json().catch(() => null);
          if (!res.ok) {
            return { error: json?.error ?? "Gagal menyimpan provider." };
          }
          setFlash("Provider terhubung. Pilih provider ini di detail agent.");
          await reloadRef.current();
          return {};
        } catch {
          return { error: "Gagal menghubungi server MuseOS." };
        } finally {
          setBusy(null);
        }
      },

      async deleteProvider(provider: ProviderConnection) {
        if (!supabase) return;
        setBusy("provider");
        setActionError(null);
        try {
          const res = await authedFetch(
            `/api/providers?id=${encodeURIComponent(provider.id)}`,
            { method: "DELETE" },
          );
          if (!res) return;
          const json = await res.json().catch(() => null);
          if (!res.ok) {
            setActionError(json?.error ?? "Gagal menghapus provider.");
            return;
          }
          setFlash(`Provider ${provider.name} dihapus.`);
          await reloadRef.current();
        } catch {
          setActionError("Gagal menghubungi server MuseOS.");
        } finally {
          setBusy(null);
        }
      },

      async saveModelConfig(agent: Agent, form: any) {
        if (!supabase) return { error: "Supabase belum terkonfigurasi." };
        setBusy("model-config");
        setActionError(null);
        try {
          const { error } = await supabase
            .from("agent_model_configs")
            .upsert(
              {
                agent_id: agent.id,
                provider_id: form.provider_id || null,
                model: form.model?.trim() || null,
                system_prompt: form.system_prompt?.trim() || null,
                auto_reply: Boolean(form.auto_reply),
              },
              { onConflict: "agent_id" },
            );
          if (error) return { error: `Gagal menyimpan model agent: ${error.message}` };
          await logActivity(
            "agent_model_configured",
            `Model agent ${agent.name} ${form.auto_reply ? "diaktifkan (auto-reply)" : "disimpan"}`,
            "agent",
            agent.id,
          );
          setFlash(`Konfigurasi model ${agent.name} disimpan.`);
          await reloadRef.current();
          return {};
        } catch {
          return { error: "Gagal menghubungi server MuseOS." };
        } finally {
          setBusy(null);
        }
      },

      async updateProjectStatus(project: Project, status: string) {
        if (!supabase) return;
        const { error } = await supabase
          .from("projects")
          .update({ status })
          .eq("id", project.id);
        if (error) {
          setActionError(`Gagal mengubah status proyek: ${error.message}`);
          return;
        }
        await logActivity(
          "project_status_changed",
          `Proyek ${project.name} menjadi ${status}`,
          "project",
          project.id,
        );
        await reloadRef.current();
      },
    }),
    [supabase, agents, channels, tasks, modelConfigs, logActivity, pushAgentEvent, authedFetch],
  );

  const pendingCount = approvals.filter((a) => a.status === "pending").length;

  const ctx = {
    agents,
    tokens,
    invites,
    channels,
    members,
    messages,
    messagePreviews,
    hasOlderMessages,
    messagesChannelId,
    loadingOlderMessages,
    loadOlderMessages,
    tasks,
    taskEvents,
    approvals,
    projects,
    projectAgents,
    activity,
    providers,
    providersConfigured,
    providersError,
    modelConfigs,
    now,
    busy,
    actions,
    view,
    setView: (v: View) => {
      const order = NAV.map((n) => n.view);
      setViewDir(order.indexOf(v) >= order.indexOf(view) ? 1 : -1);
      setView(v);
      setMoreOpen(false);
    },
    selectedAgentId,
    setSelectedAgentId,
    selectedTaskId,
    setSelectedTaskId,
    selectedChannelId,
    setSelectedChannelId,
    chatShowThread,
    setChatShowThread,
    showAddAgent,
    setShowAddAgent,
    tokenOnce,
    setTokenOnce,
    inviteOnce,
    setInviteOnce,
    showCreateTask,
    setShowCreateTask,
    taskPrefill,
    showCreateProject,
    setShowCreateProject,
    openAgent: (id: string) => {
      setSelectedAgentId(id);
      setView("agents");
    },
    openTask: (id: string) => {
      setSelectedTaskId(id);
      setView("tasks");
    },
    openChat: (channelId: string) => {
      setSelectedChannelId(channelId);
      setChatShowThread(true);
      setView("chat");
    },
    openCreateTask: (prefill: any) => {
      setTaskPrefill(prefill ?? {});
      setView("tasks");
      setShowCreateTask(true);
    },
  };

  if (!isConfigured) return <ConfigErrorScreen />;
  if (authLoading) {
    return (
      <div className="center-screen">
        <p className="loading">Memeriksa sesi login…</p>
      </div>
    );
  }
  if (!userEmail) return <LoginScreen />;
  if (!allowed) return <DeniedScreen email={userEmail} />;

  const bottomItems: { view: View; label: string; icon: any }[] = [
    { view: "home", label: "Beranda", icon: House },
    { view: "chat", label: "Chat", icon: MessageSquare },
    { view: "tasks", label: "Tugas", icon: ListChecks },
    { view: "approvals", label: "Approval", icon: ShieldCheck },
  ];
  const moreActive = ["agents", "projects", "activity", "providers"].includes(view);
  const activeBottomIdx =
    moreActive || moreOpen
      ? 4
      : Math.max(
          0,
          bottomItems.findIndex((item) => item.view === view),
        );

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <AgentAvatar slug="muse" status="standby" size={40} />
          <span>
            <span className="brand-name" style={{ display: "block" }}>
              MuseOS
            </span>
            <span className="brand-sub">versi Ezar</span>
          </span>
        </div>
        <nav
          className="nav"
          aria-label="Navigasi utama"
          style={
            {
              "--nav-idx": Math.max(
                0,
                NAV.findIndex((n) => n.view === view),
              ),
            } as CSSProperties
          }
        >
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.view}
                type="button"
                className={`nav-item${view === item.view ? " active" : ""}`}
                onClick={() => ctx.setView(item.view)}
                aria-current={view === item.view ? "page" : undefined}
                aria-label={item.label}
                title={item.label}
              >
                <Icon size={18} />
                {item.label}
                {item.view === "approvals" && pendingCount > 0 ? (
                  <span className="nav-badge">{pendingCount}</span>
                ) : null}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <span className="owner-email">{userEmail}</span>
          <button
            type="button"
            className="btn ghost small"
            style={{ justifyContent: "flex-start" }}
            onClick={() => void reloadRef.current()}
          >
            <RefreshCw size={15} /> Muat ulang data
          </button>
          <button
            type="button"
            className="btn ghost small"
            style={{ justifyContent: "flex-start" }}
            onClick={() => void supabase?.auth.signOut()}
          >
            <LogOut size={15} /> Keluar
          </button>
        </div>
      </aside>

      <main className="main">
        {loadError ? (
          <Notice kind="error">
            {loadError}{" "}
            <button
              type="button"
              className="btn ghost small"
              onClick={() => void reloadRef.current()}
            >
              Coba lagi
            </button>
          </Notice>
        ) : null}
        {actionError ? (
          <Notice kind="error">
            {actionError}{" "}
            <button
              type="button"
              className="btn ghost small"
              onClick={() => setActionError(null)}
            >
              Tutup
            </button>
          </Notice>
        ) : null}
        {flash ? (
          <Notice kind="ok">
            {flash}{" "}
            <button
              type="button"
              className="btn ghost small"
              onClick={() => setFlash(null)}
            >
              Tutup
            </button>
          </Notice>
        ) : null}

        {loading ? (
          <p className="loading">Memuat data MuseOS…</p>
        ) : (
          <div
            key={view}
            className="view-slide"
            style={{ "--slide-dir": viewDir } as CSSProperties}
          >
            {view === "home" ? (
          <HomeView ctx={ctx} />
        ) : view === "chat" ? (
          <ChatView ctx={ctx} />
        ) : view === "agents" ? (
          <AgentsView ctx={ctx} />
        ) : view === "tasks" ? (
          <TasksView ctx={ctx} />
        ) : view === "projects" ? (
          <ProjectsView ctx={ctx} />
        ) : view === "approvals" ? (
          <ApprovalsView ctx={ctx} />
        ) : view === "providers" ? (
          <ProvidersView ctx={ctx} />
        ) : (
              <ActivityView ctx={ctx} />
            )}
          </div>
        )}
      </main>

      {moreOpen ? (
        <>
        <div
          aria-hidden="true"
          onClick={() => setMoreOpen(false)}
          style={{ position: "fixed", inset: 0, zIndex: 54 }}
        />
        <div className="more-menu" role="navigation" aria-label="Menu lainnya">
          {NAV.filter((i) =>
            ["agents", "projects", "activity", "providers"].includes(i.view),
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.view}
                type="button"
                className={`nav-item full${view === item.view ? " active" : ""}`}
                onClick={() => ctx.setView(item.view)}
              >
                <Icon size={18} /> {item.label}
              </button>
            );
          })}
          <div className="owner-email" style={{ padding: "8px 10px" }}>
            {userEmail}
          </div>
          <button
            type="button"
            className="nav-item full"
            onClick={() => void supabase?.auth.signOut()}
          >
            <LogOut size={18} /> Keluar
          </button>
        </div>
        </>
      ) : null}

      <nav
        className="bottom-nav"
        aria-label="Navigasi bawah"
        style={{ "--active-idx": activeBottomIdx } as CSSProperties}
      >
        {bottomItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.view}
              type="button"
              className={view === item.view ? "active" : ""}
              onClick={() => ctx.setView(item.view)}
              aria-current={view === item.view ? "page" : undefined}
                aria-label={item.label}
                title={item.label}
            >
              <Icon size={20} />
              {item.label}
              {item.view === "approvals" && pendingCount > 0 ? (
                <span className="nav-badge">{pendingCount}</span>
              ) : null}
            </button>
          );
        })}
        <button
          type="button"
          className={moreActive || moreOpen ? "active" : ""}
          onClick={() => setMoreOpen(!moreOpen)}
          aria-expanded={moreOpen}
        >
          <MoreHorizontal size={20} />
          Lainnya
        </button>
      </nav>
    </div>
  );
}
