"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */
import AgentAvatar from "./AgentAvatar";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Hash, ListPlus, Send, UserRound } from "lucide-react";
import type { Agent, Channel, Message } from "@/lib/types";
import { agentPresence, formatTime, MESSAGE_TYPE_LABEL } from "@/lib/utils";
import { EmptyState, PresenceStatus } from "./ui";

function channelTitle(channel: Channel, agents: Agent[]): string {
  if (channel.type === "general") return "#umum";
  if (channel.type === "dm") {
    const agent = agents.find((a) => a.id === channel.dm_agent_id);
    return agent?.name ?? channel.name;
  }
  return channel.name;
}

export default function ChatView({ ctx }: { ctx: any }) {
  const { agents, channels, messages, tasks, now } = ctx;
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const general = channels.filter((c: Channel) => c.type === "general");
  const dms = channels.filter((c: Channel) => c.type === "dm");
  const others = channels.filter(
    (c: Channel) => c.type !== "general" && c.type !== "dm",
  );
  const selected: Channel | undefined =
    channels.find((c: Channel) => c.id === ctx.selectedChannelId) ??
    general[0] ??
    channels[0];
  const threadMessages: Message[] = selected
    ? messages
        .filter((m: Message) => m.channel_id === selected.id)
        .slice()
        .sort(
          (a: Message, b: Message) =>
            new Date(a.created_at).getTime() -
            new Date(b.created_at).getTime(),
        )
    : [];
  const dmAgent =
    selected?.type === "dm"
      ? agents.find((a: Agent) => a.id === selected.dm_agent_id)
      : undefined;

  const lastMessageId = threadMessages[threadMessages.length - 1]?.id;
  useEffect(() => {
    // Autoscroll on channel switch / new message, not when older
    // pages are prepended.
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [selected?.id, lastMessageId]);

  function lastPreview(channelId: string): string {
    const last: Message | undefined = ctx.messagePreviews?.[channelId];
    if (!last) return "Belum ada pesan";
    const sender =
      last.sender_type === "owner"
        ? "Kamu"
        : last.sender_type === "agent"
          ? (agents.find((a: Agent) => a.id === last.sender_agent_id)?.name ??
            "Agent")
          : "Sistem";
    return `${sender}: ${last.body}`;
  }

  async function send() {
    if (!selected || !draft.trim() || sending) return;
    setSending(true);
    setSendError(null);
    const result = await ctx.actions.sendMessage(selected, draft.trim());
    setSending(false);
    if (result?.error) {
      setSendError(result.error);
    } else {
      setDraft("");
      if (composerRef.current) composerRef.current.style.height = "auto";
    }
  }

  function renderChannelItem(channel: Channel) {
    const agent =
      channel.type === "dm"
        ? agents.find((a: Agent) => a.id === channel.dm_agent_id)
        : undefined;
    return (
      <button
        key={channel.id}
        type="button"
        className={`channel-item${selected?.id === channel.id ? " active" : ""}`}
        onClick={() => {
          ctx.setSelectedChannelId(channel.id);
          ctx.setChatShowThread(true);
        }}
      >
        {channel.type === "dm" ? (
          <UserRound size={17} />
        ) : (
          <Hash size={17} />
        )}
        {agent ? (
          <span
            className={`dot ${agentPresence(agent, tasks, now)}`}
            aria-hidden="true"
          />
        ) : null}
        <span className="row-main">
          <span className="channel-name" style={{ display: "block" }}>
            {channelTitle(channel, agents)}
          </span>
          <span className="channel-preview" style={{ display: "block" }}>
            {agent ? `@${agent.slug} · ` : ""}
            {lastPreview(channel.id)}
          </span>
        </span>
      </button>
    );
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Chat</h1>
          <p className="sub">
            #umum untuk koordinasi semua agent. Mention @slug untuk
            membangunkan agent tertentu; japri lewat DM per agent.
          </p>
        </div>
      </div>

      {channels.length === 0 ? (
        <section className="panel">
          <EmptyState
            title="Belum ada ruang chat"
            body="Channel #umum belum ditemukan di database. Setelah backend disiapkan, #umum muncul di sini dan DM dibuat otomatis saat agent ditambahkan."
          />
        </section>
      ) : (
        <div
          className={`chat-layout${ctx.chatShowThread ? " show-thread" : ""}`}
        >
          <div className="channel-list" aria-label="Daftar ruang chat">
            {general.length ? (
              <>
                <div className="channel-group-label">Ruang bersama</div>
                {general.map(renderChannelItem)}
              </>
            ) : null}
            {others.length ? (
              <>
                <div className="channel-group-label">Channel</div>
                {others.map(renderChannelItem)}
              </>
            ) : null}
            <div className="channel-group-label">Japri agent</div>
            {dms.length ? (
              dms.map(renderChannelItem)
            ) : (
              <p
                className="row-meta"
                style={{ padding: "4px 16px 16px" }}
              >
                Belum ada DM. DM dibuat otomatis saat agent ditambahkan.
              </p>
            )}
          </div>

          <div className="thread">
            {selected ? (
              <>
                <div className="thread-head">
                  <button
                    type="button"
                    className="btn ghost small thread-back"
                    onClick={() => ctx.setChatShowThread(false)}
                    aria-label="Kembali ke daftar ruang"
                  >
                    <ArrowLeft size={17} />
                  </button>
                  <div className="row-main">
                    <h2>{channelTitle(selected, agents)}</h2>
                    <p className="sub">
                      {selected.type === "general"
                        ? "Semua agent aktif ada di sini. Pesan biasa tidak membangunkan agent; mention @slug untuk memanggil."
                        : selected.type === "dm" && dmAgent
                          ? `Japri dengan @${dmAgent.slug}. Pesan saat agent offline tetap antre.`
                          : selected.division
                            ? `Channel divisi ${selected.division}`
                            : "Channel proyek"}
                    </p>
                  </div>
                  {dmAgent ? (
                    <>
                      <PresenceStatus agent={dmAgent} tasks={tasks} now={now} />
                      <button
                        type="button"
                        className="btn small"
                        onClick={() =>
                          ctx.openCreateTask({
                            assigned_agent_id: dmAgent.id,
                          })
                        }
                      >
                        <ListPlus size={15} /> Beri tugas
                      </button>
                    </>
                  ) : null}
                </div>

                <div className="messages" ref={scrollRef} role="log" aria-live="polite" aria-label="Isi percakapan">
                  {ctx.hasOlderMessages && ctx.messagesChannelId === selected.id ? (
                    <button
                      type="button"
                      className="btn ghost small"
                      style={{ alignSelf: "center" }}
                      onClick={() => void ctx.loadOlderMessages()}
                      disabled={ctx.loadingOlderMessages}
                    >
                      {ctx.loadingOlderMessages
                        ? "Memuat…"
                        : "Muat pesan lama"}
                    </button>
                  ) : null}
                  {threadMessages.length === 0 ? (
                    <p className="row-meta">
                      Belum ada pesan di ruang ini. Kirim pesan pertama di
                      bawah.
                    </p>
                  ) : (
                    threadMessages.map((m: Message) => {
                      const senderAgent =
                        m.sender_type === "agent"
                          ? agents.find(
                              (a: Agent) => a.id === m.sender_agent_id,
                            )
                          : undefined;
                      const senderName =
                        m.sender_type === "owner"
                          ? "Kamu"
                          : m.sender_type === "agent"
                            ? (senderAgent?.name ?? "Agent")
                            : "Sistem";
                      return (
                        <div
                          key={m.id}
                          className={`msg${m.sender_type === "system" ? " system" : ""}`}
                        >
                          <div className="msg-head">
                            {senderAgent ? (
                              <AgentAvatar
                                slug={senderAgent.slug}
                                size={26}
                              />
                            ) : null}
                            <span
                              className={`msg-sender${m.sender_type === "owner" ? " owner" : ""}`}
                            >
                              {senderName}
                            </span>
                            <span className="msg-time">
                              {formatTime(m.created_at)}
                            </span>
                            {m.message_type && m.message_type !== "chat" ? (
                              <span className="tag">
                                {MESSAGE_TYPE_LABEL[m.message_type] ??
                                  m.message_type}
                              </span>
                            ) : null}
                          </div>
                          <p className="msg-body">{m.body}</p>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="composer">
                  {sendError ? (
                    <p className="row-meta" role="alert" style={{ color: "var(--coral)" }}>
                      {sendError}
                    </p>
                  ) : null}
                  <div className="composer-row">
                    <textarea
                      ref={composerRef}
                      value={draft}
                      onChange={(e) => {
                        setDraft(e.target.value);
                        e.target.style.height = "auto";
                        e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void send();
                        }
                      }}
                      placeholder={
                        selected.type === "dm" && dmAgent
                          ? `Pesan untuk ${dmAgent.name}…`
                          : "Tulis pesan… mention agent dengan @slug"
                      }
                      aria-label="Tulis pesan"
                      rows={1}
                    />
                    <button
                      type="button"
                      className="btn primary"
                      onClick={() => void send()}
                      disabled={sending || !draft.trim()}
                    >
                      <Send size={16} /> {sending ? "Mengirim…" : "Kirim"}
                    </button>
                  </div>
                  {selected.type === "general" && agents.length ? (
                    <p className="hint">
                      Mention yang tersedia:{" "}
                      {agents
                        .filter((a: Agent) => a.is_active)
                        .map((a: Agent) => `@${a.slug}`)
                        .join(", ") || "tidak ada agent aktif"}
                    </p>
                  ) : null}
                </div>
              </>
            ) : (
              <EmptyState
                title="Pilih ruang chat"
                body="Pilih #umum atau DM agent dari daftar."
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
