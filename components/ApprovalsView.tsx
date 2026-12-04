"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Check, ChevronDown, ChevronUp, X } from "lucide-react";
import type { Agent, Approval, Task } from "@/lib/types";
import {
  APPROVAL_STATUS_LABEL,
  formatDateTime,
  renderUnknown,
  RISK_LABEL,
} from "@/lib/utils";
import { EmptyState } from "./ui";

function ApprovalRow({
  ctx,
  approval,
  defaultOpen,
}: {
  ctx: any;
  approval: Approval;
  defaultOpen: boolean;
}) {
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(defaultOpen);
  const agent = ctx.agents.find((a: Agent) => a.id === approval.agent_id);
  const task = ctx.tasks.find((t: Task) => t.id === approval.task_id);
  const details = renderUnknown(approval.details);
  const busy = ctx.busy === `approval-${approval.id}`;

  return (
    <div style={{ borderBottom: "1px solid var(--line)", padding: "14px 0" }}>
      <div className="row" style={{ borderBottom: 0, padding: 0, minHeight: 0 }}>
        <button
          type="button"
          className="row-main"
          onClick={() => setOpen(!open)}
          style={{
            background: "transparent",
            border: 0,
            textAlign: "left",
            padding: 0,
            minHeight: 44,
          }}
          aria-expanded={open}
        >
          <span className="row-title">{approval.summary}</span>
          <span className="row-meta" style={{ display: "block" }}>
            {agent ? agent.name : "Agent"} · {approval.action_type}
            {approval.target ? ` · target: ${approval.target}` : ""} ·{" "}
            {formatDateTime(approval.requested_at)}
          </span>
        </button>
        {open ? (
          <ChevronUp size={18} aria-hidden="true" />
        ) : (
          <ChevronDown size={18} aria-hidden="true" />
        )}
        <span className={`tag${approval.risk_level === "high" ? " high" : ""}`}>
          Risiko {RISK_LABEL[approval.risk_level ?? "normal"] ?? approval.risk_level}
        </span>
        <span className="status">
          <span className={`dot ${approval.status}`} aria-hidden="true" />
          {APPROVAL_STATUS_LABEL[approval.status] ?? approval.status}
        </span>
      </div>

      {open ? (
        <div style={{ marginTop: 12 }}>
          {task ? (
            <p className="row-meta" style={{ marginBottom: 8 }}>
              Tugas terkait:{" "}
              <button
                type="button"
                className="btn ghost small"
                onClick={() => ctx.openTask(task.id)}
              >
                {task.title}
              </button>
            </p>
          ) : null}
          {details ? (
            <>
              <p className="row-meta" style={{ marginBottom: 6 }}>
                Detail persis yang akan dijalankan:
              </p>
              <pre className="block">{details}</pre>
            </>
          ) : (
            <p className="row-meta">Tidak ada detail tambahan dari agent.</p>
          )}
          {approval.expires_at ? (
            <p className="row-meta" style={{ marginTop: 8 }}>
              Kedaluwarsa {formatDateTime(approval.expires_at)}
            </p>
          ) : null}
          {approval.status !== "pending" ? (
            <p className="row-meta" style={{ marginTop: 8 }}>
              Diputuskan {formatDateTime(approval.decided_at)}
              {approval.owner_note
                ? ` · catatan: ${approval.owner_note}`
                : ""}
            </p>
          ) : (
            <div style={{ marginTop: 14 }}>
              <div className="field">
                <label htmlFor={`note-${approval.id}`}>
                  Catatan keputusan (opsional)
                </label>
                <input
                  id={`note-${approval.id}`}
                  className="input"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Alasan approve/reject untuk agent"
                />
              </div>
              <div
                className="row-actions"
                style={{ justifyContent: "flex-start" }}
              >
                <button
                  type="button"
                  className="btn primary"
                  disabled={busy}
                  onClick={() =>
                    ctx.actions.decideApproval(approval, "approved", note)
                  }
                >
                  <Check size={16} /> Approve
                </button>
                <button
                  type="button"
                  className="btn danger"
                  disabled={busy}
                  onClick={() =>
                    ctx.actions.decideApproval(approval, "rejected", note)
                  }
                >
                  <X size={16} /> Reject
                </button>
              </div>
              <p className="row-meta" style={{ marginTop: 8 }}>
                Satu approval hanya berlaku untuk aksi ini persis. Jika detail
                berubah, agent wajib meminta approval baru.
              </p>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

export default function ApprovalsView({ ctx }: { ctx: any }) {
  const [filter, setFilter] = useState<"pending" | "all">("pending");
  const pending = ctx.approvals.filter(
    (a: Approval) => a.status === "pending",
  );
  const visible = filter === "pending" ? pending : ctx.approvals;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Approvals</h1>
          <p className="sub">
            Aksi sensitif agent berhenti di sini sampai kamu memutuskan.
            Keputusan dikirim ke agent sebagai event.
          </p>
        </div>
      </div>

      <div className="filter-bar" role="group" aria-label="Filter approval">
        <button
          type="button"
          className={`chip${filter === "pending" ? " active" : ""}`}
          aria-pressed={filter === "pending"}
          onClick={() => setFilter("pending")}
        >
          Menunggu keputusan ({pending.length})
        </button>
        <button
          type="button"
          className={`chip${filter === "all" ? " active" : ""}`}
          aria-pressed={filter === "all"}
          onClick={() => setFilter("all")}
        >
          Semua
        </button>
      </div>

      <section className="panel">
        {visible.length === 0 ? (
          <EmptyState
            title={
              filter === "pending"
                ? "Tidak ada approval menunggu"
                : "Belum ada approval"
            }
            body="Saat agent menemukan aksi sensitif — kirim pesan ke luar, deploy, hapus data, pembayaran — permintaannya muncul di sini sebelum dijalankan."
          />
        ) : (
          <div className="panel-body">
            {visible.map((approval: Approval, i: number) => (
              <ApprovalRow
                key={approval.id}
                ctx={ctx}
                approval={approval}
                defaultOpen={approval.status === "pending" && i === 0}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
