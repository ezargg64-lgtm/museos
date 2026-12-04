"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */
import type { ActivityItem, Agent } from "@/lib/types";
import { eventTypeLabel, formatDateTime } from "@/lib/utils";
import { EmptyState } from "./ui";

export function activityActor(ctx: any, item: ActivityItem): string {
  if (item.actor_type === "owner") return "Kamu";
  if (item.actor_type === "agent") {
    return (
      ctx.agents.find((a: Agent) => a.id === item.actor_agent_id)?.name ??
      "Agent"
    );
  }
  return "Sistem";
}

export default function ActivityView({ ctx }: { ctx: any }) {
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Aktivitas</h1>
          <p className="sub">
            Riwayat kejadian penting: agent, token, tugas, approval, proyek,
            dan pesan penting. Agent tidak bisa mengubah catatan ini.
          </p>
        </div>
      </div>
      <section className="panel">
        {ctx.activity.length === 0 ? (
          <EmptyState
            title="Belum ada aktivitas"
            body="Kejadian pertama akan tercatat saat kamu menambahkan agent, membuat tugas, atau agent mengirim laporan."
          />
        ) : (
          <div className="panel-body">
            <div className="timeline">
              {ctx.activity.map((item: ActivityItem) => (
                <div className="timeline-item" key={item.id}>
                  <p style={{ overflowWrap: "anywhere" }}>{item.summary}</p>
                  <div className="when">
                    {activityActor(ctx, item)} · {eventTypeLabel(item.event_type)} ·{" "}
                    {formatDateTime(item.created_at)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
