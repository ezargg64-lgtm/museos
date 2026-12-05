"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { KeyRound, Plus, ShieldOff } from "lucide-react";
import type { ProviderConnection } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";
import { EmptyState, Notice } from "./ui";

const KIND_LABEL: Record<string, string> = {
  gemini: "Google Gemini (AI Studio)",
  openai_compatible: "OpenAI-compatible",
};

export default function ProvidersView({ ctx }: { ctx: any }) {
  const providers: ProviderConnection[] = ctx.providers ?? [];
  const [form, setForm] = useState({
    name: "",
    kind: "gemini",
    base_url: "",
    api_key: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const busy = ctx.busy === "provider";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const result = await ctx.actions.addProvider(form);
    if (result?.error) {
      setError(result.error);
    } else {
      setForm({ name: "", kind: "gemini", base_url: "", api_key: "" });
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Provider model</h1>
          <p className="sub">
            Hubungkan provider sekali dengan API key resmi. Agent yang
            dikonfigurasi modelnya bisa membalas mention dan DM langsung dari
            server MuseOS, tanpa relay.
          </p>
        </div>
      </div>

      {ctx.providersConfigured === false ? (
        <Notice kind="error">
          Provider belum aktif di server: environment variable{" "}
          <strong>MUSEOS_PROVIDER_ENCRYPTION_KEY</strong> (string acak minimal
          32 karakter) belum diset di Vercel. Set variabel itu lalu redeploy.
          API key tidak disimpan sebelum secret ini ada.
        </Notice>
      ) : null}
      {ctx.providersError ? (
        <Notice kind="error">{ctx.providersError}</Notice>
      ) : null}

      <div className="detail-grid">
        <section className="panel">
          <div className="panel-head">
            <h2>Provider terhubung</h2>
            <span className="tag">{providers.length}</span>
          </div>
          <div className="panel-body">
            {providers.length === 0 ? (
              <EmptyState
                title="Belum ada provider"
                body="Tambahkan Gemini dengan API key dari Google AI Studio, atau endpoint OpenAI-compatible lain. Key dienkripsi di server dan tidak pernah ditampilkan lagi."
              />
            ) : (
              providers.map((p) => (
                <div className="row" key={p.id}>
                  <div className="row-main">
                    <div className="row-title">{p.name}</div>
                    <div className="row-meta">
                      {KIND_LABEL[p.kind] ?? p.kind}
                      {p.base_url ? ` · ${p.base_url}` : ""} · key ••••
                      {p.key_last4} · sejak {formatDateTime(p.created_at)}
                    </div>
                  </div>
                  {confirmDelete === p.id ? (
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn ghost small"
                        onClick={() => setConfirmDelete(null)}
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        className="btn danger small"
                        disabled={busy}
                        onClick={async () => {
                          await ctx.actions.deleteProvider(p);
                          setConfirmDelete(null);
                        }}
                      >
                        Ya, hapus
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn danger small"
                      disabled={busy}
                      onClick={() => setConfirmDelete(p.id)}
                    >
                      <ShieldOff size={15} /> Hapus
                    </button>
                  )}
                </div>
              ))
            )}
            <p className="row-meta" style={{ padding: "12px 0" }}>
              Menghapus provider membuat agent yang memakainya berhenti
              membalas sampai provider lain dipilih di detail agent.
            </p>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Tambah provider</h2>
          </div>
          <div className="panel-body" style={{ paddingTop: 14 }}>
            <form onSubmit={submit}>
              {error ? <Notice kind="error">{error}</Notice> : null}
              <div className="field">
                <label htmlFor="provider-kind">Jenis provider</label>
                <select
                  id="provider-kind"
                  className="input"
                  value={form.kind}
                  onChange={(e) => setForm({ ...form, kind: e.target.value })}
                >
                  <option value="gemini">Google Gemini (AI Studio)</option>
                  <option value="openai_compatible">
                    OpenAI-compatible (base URL + key)
                  </option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="provider-name">Nama</label>
                <input
                  id="provider-name"
                  className="input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  maxLength={80}
                  placeholder={
                    form.kind === "gemini" ? "mis. Gemini utama" : "mis. OpenRouter"
                  }
                  required
                />
              </div>
              {form.kind === "openai_compatible" ? (
                <div className="field">
                  <label htmlFor="provider-base">Base URL</label>
                  <input
                    id="provider-base"
                    className="input"
                    value={form.base_url}
                    onChange={(e) =>
                      setForm({ ...form, base_url: e.target.value })
                    }
                    placeholder="https://api.example.com/v1"
                    required
                  />
                  <span className="hint">
                    Endpoint chat completions ditambahkan otomatis:
                    /chat/completions.
                  </span>
                </div>
              ) : null}
              <div className="field">
                <label htmlFor="provider-key">API key</label>
                <input
                  id="provider-key"
                  className="input"
                  type="password"
                  autoComplete="off"
                  value={form.api_key}
                  onChange={(e) =>
                    setForm({ ...form, api_key: e.target.value })
                  }
                  placeholder={
                    form.kind === "gemini"
                      ? "API key dari Google AI Studio"
                      : "API key provider"
                  }
                  required
                />
                <span className="hint">
                  Dikirim sekali ke server MuseOS, dienkripsi AES-GCM, dan
                  tidak pernah ditampilkan lagi. Hanya 4 karakter terakhir
                  yang terlihat.
                </span>
              </div>
              <button
                type="submit"
                className="btn primary"
                disabled={busy || ctx.providersConfigured === false}
              >
                {busy ? (
                  "Menyimpan…"
                ) : (
                  <>
                    <Plus size={16} /> Hubungkan provider
                  </>
                )}
              </button>
            </form>
            <p className="row-meta" style={{ marginTop: 14 }}>
              <KeyRound size={14} style={{ verticalAlign: -2 }} /> Setelah
              provider terhubung, buka detail agent untuk memilih provider,
              model, persona, dan menyalakan auto-reply.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
