"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import type { Agent, Project, Task } from "@/lib/types";
import {
  APPROVAL_STATUS_LABEL,
  eventTypeLabel,
  formatDateTime,
  PRIORITY_LABEL,
  TASK_STATUS_LABEL,
} from "@/lib/utils";
import { EmptyState, Modal, Notice, TaskStatus } from "./ui";

const STATUS_FILTERS = [
  "all",
  "queued",
  "running",
  "waiting_approval",
  "done",
  "failed",
  "cancelled",
];

export function CreateTaskModal({ ctx }: { ctx: any }) {
  const { agents, projects } = ctx;
  const divisions = Array.from(
    new Set(
      agents.map((a: Agent) => a.division).filter(Boolean) as string[],
    ),
  );
  const [form, setForm] = useState({
    title: ctx.taskPrefill?.title ?? "",
    instructions: ctx.taskPrefill?.instructions ?? "",
    target_type: ctx.taskPrefill?.assigned_agent_id ? "agent" : "agent",
    assigned_agent_id:
      ctx.taskPrefill?.assigned_agent_id ?? agents[0]?.id ?? "",
    assigned_division: divisions[0] ?? "",
    project_id: ctx.taskPrefill?.project_id ?? "",
    priority: "normal",
  });
  const [error, setError] = useState<string | null>(null);
  const busy = ctx.busy === "create-task";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!form.title.trim()) {
      setError("Judul tugas wajib diisi.");
      return;
    }
    if (form.target_type === "agent" && !form.assigned_agent_id) {
      setError("Pilih agent tujuan, atau tambahkan agent dulu.");
      return;
    }
    if (form.target_type === "division" && !form.assigned_division.trim()) {
      setError("Isi divisi tujuan.");
      return;
    }
    const result = await ctx.actions.createTask({
      title: form.title,
      instructions: form.instructions,
      assigned_agent_id:
        form.target_type === "agent" ? form.assigned_agent_id : null,
      assigned_division:
        form.target_type === "division" ? form.assigned_division : null,
      project_id: form.project_id || null,
      priority: form.priority,
    });
    if (result?.error) setError(result.error);
  }

  return (
    <Modal
      title="Buat tugas"
      sub="Tugas untuk agent yang sedang offline tetap antre dan diambil saat agent online."
      onClose={() => ctx.setShowCreateTask(false)}
    >
      <form onSubmit={submit}>
        {error ? <Notice kind="error">{error}</Notice> : null}
        <div className="field">
          <label htmlFor="task-title">Judul tugas</label>
          <input
            id="task-title"
            className="input"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="mis. Riset harga VPS murah"
            autoFocus
          />
        </div>
        <div className="field">
          <label htmlFor="task-instructions">Instruksi lengkap</label>
          <textarea
            id="task-instructions"
            className="input"
            value={form.instructions}
            onChange={(e) =>
              setForm({ ...form, instructions: e.target.value })
            }
            placeholder="Apa yang harus dikerjakan, batasan, dan hasil yang diharapkan"
          />
        </div>
        <div className="field">
          <label htmlFor="task-target-type">Tujuan tugas</label>
          <select
            id="task-target-type"
            className="input"
            value={form.target_type}
            onChange={(e) =>
              setForm({ ...form, target_type: e.target.value })
            }
          >
            <option value="agent">Agent tertentu</option>
            <option value="division">Divisi</option>
          </select>
        </div>
        {form.target_type === "agent" ? (
          <div className="field">
            <label htmlFor="task-agent">Agent</label>
            {agents.length ? (
              <select
                id="task-agent"
                className="input"
                value={form.assigned_agent_id}
                onChange={(e) =>
                  setForm({ ...form, assigned_agent_id: e.target.value })
                }
              >
                {agents.map((a: Agent) => (
                  <option key={a.id} value={a.id}>
                    {a.name} (@{a.slug}){a.is_active ? "" : " — nonaktif"}
                  </option>
                ))}
              </select>
            ) : (
              <p className="hint">
                Belum ada agent. Tambahkan agent dulu, atau assign ke divisi.
              </p>
            )}
          </div>
        ) : (
          <div className="field">
            <label htmlFor="task-division">Divisi</label>
            <input
              id="task-division"
              className="input"
              value={form.assigned_division}
              onChange={(e) =>
                setForm({ ...form, assigned_division: e.target.value })
              }
              placeholder="coding, riset, umum"
              list="division-options"
            />
            <datalist id="division-options">
              {divisions.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </div>
        )}
        <div className="field">
          <label htmlFor="task-project">Proyek (opsional)</label>
          <select
            id="task-project"
            className="input"
            value={form.project_id}
            onChange={(e) => setForm({ ...form, project_id: e.target.value })}
          >
            <option value="">Tanpa proyek</option>
            {projects.map((p: Project) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="task-priority">Prioritas</label>
          <select
            id="task-priority"
            className="input"
            value={form.priority}
            onChange={(e) => setForm({ ...form, priority: e.target.value })}
          >
            <option value="low">Rendah</option>
            <option value="normal">Normal</option>
            <option value="high">Tinggi</option>
          </select>
        </div>
        <div className="modal-actions">
          <button
            type="button"
            className="btn ghost"
            onClick={() => ctx.setShowCreateTask(false)}
          >
            Batal
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? "Membuat tugas…" : "Buat tugas"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function TaskDetail({ ctx, task }: { ctx: any; task: Task }) {
  const agent = ctx.agents.find((a: Agent) => a.id === task.assigned_agent_id);
  const project = ctx.projects.find((p: Project) => p.id === task.project_id);
  const events = ctx.taskEvents
    .filter((e: any) => e.task_id === task.id)
    .slice()
    .sort(
      (a: any, b: any) =>
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    );
  const relatedApprovals = ctx.approvals.filter(
    (a: any) => a.task_id === task.id,
  );

  return (
    <div>
      <button
        type="button"
        className="btn ghost small"
        onClick={() => ctx.setSelectedTaskId(null)}
        style={{ marginBottom: 12 }}
      >
        <ArrowLeft size={16} /> Semua tugas
      </button>
      <div className="page-head">
        <div>
          <h1>{task.title}</h1>
          <p className="sub">
            Dibuat {formatDateTime(task.created_at)}
            {project ? ` · Proyek ${project.name}` : ""}
          </p>
        </div>
        <TaskStatus status={task.status} />
      </div>

      <div className="detail-grid">
        <div>
          <section className="panel">
            <div className="panel-head">
              <h2>Instruksi</h2>
              <span className={`tag${task.priority === "high" ? " high" : ""}`}>
                Prioritas {PRIORITY_LABEL[task.priority ?? "normal"] ?? task.priority}
              </span>
            </div>
            <div className="panel-body" style={{ paddingTop: 14 }}>
              <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                {task.instructions || "Tidak ada instruksi tambahan."}
              </p>
              <dl className="kv">
                <dt>Tujuan</dt>
                <dd>
                  {agent
                    ? `${agent.name} (@${agent.slug})`
                    : task.assigned_division
                      ? `Divisi ${task.assigned_division}`
                      : "—"}
                </dd>
                <dt>Mulai dikerjakan</dt>
                <dd>{formatDateTime(task.started_at)}</dd>
                <dt>Selesai</dt>
                <dd>{formatDateTime(task.completed_at)}</dd>
                <dt>Percobaan</dt>
                <dd>{task.attempt_count ?? 0}</dd>
              </dl>
              {task.result_summary ? (
                <>
                  <h3 style={{ margin: "10px 0 8px", fontSize: 15 }}>
                    Hasil akhir
                  </h3>
                  <pre className="block">{task.result_summary}</pre>
                </>
              ) : null}
              {task.error_message ? (
                <>
                  <h3 style={{ margin: "14px 0 8px", fontSize: 15 }}>
                    Alasan gagal
                  </h3>
                  <pre className="block">{task.error_message}</pre>
                </>
              ) : null}
              <div
                className="row-actions"
                style={{
                  justifyContent: "flex-start",
                  marginTop: 16,
                }}
              >
                {["queued", "running", "waiting_approval"].includes(
                  task.status,
                ) ? (
                  <button
                    type="button"
                    className="btn danger small"
                    disabled={ctx.busy === "task"}
                    onClick={() =>
                      ctx.actions.updateTaskStatus(task, "cancelled")
                    }
                  >
                    Batalkan tugas
                  </button>
                ) : null}
                {["failed", "cancelled"].includes(task.status) ? (
                  <button
                    type="button"
                    className="btn small"
                    disabled={ctx.busy === "task"}
                    onClick={() =>
                      ctx.actions.updateTaskStatus(task, "queued")
                    }
                  >
                    Antrekan lagi
                  </button>
                ) : null}
              </div>
            </div>
          </section>

          {relatedApprovals.length ? (
            <section className="panel">
              <div className="panel-head">
                <h2>Approval terkait</h2>
              </div>
              <div className="panel-body">
                {relatedApprovals.map((a: any) => (
                  <div className="row" key={a.id}>
                    <div className="row-main">
                      <div className="row-title">{a.summary}</div>
                      <div className="row-meta">
                        {a.action_type} · {formatDateTime(a.requested_at)}
                      </div>
                    </div>
                    <span className="status">
                      <span className={`dot ${a.status}`} aria-hidden="true" />
                      {APPROVAL_STATUS_LABEL[a.status] ?? a.status}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>

        <section className="panel">
          <div className="panel-head">
            <h2>Progres</h2>
          </div>
          <div className="panel-body">
            {events.length === 0 ? (
              <p className="row-meta" style={{ padding: "12px 0" }}>
                Belum ada progres. Agent melaporkan progres lewat Agent API
                saat tugas dikerjakan.
              </p>
            ) : (
              <div className="timeline">
                {events.map((e: any) => (
                  <div className="timeline-item" key={e.id}>
                    <div className="row-title" style={{ fontSize: 14 }}>
                      {eventTypeLabel(e.event_type)}
                    </div>
                    {e.message ? (
                      <p
                        style={{
                          whiteSpace: "pre-wrap",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {e.message}
                      </p>
                    ) : null}
                    <div className="when">{formatDateTime(e.created_at)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export default function TasksView({ ctx }: { ctx: any }) {
  const [filter, setFilter] = useState("all");
  const [agentFilter, setAgentFilter] = useState("all");
  const selected = ctx.tasks.find((t: Task) => t.id === ctx.selectedTaskId);

  const visible = useMemo(
    () =>
      ctx.tasks.filter(
        (t: Task) =>
          (filter === "all" || t.status === filter) &&
          (agentFilter === "all" || t.assigned_agent_id === agentFilter),
      ),
    [ctx.tasks, filter, agentFilter],
  );

  if (selected) {
    return (
      <div>
        {ctx.showCreateTask ? <CreateTaskModal ctx={ctx} /> : null}
        <TaskDetail ctx={ctx} task={selected} />
      </div>
    );
  }

  return (
    <div>
      {ctx.showCreateTask ? <CreateTaskModal ctx={ctx} /> : null}
      <div className="page-head">
        <div>
          <h1>Tugas</h1>
          <p className="sub">
            Assign ke agent atau divisi. Progres, hasil, dan kegagalan
            dilaporkan agent lewat Agent API.
          </p>
        </div>
        <div className="head-actions">
          <button
            type="button"
            className="btn primary"
            onClick={() => ctx.openCreateTask({})}
          >
            <Plus size={16} /> Buat tugas
          </button>
        </div>
      </div>

      <div className="filter-bar" role="group" aria-label="Filter status tugas">
        {STATUS_FILTERS.map((s) => (
          <button
            key={s}
            type="button"
            className={`chip${filter === s ? " active" : ""}`}
            aria-pressed={filter === s}
            onClick={() => setFilter(s)}
          >
            {s === "all" ? "Semua" : TASK_STATUS_LABEL[s]}
          </button>
        ))}
        <select
          className="input"
          value={agentFilter}
          onChange={(e) => setAgentFilter(e.target.value)}
          aria-label="Filter agent"
        >
          <option value="all">Semua agent</option>
          {ctx.agents.map((a: Agent) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>

      <section className="panel">
        {visible.length === 0 ? (
          <EmptyState
            title={
              ctx.tasks.length === 0
                ? "Belum ada tugas"
                : "Tidak ada tugas dengan filter ini"
            }
            body={
              ctx.tasks.length === 0
                ? "Buat tugas pertama dan assign ke agent atau divisi. Tugas tetap antre walau agent offline."
                : "Coba filter status atau agent lain."
            }
            action={
              ctx.tasks.length === 0 ? (
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => ctx.openCreateTask({})}
                >
                  <Plus size={16} /> Buat tugas
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="panel-body">
            {visible.map((task: Task) => {
              const agent = ctx.agents.find(
                (a: Agent) => a.id === task.assigned_agent_id,
              );
              const project = ctx.projects.find(
                (p: Project) => p.id === task.project_id,
              );
              return (
                <button
                  key={task.id}
                  type="button"
                  className="row"
                  onClick={() => ctx.setSelectedTaskId(task.id)}
                >
                  <span className="row-main">
                    <span className="row-title">{task.title}</span>
                    <span className="row-meta" style={{ display: "block" }}>
                      {agent
                        ? agent.name
                        : task.assigned_division
                          ? `Divisi ${task.assigned_division}`
                          : "Tanpa tujuan"}
                      {project ? ` · ${project.name}` : ""} ·{" "}
                      {formatDateTime(task.created_at)}
                    </span>
                  </span>
                  <span
                    className={`tag${task.priority === "high" ? " high" : ""}`}
                  >
                    {PRIORITY_LABEL[task.priority ?? "normal"] ??
                      task.priority}
                  </span>
                  <TaskStatus status={task.status} />
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
