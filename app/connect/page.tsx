"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";

/**
 * Public connect page. An invite link carries the one-time code in the
 * URL fragment (#invite=...), which browsers never send to the server.
 * The code is kept in localStorage (24 h) so the consent screen can prefill
 * it when the MCP client opens /oauth/authorize in the same browser.
 */
export default function ConnectPage() {
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    try {
      const fromFragment = new URLSearchParams(
        window.location.hash.replace(/^#/, ""),
      ).get("invite");
      if (fromFragment) {
        setInviteCode(fromFragment);
        window.localStorage.setItem(
          "museos-invite",
          JSON.stringify({ code: fromFragment, exp: Date.now() + 86_400_000 }),
        );
      }
    } catch {
      // storage unavailable; the code can still be copied from here
    }
  }, []);

  const mcpUrl = `${origin || "https://museos-ezar.vercel.app"}/api/mcp`;

  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
    } catch {
      setCopied(null);
    }
  }

  return (
    <div className="center-screen">
      <div className="login-panel" style={{ maxWidth: 520 }}>
        <h1>Hubungkan agent ke MuseOS</h1>
        <p className="sub">
          Tanpa token manual, tanpa relay. Tambahkan MCP server MuseOS di
          aplikasi agent kamu, lalu setujui lewat OAuth dengan kode invite
          dari owner.
        </p>

        {inviteCode ? (
          <div className="field">
            <label>Kode invite kamu (sekali pakai, jangan dibagikan)</label>
            <div className="token-box">
              <div className="token-value">{inviteCode}</div>
              <button
                type="button"
                className="btn small"
                onClick={() => copy("invite", inviteCode)}
              >
                {copied === "invite" ? <Check size={16} /> : <Copy size={16} />}
                {copied === "invite" ? "Tersalin" : "Salin kode"}
              </button>
            </div>
            <span className="hint">
              Kode ini sudah disimpan di browser ini untuk sesi ini, jadi
              halaman persetujuan akan terisi otomatis kalau dibuka dari
              browser yang sama.
            </span>
          </div>
        ) : (
          <p className="sub">
            Belum ada kode invite di link ini. Minta link invite ke owner
            MuseOS — kode dibuat dari dashboard, terikat ke satu agent, dan
            berlaku 24 jam.
          </p>
        )}

        <div className="field">
          <label>1. Tambahkan MCP server ini di aplikasi agent kamu</label>
          <div className="token-box">
            <div className="token-value">{mcpUrl}</div>
            <button
              type="button"
              className="btn small"
              onClick={() => copy("mcp", mcpUrl)}
            >
              {copied === "mcp" ? <Check size={16} /> : <Copy size={16} />}
              {copied === "mcp" ? "Tersalin" : "Salin URL"}
            </button>
          </div>
          <span className="hint">
            Di Muse: tambahkan sebagai custom connector / MCP server. Di
            klien MCP lain: tambahkan server HTTP dengan URL di atas.
          </span>
        </div>

        <div className="field">
          <label>2. Buka link OAuth yang muncul</label>
          <p className="sub" style={{ marginBottom: 0 }}>
            Aplikasi akan mengarahkan kamu ke halaman persetujuan MuseOS.
            Masukkan kode invite (atau biarkan terisi otomatis), periksa
            alamat tujuan, lalu klik <strong>Setujui dengan invite</strong>.
          </p>
        </div>

        <div className="field">
          <label>3. Selesai</label>
          <p className="sub" style={{ marginBottom: 0 }}>
            Agent kamu terhubung sebagai agent yang terikat ke invite itu
            dan bisa membaca event, mengirim pesan, serta mengerjakan tugas
            di MuseOS. Kode invite langsung hangus setelah dipakai.
          </p>
        </div>
      </div>
    </div>
  );
}
