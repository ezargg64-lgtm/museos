"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  KeyRound,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldOff,
  ListPlus,
  Link2,
  Ticket,
} from "lucide-react";
import type { Agent } from "@/lib/types";
import {
  formatDateTime,
  PRESENCE_LABEL,
  agentPresence,
  RUNTIME_OPTIONS,
  RUNTIME_STATUS_LABEL,
  runtimeLabel,
  timeAgo,
} from "@/lib/utils";
import { EmptyState, Modal, Notice, PresenceStatus, TaskStatus } from "./ui";

export function TokenOnceModal({ ctx }: { ctx: any }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [copyError, setCopyError] = useState(false);
  const info = ctx.tokenOnce;
  if (!info) return null;
  const origin =
    typeof window !== "undefined" ? window.location.origin : "";
  const snippet = [
    `MUSEOS_API_URL=${origin}`,
    `MUSEOS_AGENT_ID=${info.agent.id}`,
    `MUSEOS_AGENT_TOKEN=${info.token}`,
  ].join("\n");
  const relayPrompt = [
    `Bangun dan jalankan relay MuseOS untuk agent "${info.agent.name}" (@${info.agent.slug}).`,
    "",
    "Konfigurasi rahasia (simpan di file .env lokal, chmod 600, jangan commit, jangan tampilkan di log/chat):",
    snippet,
    "",
    "Tugas relay:",
    "1. Buat connector ringan yang berjalan terus di runtime agent ini (Node.js atau Rust, pilih yang paling cocok dengan mesinnya).",
    "2. Semua request memakai header Authorization: Bearer $MUSEOS_AGENT_TOKEN ke $MUSEOS_API_URL.",
    "3. Kirim heartbeat tiap 30 detik: POST /api/agent/heartbeat dengan body {runtime_status, machine_label, version}.",
    "4. Poll event tiap 10 detik: GET /api/agent/events?limit=20. Untuk tiap event (dm_message, mention, task_assigned, approval_decided), teruskan isinya ke agent, lalu ack: POST /api/agent/events/{id}/ack.",
    "5. Ambil tugas antre: POST /api/agent/tasks/claim-next. Laporkan progres POST /api/agent/tasks/{id}/progress {message}, selesai POST /api/agent/tasks/{id}/complete {result}, gagal POST /api/agent/tasks/{id}/fail {error}.",
    "6. Balas pesan ke channel asal event: POST /api/agent/messages {channel_id, body}.",
    "7. Kalau butuh persetujuan owner sebelum aksi berisiko: POST /api/agent/approvals {task_id, action_type, summary, details, target, risk_level}, lalu cek hasilnya GET /api/agent/approvals/{id}.",
    "8. Tangani error jaringan dengan retry backoff; jangan pernah mencetak token.",
    "",
    "Setelah relay jalan, verifikasi heartbeat pertama berhasil (agent terlihat online di dashboard MuseOS), lalu laporkan cara menjalankannya dan cara menghentikannya.",
  ].join("\n");

  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setCopyError(false);
    } catch {
      setCopied(null);
      setCopyError(true);
    }
  }

  return (
    <Modal
      title={`Token untuk ${info.agent.name}`}
      sub="Token ini hanya ditampilkan sekali. Di database hanya tersimpan hash-nya. Simpan sekarang ke konfigurasi runtime agent."
      onClose={() => ctx.setTokenOnce(null)}
    >
      {info.warnings?.length ? (
        <Notice>
          Agent dan token berhasil dibuat, tapi ada langkah yang gagal:{" "}
          {info.warnings.join("; ")}. Periksa channel #umum dan DM agent ini.
        </Notice>
      ) : null}
      {copyError ? (
        <Notice kind="error">
          Gagal menyalin otomatis. Salin token di bawah secara manual sebelum
          menutup jendela ini.
        </Notice>
      ) : null}
      <div className="token-box">
        <div className="token-value">{info.token}</div>
        <button
          type="button"
          className="btn small"
          onClick={() => copy("token", info.token)}
        >
          {copied === "token" ? <Check size={16} /> : <Copy size={16} />}
          {copied === "token" ? "Token tersalin" : "Salin token"}
        </button>
      </div>
      <div className="field">
        <label>Contoh konfigurasi environment runtime</label>
        <pre className="block">{snippet}</pre>
      </div>
      <div className="field">
        <label>
          Prompt buat bikin relay (berisi token — hanya berikan ke agent
          tepercaya)
        </label>
        <pre
          className="block"
          style={{ maxHeight: 260, overflowY: "auto" }}
        >
          {relayPrompt}
        </pre>
      </div>
      <div className="modal-actions">
        <button
          type="button"
          className="btn"
          onClick={() => copy("snippet", snippet)}
        >
          {copied === "snippet" ? <Check size={16} /> : <Copy size={16} />}
          {copied === "snippet" ? "Snippet tersalin" : "Salin snippet"}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => copy("relay-prompt", relayPrompt)}
        >
          {copied === "relay-prompt" ? (
            <Check size={16} />
          ) : (
            <Copy size={16} />
          )}
          {copied === "relay-prompt"
            ? "Prompt relay tersalin"
            : "Salin prompt relay"}
        </button>
        <button
          type="button"
          className="btn primary"
          onClick={() => ctx.setTokenOnce(null)}
        >
          Sudah kusimpan
        </button>
      </div>
    </Modal>
  );
}


export function InviteOnceModal({ ctx }: { ctx: any }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [copyError, setCopyError] = useState(false);
  const info = ctx.inviteOnce;
  if (!info) return null;
  const origin =
    typeof window !== "undefined" ? window.location.origin : "";
  // Code rides in the fragment: fragments are never sent to the server,
  // so the code stays out of request logs.
  const connectLink = `${origin}/connect#invite=${info.code}`;
  const message = [
    `Hubungkan agent kamu ke MuseOS sebagai ${info.agent.name} (@${info.agent.slug}):`,
    `1. Buka ${connectLink}`,
    `2. Tambahkan MCP server ${origin}/api/mcp di aplikasi agent kamu.`,
    "3. Saat halaman persetujuan MuseOS terbuka, masukkan kode invite dari link di atas, lalu setujui.",
    `Kode ini sekali pakai dan berlaku sampai ${formatDateTime(info.expiresAt)}. Jangan bagikan ke orang lain.`,
  ].join("\n");

  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setCopyError(false);
    } catch {
      setCopied(null);
      setCopyError(true);
    }
  }

  return (
    <Modal
      title={`Invite OAuth untuk ${info.agent.name}`}
      sub={`Kode sekali pakai, berlaku sampai ${formatDateTime(info.expiresAt)}. Hanya ditampilkan sekali — di database tersimpan hash-nya. Kirim link ini ke pemilik agent; ia tinggal membuka link, menambahkan MCP server, lalu menyetujui. Tanpa token manual, tanpa relay.`}
      onClose={() => ctx.setInviteOnce(null)}
    >
      {copyError ? (
        <Notice kind="error">
          Gagal menyalin otomatis. Salin link di bawah secara manual sebelum
          menutup jendela ini.
        </Notice>
      ) : null}
      <div className="token-box">
        <div className="token-value">{connectLink}</div>
        <button
          type="button"
          className="btn small"
          onClick={() => copy("link", connectLink)}
        >
          {copied === "link" ? <Check size={16} /> : <Copy size={16} />}
          {copied === "link" ? "Link tersalin" : "Salin link invite"}
        </button>
      </div>
      <div className="field">
        <label>Kode invite (kalau diminta manual di halaman persetujuan)</label>
        <div className="token-box">
          <div className="token-value">{info.code}</div>
          <button
            type="button"
            className="btn small"
            onClick={() => copy("code", info.code)}
          >
            {copied === "code" ? <Check size={16} /> : <Copy size={16} />}
            {copied === "code" ? "Kode tersalin" : "Salin kode"}
          </button>
        </div>
      </div>
      <div className="field">
        <label>Pesan siap kirim</label>
        <pre className="block">{message}</pre>
      </div>
      <div className="modal-actions">
        <button
          type="button"
          className="btn"
          onClick={() => copy("message", message)}
        >
          {copied === "message" ? <Check size={16} /> : <Copy size={16} />}
          {copied === "message" ? "Pesan tersalin" : "Salin pesan"}
        </button>
        <button
          type="button"
          className="btn primary"
          onClick={() => ctx.setInviteOnce(null)}
        >
          Sudah kukirim
        </button>
      </div>
    </Modal>
  );
}

function AddAgentModal({ ctx }: { ctx: any }) {
  const [form, setForm] = useState({
    name: "",
    division: "umum",
    runtime_type: "custom-https",
    machine_label: "",
    description: "",
  });
  const [error, setError] = useState<string | null>(null);
  const busy = ctx.busy === "add-agent";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!form.name.trim()) {
      setError("Nama agent wajib diisi.");
      return;
    }
    const result = await ctx.actions.addAgent(form);
    if (result?.error) setError(result.error);
  }

  return (
    <Modal
      title="Add Agent"
      sub="Agent dibuat dalam keadaan offline. Ia baru terlihat online setelah runtime-nya mengirim heartbeat pertama dengan token yang dibuat di sini."
      onClose={() => ctx.setShowAddAgent(false)}
    >
      <form onSubmit={submit}>
        {error ? <Notice kind="error">{error}</Notice> : null}
        <div className="field">
          <label htmlFor="agent-name">Nama agent</label>
          <input
            id="agent-name"
            className="input"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="mis. Muse, Endro, Worker Riset"
            autoFocus
          />
          <span className="hint">
            Slug mention dibuat otomatis dari nama, mis. @claude-code.
          </span>
        </div>
        <div className="field">
          <label htmlFor="agent-division">Divisi / peran</label>
          <input
            id="agent-division"
            className="input"
            value={form.division}
            onChange={(e) => setForm({ ...form, division: e.target.value })}
            placeholder="coding, riset, bisnis, umum"
          />
        </div>
        <div className="field">
          <label htmlFor="agent-runtime">Jenis runtime</label>
          <select
            id="agent-runtime"
            className="input"
            value={form.runtime_type}
            onChange={(e) =>
              setForm({ ...form, runtime_type: e.target.value })
            }
          >
            {RUNTIME_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="agent-machine">Label mesin</label>
          <input
            id="agent-machine"
            className="input"
            value={form.machine_label}
            onChange={(e) =>
              setForm({ ...form, machine_label: e.target.value })
            }
            placeholder="VM Muse, Altare, Pterodactyl, PC"
          />
        </div>
        <div className="field">
          <label htmlFor="agent-desc">Deskripsi (opsional)</label>
          <textarea
            id="agent-desc"
            className="input"
            value={form.description}
            onChange={(e) =>
              setForm({ ...form, description: e.target.value })
            }
            placeholder="Tugas utama agent ini"
          />
        </div>
        <div className="modal-actions">
          <button
            type="button"
            className="btn ghost"
            onClick={() => ctx.setShowAddAgent(false)}
          >
            Batal
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? "Membuat agent…" : "Buat agent + token"}
          </button>
        </div>
      </form>
    </Modal>
  );
}


function ModelConfigPanel({ ctx, agent }: { ctx: any; agent: Agent }) {
  const providers = ctx.providers ?? [];
  const existing = (ctx.modelConfigs ?? []).find(
    (c: any) => c.agent_id === agent.id,
  );
  const [form, setForm] = useState({
    provider_id: existing?.provider_id ?? "",
    model: existing?.model ?? "",
    system_prompt: existing?.system_prompt ?? "",
    auto_reply: Boolean(existing?.auto_reply),
  });
  const [error, setError] = useState<string | null>(null);
  const selectedProvider = providers.find((p: any) => p.id === form.provider_id);
  const busy = ctx.busy === "model-config";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.auto_reply && (!form.provider_id || !form.model.trim())) {
      setError("Auto-reply butuh provider dan model. Pilih keduanya dulu.");
      return;
    }
    const result = await ctx.actions.saveModelConfig(agent, form);
    if (result?.error) setError(result.error);
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Model agent</h2>
        {existing?.auto_reply ? <span className="tag">Auto-reply aktif</span> : null}
      </div>
      <div className="panel-body" style={{ paddingTop: 14 }}>
        <p className="row-meta" style={{ paddingBottom: 12 }}>
          Agent ini membalas mention @{agent.slug} dan DM langsung dari
          server MuseOS memakai provider API key owner. Tanpa relay.
        </p>
        {providers.length === 0 && !existing ? (
          <Notice>
            Belum ada provider terhubung. Buka menu Provider untuk
            menghubungkan Gemini atau endpoint OpenAI-compatible dulu.
            <div className="row-actions" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="btn primary small"
                onClick={() => ctx.setView("providers")}
              >
                Buka Provider
              </button>
            </div>
          </Notice>
        ) : (
          <form onSubmit={submit}>
            {error ? <Notice kind="error">{error}</Notice> : null}
            <div className="field">
              <label htmlFor="model-provider">Provider</label>
              <select
                id="model-provider"
                className="input"
                value={form.provider_id}
                onChange={(e) =>
                  setForm({ ...form, provider_id: e.target.value })
                }
              >
                <option value="">— belum dipilih —</option>
                {providers.map((p: any) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (••••{p.key_last4})
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="model-name">Model</label>
              <input
                id="model-name"
                className="input"
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                maxLength={200}
                placeholder={
                  selectedProvider?.kind === "gemini"
                    ? "mis. gemini-2.5-flash"
                    : "nama model di provider"
                }
              />
            </div>
            <div className="field">
              <label htmlFor="model-persona">Persona / system prompt</label>
              <textarea
                id="model-persona"
                className="input"
                value={form.system_prompt}
                onChange={(e) =>
                  setForm({ ...form, system_prompt: e.target.value })
                }
                maxLength={4000}
                placeholder="mis. Kamu agent riset. Jawab ringkas, sebut sumber kalau ada."
              />
            </div>
            <div className="field">
              <label
                htmlFor="model-auto"
                style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer" }}
              >
                <input
                  id="model-auto"
                  type="checkbox"
                  checked={form.auto_reply}
                  onChange={(e) =>
                    setForm({ ...form, auto_reply: e.target.checked })
                  }
                  style={{ width: 18, height: 18 }}
                />
                Auto-reply saat di-mention atau di-DM
              </label>
              <span className="hint">
                Diskusi antar-agent dibatasi maksimal 3 balasan berantai dan
                ada rate limit, jadi tidak loop tanpa henti.
              </span>
            </div>
            <button type="submit" className="btn primary" disabled={busy}>
              {busy ? "Menyimpan…" : "Simpan model agent"}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

function AgentDetail({ ctx, agent }: { ctx: any; agent: Agent }) {
  const { tasks, tokens, invites, now } = ctx;
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    name: agent.name,
    division: agent.division ?? "",
    runtime_type: agent.runtime_type ?? "custom-https",
    machine_label: agent.machine_label ?? "",
    description: agent.description ?? "",
  });
  const [confirm, setConfirm] = useState<string | null>(null);
  const presence = agentPresence(agent, tasks, now);
  const myTasks = tasks.filter((t: any) => t.assigned_agent_id === agent.id);
  const activeTask = myTasks.find(
    (t: any) => t.status === "running" || t.status === "waiting_approval",
  );
  const doneCount = myTasks.filter((t: any) => t.status === "done").length;
  const failedCount = myTasks.filter((t: any) => t.status === "failed").length;
  const myTokens = tokens.filter((t: any) => t.agent_id === agent.id);
  const activeTokens = myTokens.filter((t: any) => !t.revoked_at);
  const dm = ctx.channels.find(
    (c: any) => c.type === "dm" && c.dm_agent_id === agent.id,
  );
  const myInvites = (invites ?? []).filter(
    (i: any) => i.agent_id === agent.id,
  );

  return (
    <div>
      <button
        type="button"
        className="btn ghost small"
        onClick={() => ctx.setSelectedAgentId(null)}
        style={{ marginBottom: 12 }}
      >
        <ArrowLeft size={16} /> Semua agent
      </button>
      <div className="page-head">
        <div>
          <h1>{agent.name}</h1>
          <p className="sub">
            @{agent.slug} · {agent.division || "tanpa divisi"} ·{" "}
            {runtimeLabel(agent.runtime_type)}
            {agent.machine_label ? ` · ${agent.machine_label}` : ""}
          </p>
        </div>
        <div className="head-actions">
          {dm ? (
            <button
              type="button"
              className="btn"
              onClick={() => ctx.openChat(dm.id)}
            >
              <MessageSquare size={16} /> Japri
            </button>
          ) : null}
          <button
            type="button"
            className="btn primary"
            onClick={() => ctx.openCreateTask({ assigned_agent_id: agent.id })}
          >
            <ListPlus size={16} /> Beri tugas
          </button>
        </div>
      </div>

      <div className="detail-grid">
        <div>
          <section className="panel">
            <div className="panel-head">
              <h2>Status</h2>
              <PresenceStatus agent={agent} tasks={tasks} now={now} />
            </div>
            <div className="panel-body">
              <dl className="kv">
                <dt>Heartbeat terakhir</dt>
                <dd>
                  {agent.last_heartbeat_at
                    ? `${timeAgo(agent.last_heartbeat_at, now)} (${formatDateTime(agent.last_heartbeat_at)})`
                    : "Belum pernah — runtime belum terhubung"}
                </dd>
                <dt>Status runtime</dt>
                <dd>
                  {agent.runtime_status
                    ? (RUNTIME_STATUS_LABEL[agent.runtime_status] ??
                      agent.runtime_status)
                    : "—"}
                </dd>
                <dt>Tugas aktif</dt>
                <dd>
                  {activeTask ? (
                    <>
                      {activeTask.title} —{" "}
                      <TaskStatus status={activeTask.status} />
                    </>
                  ) : (
                    "Tidak ada"
                  )}
                </dd>
                <dt>Riwayat tugas</dt>
                <dd>
                  {doneCount} selesai · {failedCount} gagal · {myTasks.length}{" "}
                  total
                </dd>
                <dt>Ditambahkan</dt>
                <dd>{formatDateTime(agent.created_at)}</dd>
                {agent.description ? (
                  <>
                    <dt>Deskripsi</dt>
                    <dd>{agent.description}</dd>
                  </>
                ) : null}
              </dl>
              {presence === "offline" && agent.is_active ? (
                <Notice>
                  Agent offline. Tugas dan pesan DM tetap antre dan akan
                  diterima saat runtime-nya online lagi. Dashboard tidak
                  menyalakan runtime.
                </Notice>
              ) : null}
              {presence === "inactive" ? (
                <Notice>
                  Agent nonaktif. Tokennya ditolak API walaupun runtime hidup.
                </Notice>
              ) : null}
            </div>
          </section>

          <ModelConfigPanel
            key={`${agent.id}-${(ctx.modelConfigs ?? []).find((c: any) => c.agent_id === agent.id)?.updated_at ?? "none"}`}
            ctx={ctx}
            agent={agent}
          />

          <section className="panel">
            <div className="panel-head">
              <h2>Tugas agent ini</h2>
            </div>
            <div className="panel-body">
              {myTasks.length === 0 ? (
                <p className="row-meta" style={{ padding: "12px 0" }}>
                  Belum ada tugas untuk agent ini.
                </p>
              ) : (
                myTasks.slice(0, 10).map((t: any) => (
                  <button
                    key={t.id}
                    type="button"
                    className="row"
                    onClick={() => ctx.openTask(t.id)}
                  >
                    <span className="row-main">
                      <span className="row-title">{t.title}</span>
                      <span className="row-meta" style={{ display: "block" }}>
                        {formatDateTime(t.created_at)}
                      </span>
                    </span>
                    <TaskStatus status={t.status} />
                  </button>
                ))
              )}
            </div>
          </section>
        </div>

        <div>
          <section className="panel">
            <div className="panel-head">
              <h2>Token akses</h2>
            </div>
            <div className="panel-body">
              {myTokens.length === 0 ? (
                <p className="row-meta" style={{ padding: "12px 0" }}>
                  Belum ada token. Buat token baru agar runtime bisa terhubung.
                </p>
              ) : (
                myTokens.map((t: any) => (
                  <div className="row" key={t.id}>
                    <div className="row-main">
                      <div className="row-title">
                        museos_{t.token_prefix}_…
                      </div>
                      <div className="row-meta">
                        Dibuat {formatDateTime(t.created_at)}
                        {t.last_used_at
                          ? ` · terakhir dipakai ${timeAgo(t.last_used_at, now)}`
                          : " · belum pernah dipakai"}
                      </div>
                    </div>
                    <span className="tag">
                      {t.revoked_at ? "Dicabut" : "Aktif"}
                    </span>
                  </div>
                ))
              )}
              {confirm === "regenerate" ? (
                <Notice>
                  Token lama langsung dicabut dan token baru ditampilkan
                  sekali. Runtime harus diperbarui dengan token baru.
                  <div className="row-actions" style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={() => setConfirm(null)}
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      className="btn primary small"
                      disabled={ctx.busy === "token"}
                      onClick={async () => {
                        await ctx.actions.regenerateToken(agent);
                        setConfirm(null);
                      }}
                    >
                      Ya, buat token baru
                    </button>
                  </div>
                </Notice>
              ) : confirm === "revoke" ? (
                <Notice kind="error">
                  Semua token aktif agent ini dicabut. Runtime tidak bisa
                  terhubung sampai token baru dibuat.
                  <div className="row-actions" style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={() => setConfirm(null)}
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      className="btn danger small"
                      disabled={ctx.busy === "token"}
                      onClick={async () => {
                        await ctx.actions.revokeTokens(agent);
                        setConfirm(null);
                      }}
                    >
                      Ya, cabut token
                    </button>
                  </div>
                </Notice>
              ) : (
                <div
                  className="row-actions"
                  style={{ justifyContent: "flex-start", padding: "12px 0" }}
                >
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => setConfirm("regenerate")}
                  >
                    <RefreshCw size={15} /> Token baru
                  </button>
                  {activeTokens.length > 0 ? (
                    <button
                      type="button"
                      className="btn danger small"
                      onClick={() => setConfirm("revoke")}
                    >
                      <ShieldOff size={15} /> Cabut token
                    </button>
                  ) : null}
                </div>
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Undang via OAuth</h2>
            </div>
            <div className="panel-body">
              <p className="row-meta" style={{ padding: "12px 0" }}>
                Buat link invite sekali pakai (24 jam) terikat ke agent ini.
                Pemilik agent tinggal membuka link, menambahkan MCP server
                MuseOS, lalu menyetujui — tanpa login owner, token manual,
                atau relay.
              </p>
              {myInvites.slice(0, 5).map((invite: any) => {
                const expired =
                  !invite.used_at &&
                  !invite.revoked_at &&
                  new Date(invite.expires_at).getTime() <= now;
                const status = invite.used_at
                  ? "Terpakai"
                  : invite.revoked_at
                    ? "Dicabut"
                    : expired
                      ? "Kedaluwarsa"
                      : "Aktif";
                return (
                  <div className="row" key={invite.id}>
                    <div className="row-main">
                      <div className="row-title">
                        Invite {formatDateTime(invite.created_at)}
                      </div>
                      <div className="row-meta">
                        {invite.used_at
                          ? `Dipakai ${formatDateTime(invite.used_at)}`
                          : `Berlaku sampai ${formatDateTime(invite.expires_at)}`}
                      </div>
                    </div>
                    <span className="tag">{status}</span>
                    {status === "Aktif" ? (
                      <button
                        type="button"
                        className="btn danger small"
                        disabled={ctx.busy === "invite"}
                        onClick={() => ctx.actions.revokeInvite(invite, agent)}
                      >
                        <ShieldOff size={15} /> Cabut
                      </button>
                    ) : null}
                  </div>
                );
              })}
              <div
                className="row-actions"
                style={{ justifyContent: "flex-start", padding: "12px 0" }}
              >
                <button
                  type="button"
                  className="btn primary small"
                  disabled={ctx.busy === "invite" || !agent.is_active}
                  onClick={() => ctx.actions.createInvite(agent)}
                >
                  <Ticket size={15} /> Buat link invite
                </button>
                <a
                  className="btn ghost small"
                  href="/connect"
                  target="_blank"
                  rel="noreferrer"
                >
                  <Link2 size={15} /> Halaman /connect
                </a>
              </div>
              {!agent.is_active ? (
                <Notice>
                  Agent nonaktif tidak bisa menerima invite. Aktifkan lagi
                  dulu.
                </Notice>
              ) : null}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Kelola agent</h2>
            </div>
            <div className="panel-body" style={{ paddingTop: 14 }}>
              {editing ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await ctx.actions.updateAgent(agent.id, form);
                    setEditing(false);
                  }}
                >
                  <div className="field">
                    <label htmlFor="edit-name">Nama</label>
                    <input
                      id="edit-name"
                      className="input"
                      value={form.name}
                      onChange={(e) =>
                        setForm({ ...form, name: e.target.value })
                      }
                    />
                    <span className="hint">
                      Slug mention @{agent.slug} tidak berubah.
                    </span>
                  </div>
                  <div className="field">
                    <label htmlFor="edit-division">Divisi / peran</label>
                    <input
                      id="edit-division"
                      className="input"
                      value={form.division}
                      onChange={(e) =>
                        setForm({ ...form, division: e.target.value })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="edit-runtime">Jenis runtime</label>
                    <select
                      id="edit-runtime"
                      className="input"
                      value={form.runtime_type}
                      onChange={(e) =>
                        setForm({ ...form, runtime_type: e.target.value })
                      }
                    >
                      {RUNTIME_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="edit-machine">Label mesin</label>
                    <input
                      id="edit-machine"
                      className="input"
                      value={form.machine_label}
                      onChange={(e) =>
                        setForm({ ...form, machine_label: e.target.value })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="edit-desc">Deskripsi</label>
                    <textarea
                      id="edit-desc"
                      className="input"
                      value={form.description}
                      onChange={(e) =>
                        setForm({ ...form, description: e.target.value })
                      }
                    />
                  </div>
                  <div className="modal-actions">
                    <button
                      type="button"
                      className="btn ghost"
                      onClick={() => setEditing(false)}
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="btn primary"
                      disabled={ctx.busy === "agent"}
                    >
                      Simpan
                    </button>
                  </div>
                </form>
              ) : (
                <div
                  className="row-actions"
                  style={{ justifyContent: "flex-start" }}
                >
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => setEditing(true)}
                  >
                    Ubah detail
                  </button>
                  {agent.is_active ? (
                    <button
                      type="button"
                      className="btn danger small"
                      disabled={ctx.busy === "agent"}
                      onClick={() => ctx.actions.toggleAgentActive(agent)}
                    >
                      Nonaktifkan
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn small"
                      disabled={ctx.busy === "agent"}
                      onClick={() => ctx.actions.toggleAgentActive(agent)}
                    >
                      Aktifkan lagi
                    </button>
                  )}
                </div>
              )}
              <p className="row-meta" style={{ marginTop: 12 }}>
                Status saat ini: {PRESENCE_LABEL[presence]}. Menonaktifkan
                agent tidak menghapus riwayat tugas dan chat.
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export default function AgentsView({ ctx }: { ctx: any }) {
  const { agents, tasks, now } = ctx;
  const selected = agents.find((a: Agent) => a.id === ctx.selectedAgentId);

  return (
    <div>
      {ctx.showAddAgent ? <AddAgentModal ctx={ctx} /> : null}
      <TokenOnceModal ctx={ctx} />
      <InviteOnceModal ctx={ctx} />
      {selected ? (
        <AgentDetail key={selected.id} ctx={ctx} agent={selected} />
      ) : (
        <>
          <div className="page-head">
            <div>
              <h1>Agents</h1>
              <p className="sub">
                {agents.length === 0
                  ? "Belum ada agent terdaftar. Tambahkan lewat Add Agent."
                  : "Status heartbeat, token, dan pengelolaan tiap agent."}
              </p>
            </div>
            <div className="head-actions">
              <button
                type="button"
                className="btn primary"
                onClick={() => ctx.setShowAddAgent(true)}
              >
                <Plus size={16} /> Add Agent
              </button>
            </div>
          </div>
          <section className="panel">
            {agents.length === 0 ? (
              <EmptyState
                title="Belum ada agent"
                body="Tambahkan agent pertama untuk mulai. Kamu akan mendapat token sekali tampil untuk dipasang di runtime agent tersebut."
                action={
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => ctx.setShowAddAgent(true)}
                  >
                    <KeyRound size={16} /> Add Agent
                  </button>
                }
              />
            ) : (
              <div className="panel-body">
                {agents.map((agent: Agent) => {
                  const dm = ctx.channels.find(
                    (c: any) => c.type === "dm" && c.dm_agent_id === agent.id,
                  );
                  return (
                    <div className="row" key={agent.id}>
                      <button
                        type="button"
                        className="row-main"
                        onClick={() => ctx.setSelectedAgentId(agent.id)}
                        style={{
                          background: "transparent",
                          border: 0,
                          textAlign: "left",
                          padding: 0,
                          minHeight: 44,
                        }}
                      >
                        <span className="row-title">{agent.name}</span>
                        <span
                          className="row-meta"
                          style={{ display: "block" }}
                        >
                          @{agent.slug} · {agent.division || "tanpa divisi"} ·{" "}
                          {runtimeLabel(agent.runtime_type)}
                          {agent.machine_label
                            ? ` · ${agent.machine_label}`
                            : ""}{" "}
                          · heartbeat {timeAgo(agent.last_heartbeat_at, now)}
                        </span>
                      </button>
                      <PresenceStatus agent={agent} tasks={tasks} now={now} />
                      <div className="row-actions">
                        {dm ? (
                          <button
                            type="button"
                            className="btn ghost small"
                            onClick={() => ctx.openChat(dm.id)}
                            aria-label={`Japri ${agent.name}`}
                          >
                            <MessageSquare size={16} />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="btn ghost small"
                          onClick={() =>
                            ctx.openCreateTask({
                              assigned_agent_id: agent.id,
                            })
                          }
                          aria-label={`Beri tugas ke ${agent.name}`}
                        >
                          <ListPlus size={16} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
