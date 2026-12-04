"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Hash, Plus } from "lucide-react";
import type { Agent, Project, Task } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";
import { EmptyState, Modal, Notice } from "./ui";

const PROJECT_STATUS_LABEL: Record<string, string> = {
  active: "Aktif",
  paused: "Jeda",
  done: "Selesai",
  archived: "Arsip",
};

function CreateProjectModal({ ctx }: { ctx: any }) {
  const [form, setForm] = useState({ name: "", description: "" });
  const [agentIds, setAgentIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const busy = ctx.busy === "create-project";

  function toggleAgent(id: string) {
    setAgentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!form.name.trim()) {
      setError("Nama proyek wajib diisi.");
      return;
    }
    const result = await ctx.actions.createProject({ ...form, agentIds });
    if (result?.error) setError(result.error);
  }

  return (
    <Modal
      title="Buat proyek"
      sub="Proyek mengelompokkan tugas dan agent, dan mendapat channel proyek sendiri."
      onClose={() => ctx.setShowCreateProject(false)}
    >
      <form onSubmit={submit}>
        {error ? <Notice kind="error">{error}</Notice> : null}
        <div className="field">
          <label htmlFor="project-name">Nama proyek</label>
          <input
            id="project-name"
            className="input"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="mis. SmartBin, CrownFall"
            autoFocus
          />
        </div>
        <div className="field">
          <label htmlFor="project-desc">Deskripsi (opsional)</label>
          <textarea
            id="project-desc"
            className="input"
            value={form.description}
            onChange={(e) =>
              setForm({ ...form, description: e.target.value })
            }
          />
        </div>
        {ctx.agents.length ? (
          <div className="field">
            <label>Agent terlibat (opsional)</label>
            {ctx.agents.map((a: Agent) => (
              <label key={a.id} className="check-row">
                <input
                  type="checkbox"
                  checked={agentIds.includes(a.id)}
                  onChange={() => toggleAgent(a.id)}
                />
                {a.name} <span className="row-meta">@{a.slug}</span>
              </label>
            ))}
          </div>
        ) : null}
        <div className="modal-actions">
          <button
            type="button"
            className="btn ghost"
            onClick={() => ctx.setShowCreateProject(false)}
          >
            Batal
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? "Membuat proyek…" : "Buat proyek"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function ProjectsView({ ctx }: { ctx: any }) {
  return (
    <div>
      {ctx.showCreateProject ? <CreateProjectModal ctx={ctx} /> : null}
      <div className="page-head">
        <div>
          <h1>Proyek</h1>
          <p className="sub">
            Kelompokkan tugas dan agent per proyek. Tugas kecil tidak wajib
            masuk proyek.
          </p>
        </div>
        <div className="head-actions">
          <button
            type="button"
            className="btn primary"
            onClick={() => ctx.setShowCreateProject(true)}
          >
            <Plus size={16} /> Buat proyek
          </button>
        </div>
      </div>

      <section className="panel">
        {ctx.projects.length === 0 ? (
          <EmptyState
            title="Belum ada proyek"
            body="Buat proyek pertama untuk mengelompokkan tugas dan agent, misalnya SmartBin atau game jam berikutnya."
            action={
              <button
                type="button"
                className="btn primary"
                onClick={() => ctx.setShowCreateProject(true)}
              >
                <Plus size={16} /> Buat proyek
              </button>
            }
          />
        ) : (
          <div className="panel-body">
            {ctx.projects.map((project: Project) => {
              const projectTasks = ctx.tasks.filter(
                (t: Task) => t.project_id === project.id,
              );
              const openTasks = projectTasks.filter((t: Task) =>
                ["queued", "running", "waiting_approval"].includes(t.status),
              ).length;
              const memberIds = ctx.projectAgents
                .filter((pa: any) => pa.project_id === project.id)
                .map((pa: any) => pa.agent_id);
              const members = ctx.agents.filter((a: Agent) =>
                memberIds.includes(a.id),
              );
              const channel = ctx.channels.find(
                (c: any) => c.type === "project" && c.project_id === project.id,
              );
              return (
                <div className="row" key={project.id}>
                  <div className="row-main">
                    <div className="row-title">{project.name}</div>
                    <div className="row-meta">
                      {project.description ? `${project.description} · ` : ""}
                      {openTasks} tugas terbuka dari {projectTasks.length} ·{" "}
                      {members.length
                        ? members.map((m: Agent) => m.name).join(", ")
                        : "belum ada agent"}{" "}
                      · dibuat {formatDateTime(project.created_at)}
                    </div>
                  </div>
                  <span className="status">
                    <span
                      className={`dot ${project.status}`}
                      aria-hidden="true"
                    />
                    {PROJECT_STATUS_LABEL[project.status] ?? project.status}
                  </span>
                  <div className="row-actions">
                    {channel ? (
                      <button
                        type="button"
                        className="btn ghost small"
                        onClick={() => ctx.openChat(channel.id)}
                      >
                        <Hash size={15} /> Channel
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={() =>
                        ctx.openCreateTask({ project_id: project.id })
                      }
                    >
                      <Plus size={15} /> Tugas
                    </button>
                    <select
                      className="input"
                      style={{ width: "auto", minHeight: 44 }}
                      value={project.status}
                      onChange={(e) =>
                        ctx.actions.updateProjectStatus(
                          project,
                          e.target.value,
                        )
                      }
                      aria-label={`Status proyek ${project.name}`}
                    >
                      <option value="active">Aktif</option>
                      <option value="paused">Jeda</option>
                      <option value="done">Selesai</option>
                      <option value="archived">Arsip</option>
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
