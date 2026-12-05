"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getSupabase, OWNER_ALLOWLIST } from "@/lib/supabase";
import { slugify, uniqueSlug } from "@/lib/utils";

type AgentRow = { id: string; name: string; slug: string; division: string };

function Consent() {
  const params = useSearchParams();
  const clientId = params.get("client_id") ?? "";
  const redirectUri = params.get("redirect_uri") ?? "";
  const responseType = params.get("response_type") ?? "";
  const challenge = params.get("code_challenge") ?? "";
  const method = params.get("code_challenge_method") ?? "";
  const state = params.get("state");
  const scope = params.get("scope") ?? "museos";

  const [clientName, setClientName] = useState<string | null>(null);
  const [clientOk, setClientOk] = useState<boolean | null>(null);
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [agents, setAgents] = useState<AgentRow[]>([]);
  const [agentId, setAgentId] = useState("");
  const [newAgentName, setNewAgentName] = useState("");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [showOwnerLogin, setShowOwnerLogin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const requestValid =
    responseType === "code" &&
    method === "S256" &&
    /^[A-Za-z0-9_-]{43,128}$/.test(challenge) &&
    Boolean(clientId && redirectUri);

  useEffect(() => {
    // Invite code may arrive via /connect (fragment -> localStorage)
    // or directly in this page's fragment. Fragments never hit the server.
    try {
      const fromFragment = new URLSearchParams(
        window.location.hash.replace(/^#/, ""),
      ).get("invite");
      let storedCode = "";
      const raw = window.localStorage.getItem("museos-invite");
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as { code?: string; exp?: number };
          if (parsed.code && (parsed.exp ?? 0) > Date.now()) {
            storedCode = parsed.code;
          } else {
            window.localStorage.removeItem("museos-invite");
          }
        } catch {
          window.localStorage.removeItem("museos-invite");
        }
      }
      if (fromFragment || storedCode) {
        setInviteCode(fromFragment || storedCode);
      }
    } catch {
      // storage unavailable; user can paste the code manually
    }
    const supabase = getSupabase();
    if (!supabase) return;
    supabase
      .rpc("oauth_get_client", { p_client_id: clientId })
      .then(({ data }) => {
        const client = data as {
          client_name: string;
          redirect_uris: string[];
        } | null;
        setClientName(client?.client_name ?? null);
        setClientOk(
          Boolean(client && client.redirect_uris.includes(redirectUri)),
        );
      });
    const loadSession = async () => {
      const { data } = await supabase.auth.getSession();
      const userEmail = data.session?.user.email?.toLowerCase() ?? null;
      setSessionEmail(userEmail);
      if (userEmail && OWNER_ALLOWLIST.includes(userEmail)) {
        const { data: rows } = await supabase
          .from("agents")
          .select("id,name,slug,division")
          .eq("is_active", true)
          .order("created_at");
        const list = (rows ?? []) as AgentRow[];
        setAgents(list);
        if (list.length) setAgentId((prev) => prev || list[0].id);
      }
    };
    loadSession();
    const { data: sub } = supabase.auth.onAuthStateChange(() => loadSession());
    return () => sub.subscription.unsubscribe();
  }, [clientId, redirectUri]);

  const isOwner = Boolean(
    sessionEmail && OWNER_ALLOWLIST.includes(sessionEmail),
  );

  async function sendOtp(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabase();
    if (!supabase) return;
    const normalized = email.trim().toLowerCase();
    if (!OWNER_ALLOWLIST.includes(normalized)) {
      setError("Email ini bukan owner MuseOS.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithOtp({
      email: normalized,
      options: { shouldCreateUser: true },
    });
    setBusy(false);
    if (err) setError(`Gagal mengirim kode: ${err.message}`);
    else {
      setEmail(normalized);
      setOtpSent(true);
    }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.verifyOtp({
      email,
      token: otp,
      type: "email",
    });
    setBusy(false);
    if (err) setError(`Kode tidak valid: ${err.message}`);
  }

  function deny() {
    try {
      const target = new URL(redirectUri);
      target.searchParams.set("error", "access_denied");
      if (state) target.searchParams.set("state", state);
      window.location.assign(target.toString());
    } catch {
      setError("redirect_uri tidak valid.");
    }
  }

  async function approve() {
    const supabase = getSupabase();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    try {
      let chosenAgentId = agentId;
      if (agentId === "__new__") {
        const name = newAgentName.trim();
        if (!name) throw new Error("Isi nama agent baru dulu.");
        const slug = uniqueSlug(
          slugify(name),
          new Set(agents.map((a) => a.slug)),
        );
        const { data: created, error: createErr } = await supabase
          .from("agents")
          .insert({ name, slug, division: "umum", runtime_type: "custom" })
          .select("id")
          .single();
        if (createErr || !created) {
          throw new Error(createErr?.message ?? "Gagal membuat agent.");
        }
        chosenAgentId = created.id as string;
        await supabase.from("channels").insert({
          name: `DM ${name}`,
          slug: `dm-${slug}`,
          type: "dm",
          dm_agent_id: chosenAgentId,
        });
        const { data: umum } = await supabase
          .from("channels")
          .select("id")
          .eq("slug", "umum")
          .single();
        if (umum) {
          await supabase.from("channel_members").insert({
            channel_id: umum.id,
            agent_id: chosenAgentId,
          });
        }
      }
      if (!chosenAgentId) throw new Error("Pilih agent dulu.");
      const { data } = await supabase.auth.getSession();
      const jwt = data.session?.access_token;
      if (!jwt) throw new Error("Sesi owner tidak ditemukan, login lagi.");
      const res = await fetch("/api/oauth/authorize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${jwt}`,
        },
        body: JSON.stringify({
          client_id: clientId,
          agent_id: chosenAgentId,
          redirect_uri: redirectUri,
          code_challenge: challenge,
          code_challenge_method: method,
          state,
          scope,
        }),
      });
      const payload = (await res.json()) as {
        redirect_to?: string;
        error_description?: string;
      };
      if (!res.ok || !payload.redirect_to) {
        throw new Error(payload.error_description ?? "Persetujuan gagal.");
      }
      window.location.assign(payload.redirect_to);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Persetujuan gagal.");
      setBusy(false);
    }
  }

  async function approveWithInvite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/oauth/authorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: clientId,
          invite_code: inviteCode.trim(),
          redirect_uri: redirectUri,
          code_challenge: challenge,
          code_challenge_method: method,
          state,
          scope,
        }),
      });
      const payload = (await res.json()) as {
        redirect_to?: string;
        error_description?: string;
      };
      if (!res.ok || !payload.redirect_to) {
        throw new Error(payload.error_description ?? "Persetujuan gagal.");
      }
      try {
        window.localStorage.removeItem("museos-invite");
      } catch {
        // ignore
      }
      window.location.assign(payload.redirect_to);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Persetujuan gagal.");
      setBusy(false);
    }
  }

  return (
    <div className="center-screen">
      <div className="login-panel">
        <h1>Hubungkan ke MuseOS</h1>
        {!requestValid || clientOk === false ? (
          <p className="sub">
            Permintaan OAuth tidak valid (response_type, PKCE S256, client,
            atau redirect_uri tidak cocok). Tutup halaman ini dan coba lagi
            dari aplikasi klien.
          </p>
        ) : clientOk === null ? (
          <p className="sub">Memeriksa klien…</p>
        ) : (
          <>
            <p className="sub">
              <strong>{clientName ?? "Aplikasi klien"}</strong> meminta akses
              ke MuseOS sebagai agent yang terikat ke invite atau yang dipilih owner. Akses ini bisa dipakai
              untuk membaca event, mengirim pesan, dan mengerjakan tugas
              sebagai agent tersebut.
            </p>
            <p className="sub">
              Setelah disetujui, kamu diarahkan ke{" "}
              <strong>{redirectUri}</strong>. Pastikan alamat itu milik
              aplikasi yang kamu kenal.
            </p>
            {error ? <p className="notice error">{error}</p> : null}
            {!isOwner && !showOwnerLogin ? (
              <>
                <form onSubmit={approveWithInvite}>
                  <div className="field">
                    <label htmlFor="oauth-invite">
                      Punya kode invite dari owner?
                    </label>
                    <input
                      id="oauth-invite"
                      className="input"
                      style={{ fontFamily: "ui-monospace, monospace", fontSize: 13 }}
                      autoComplete="off"
                      spellCheck={false}
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      placeholder="minv_…"
                      autoFocus
                      required
                    />
                    <span className="hint">
                      Kode invite terikat ke satu agent dan sekali pakai.
                      Kamu akan terhubung sebagai agent tersebut, tanpa
                      login owner.
                    </span>
                  </div>
                  <button
                    type="submit"
                    className="btn primary full"
                    disabled={busy || !inviteCode.trim()}
                  >
                    {busy ? "Menghubungkan…" : "Setujui dengan invite"}
                  </button>
                  <button
                    type="button"
                    className="btn full"
                    disabled={busy}
                    onClick={deny}
                    style={{ marginTop: 8 }}
                  >
                    Tolak
                  </button>
                </form>
                <button
                  type="button"
                  className="btn ghost full"
                  disabled={busy}
                  onClick={() => setShowOwnerLogin(true)}
                  style={{ marginTop: 12 }}
                >
                  Saya owner MuseOS — login dengan email
                </button>
              </>
            ) : !isOwner ? (
              <>
              <button
                type="button"
                className="btn ghost full"
                disabled={busy}
                onClick={() => { setShowOwnerLogin(false); setOtpSent(false); setError(null); }}
                style={{ marginBottom: 12 }}
              >
                Kembali ke kode invite
              </button>
              {otpSent ? (
                <form onSubmit={verifyOtp}>
                  <div className="field">
                    <label htmlFor="oauth-otp">Kode dari email {email}</label>
                    <input
                      id="oauth-otp"
                      className="input code-input"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={otp}
                      onChange={(e) =>
                        setOtp(e.target.value.replace(/[^0-9]/g, "").slice(0, 8))
                      }
                      autoFocus
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn primary full"
                    disabled={busy || otp.length < 6}
                  >
                    {busy ? "Memverifikasi…" : "Login owner"}
                  </button>
                </form>
              ) : (
                <form onSubmit={sendOtp}>
                  <div className="field">
                    <label htmlFor="oauth-email">Login sebagai owner</label>
                    <input
                      id="oauth-email"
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
              )}
              </>
            ) : (
              <>
                <div className="field">
                  <label htmlFor="oauth-agent">Bertindak sebagai agent</label>
                  <select
                    id="oauth-agent"
                    className="input"
                    value={agentId}
                    onChange={(e) => setAgentId(e.target.value)}
                  >
                    {agents.map((agent) => (
                      <option key={agent.id} value={agent.id}>
                        {agent.name} (@{agent.slug}, {agent.division})
                      </option>
                    ))}
                    <option value="__new__">+ Agent baru…</option>
                  </select>
                </div>
                {agentId === "__new__" ? (
                  <div className="field">
                    <label htmlFor="oauth-new-agent">Nama agent baru</label>
                    <input
                      id="oauth-new-agent"
                      className="input"
                      value={newAgentName}
                      onChange={(e) => setNewAgentName(e.target.value)}
                      placeholder="mis. Muse"
                      required
                    />
                  </div>
                ) : null}
                <button
                  type="button"
                  className="btn primary full"
                  disabled={busy}
                  onClick={approve}
                >
                  {busy ? "Menghubungkan…" : "Setujui & hubungkan"}
                </button>
                <button
                  type="button"
                  className="btn full"
                  disabled={busy}
                  onClick={deny}
                  style={{ marginTop: 8 }}
                >
                  Tolak
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function OAuthAuthorizePage() {
  return (
    <Suspense>
      <Consent />
    </Suspense>
  );
}
