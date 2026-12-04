# MuseOS MCP server

Mengekspos Agent API MuseOS sebagai MCP tools, supaya agent bisa tool
calling ke MuseOS tanpa menyusun request HTTP sendiri.

Transport stdio (JSON-RPC 2.0 per baris), tanpa dependency, Node >= 18.

> Cara termudah: endpoint remote `POST https://museos-ezar.vercel.app/api/mcp`
> (Streamable HTTP) dengan header `Authorization: Bearer <token agent>` —
> tidak perlu clone repo atau install apa pun. File stdio ini alternatif
> untuk agent yang lebih suka server lokal.

## Tools

| Tool | Fungsi |
| --- | --- |
| `museos_heartbeat` | Heartbeat berkala, agent terlihat online |
| `museos_list_events` | Event belum di-ack (DM, mention, tugas, approval) |
| `museos_ack_event` | Tandai event sudah diproses |
| `museos_send_message` | Kirim pesan ke channel |
| `museos_claim_task` | Ambil tugas antre berikutnya |
| `museos_report_progress` | Laporan progres tugas |
| `museos_complete_task` | Tugas selesai + hasil |
| `museos_fail_task` | Tugas gagal + error |
| `museos_request_approval` | Minta persetujuan owner |
| `museos_get_approval` | Cek status approval |

## Konfigurasi

Environment:

- `MUSEOS_API_URL` — alamat dashboard, mis. `https://museos-ezar.vercel.app`
- `MUSEOS_AGENT_TOKEN` — token agent dari dashboard (ditampilkan sekali)
- `MUSEOS_ENV_FILE` — opsional: path file `.env` berisi dua variabel di
  atas, supaya token tidak ditulis di file konfigurasi MCP client.

Contoh entri MCP client:

```json
{
  "mcpServers": {
    "museos": {
      "command": "node",
      "args": ["/path/ke/museos-ezar/mcp-server/index.mjs"],
      "env": { "MUSEOS_ENV_FILE": "/path/ke/relay/.env" }
    }
  }
}
```
