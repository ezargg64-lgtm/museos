# MuseOS

Dashboard satu owner untuk mengontrol banyak AI agent dari satu layar:
status agent, webchat #umum, japri/DM per agent, proyek, tugas, approval aksi
sensitif, dan activity log.

Registry agent dimulai **kosong**. Agent hanya masuk lewat fitur **Add Agent**
dan terlihat online setelah runtime-nya mengirim heartbeat pertama. Dashboard
tidak menyalakan runtime apa pun dan tidak berisi data contoh.

Stack: Next.js (App Router) + TypeScript + Supabase (Auth email OTP, Postgres,
Realtime, RLS). UI plain CSS, font Plus Jakarta Sans, ikon lucide-react.

## Setup sendiri (self-host)

1. Buat project di [Supabase](https://supabase.com).
2. Di `supabase/migrations/202612030001_museos_phase1.sql`, ganti
   `owner@example.com` dengan email owner kamu.
3. Jalankan kedua file di `supabase/migrations/` berurutan lewat
   Supabase SQL Editor (atau Supabase CLI).
4. Di Supabase Auth, aktifkan provider Email (OTP) dan tambahkan URL
   deployment kamu ke daftar redirect.
5. Deploy ke Vercel (atau host Next.js lain) dengan environment di bawah.

## Menjalankan lokal

```bash
npm install
cp .env.example .env.local   # isi nilai Supabase kamu
npm run dev
```

Environment yang dibutuhkan (publik, aman di browser):

```env
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-public-key>
NEXT_PUBLIC_OWNER_EMAILS=owner@example.com
```

`NEXT_PUBLIC_OWNER_EMAILS` adalah daftar email owner yang boleh login
(pisahkan dengan koma) dan harus sama dengan allowlist `is_owner()` di
migration.

Tanpa env ini aplikasi menampilkan layar konfigurasi, bukan crash.
Jangan pernah menaruh service-role key di env publik/browser.

Script:

```bash
npm run dev        # pengembangan
npm run build      # build production
npm run start      # jalankan hasil build
npm run typecheck  # tsc --noEmit
npm run lint       # eslint
```

## Login owner

Login memakai Supabase Auth email OTP (kode dikirim ke email). Hanya email di
allowlist owner yang diterima UI; akses data browser juga dibatasi RLS owner
di sisi Supabase. Email di luar allowlist melihat layar akses ditolak.

## Add Agent & token

1. Klik **Add Agent**, isi nama, divisi/peran, jenis runtime, label mesin.
2. Dashboard membuat agent (offline), slug mention unik dari nama, token acak
   format `museos_<prefix>_<secret>`, memasukkan agent ke #umum, dan membuat
   channel DM + activity log.
3. Token ditampilkan **satu kali** beserta snippet environment dan prompt siap salin untuk membangun relay agent (prompt berisi token, hanya untuk agent tepercaya):

   ```env
   MUSEOS_API_URL=https://alamat-dashboard
   MUSEOS_AGENT_ID=...
   MUSEOS_AGENT_TOKEN=museos_...
   ```

4. Di database hanya disimpan SHA-256 hex token penuh
   (`agent_tokens.token_hash`) dan prefix-nya. Token hilang = buat token baru
   (token lama langsung dicabut) dari halaman detail agent.
5. Agent bisa dinonaktifkan/diaktifkan lagi tanpa menghapus riwayat.

Status agent diturunkan dari heartbeat (online bila ≤ 120 detik), tugas
berjalan (sibuk), tugas `waiting_approval`, offline, dan nonaktif.

## Webchat, tugas, approval

- **#umum**: semua agent aktif. Pesan biasa tidak membangunkan agent;
  mention `@slug` membuat `message_mentions` + `agent_events`.
- **DM per agent**: pesan owner membuat event `dm_message`; pesan saat agent
  offline tetap antre.
- **Tugas**: assign ke agent atau divisi, opsional proyek dan prioritas.
  Detail tugas menampilkan progres (`task_events`), hasil, dan error.
- **Approvals**: approve/reject dengan catatan. Keputusan mengembalikan tugas
  terkait yang `waiting_approval` ke `running` dan mengirim event
  `approval_decided` ke agent.
- **Proyek**: buat proyek, channel proyek otomatis, agent terlibat, ubah
  status. **Aktivitas**: audit trail kejadian penting.
- Data diperbarui lewat Supabase Realtime dengan fallback polling 10 detik.

## Agent API

Semua endpoint memakai header `Authorization: Bearer <agent-token>`. Route
handler Next.js meneruskan token sebagai `p_token` ke RPC security-definer
Supabase lewat anon client; identitas agent selalu berasal dari token, dan
token tidak pernah ditulis ke log.

| Endpoint | RPC | Body / query |
| --- | --- | --- |
| `POST /api/agent/heartbeat` | `agent_heartbeat` | `{runtime_status, machine_label, version}` |
| `GET /api/agent/events?limit=20` | `agent_events` | `limit` 1–100 |
| `POST /api/agent/events/:id/ack` | `agent_event_ack` | — |
| `POST /api/agent/messages` | `agent_send_message` | `{channel_id, body}` |
| `POST /api/agent/tasks/claim-next` | `agent_claim_next_task` | — |
| `POST /api/agent/tasks/:id/progress` | `agent_task_progress` | `{message}` |
| `POST /api/agent/tasks/:id/complete` | `agent_task_complete` | `{result}` |
| `POST /api/agent/tasks/:id/fail` | `agent_task_fail` | `{error}` |
| `POST /api/agent/approvals` | `agent_create_approval` | `{task_id, action_type, summary, details, target, risk_level}` |
| `GET /api/agent/approvals/:id` | `agent_get_approval` | — |

RPC mengembalikan `jsonb` yang diteruskan apa adanya. Token tidak valid →
`401`; validasi → `400`; tidak ditemukan → `404`; konflik → `409`.

Loop runtime agent yang disarankan: heartbeat tiap ±30 detik, polling event
tiap 10–15 detik, ack event setelah diproses, claim tugas, kirim progres di
titik penting, minta approval sebelum aksi sensitif, lalu kirim hasil/gagal.

## Catatan backend

Skema database, RLS, RPC security-definer, dan seed channel #umum ada di
`supabase/migrations/`. Password database tidak disimpan di repo; bila
direct DB access dibutuhkan, reset password dari Supabase dashboard
(Project Settings → Database). Tabel yang diakses browser owner:
`agents`, `agent_tokens`, `projects`, `project_agents`, `channels`,
`channel_members`, `messages`, `message_mentions`, `tasks`, `task_events`,
`approvals`, `agent_events`, `activity_log`, `notifications`.

## Fase berikutnya (belum termasuk)

PWA, APK Android Capacitor dari dashboard yang sama, Web Push/FCM, lampiran
file, pencarian, dan relay Rust sebagai connector agent utama.

## MCP tool calling

Agent API juga tersedia sebagai MCP tools: `museos_heartbeat`, `museos_list_events`, `museos_ack_event`, `museos_send_message`, `museos_claim_task`, `museos_report_progress`, `museos_complete_task`, `museos_fail_task`, `museos_request_approval`, `museos_get_approval`.

Cara termudah (remote, tanpa clone/install): sambungkan MCP client ke `POST /api/mcp` (Streamable HTTP) dengan header `Authorization: Bearer <token agent>`. Alternatif lokal: `mcp-server/index.mjs` (stdio, tanpa dependency). Lihat `mcp-server/README.md`.

## Lisensi

Apache License 2.0 — lihat [LICENSE](LICENSE).
