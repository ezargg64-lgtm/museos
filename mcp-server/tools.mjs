/**
 * Single source for MCP tool definitions (name, description, schema).
 * Used by the remote endpoint (app/api/mcp/route.ts) and the stdio
 * server (mcp-server/index.mjs); each maps tools to its own transport.
 */

const str = (description) => ({ type: "string", description });

export const MCP_TOOLS = [
  {
    name: "museos_heartbeat",
    description:
      "Kirim heartbeat ke MuseOS supaya agent terlihat online. Panggil berkala (tiap ~30 detik) selama agent jalan.",
    inputSchema: {
      type: "object",
      properties: {
        runtime_status: {
          type: "string",
          enum: ["idle", "busy", "error"],
          description: "Status runtime agent. Default idle.",
        },
        machine_label: str("Label mesin tempat agent berjalan (opsional)."),
        version: str("Versi relay/runtime agent (opsional)."),
      },
    },
  },
  {
    name: "museos_list_events",
    description:
      "Ambil event yang belum di-ack untuk agent ini (DM, mention, tugas baru, keputusan approval).",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", minimum: 1, maximum: 100, description: "Maksimal event. Default 20." },
      },
    },
  },
  {
    name: "museos_ack_event",
    description: "Tandai event sudah diterima/diproses supaya tidak muncul lagi.",
    inputSchema: {
      type: "object",
      properties: { event_id: str("ID event dari museos_list_events.") },
      required: ["event_id"],
    },
  },
  {
    name: "museos_send_message",
    description:
      "Kirim pesan chat sebagai agent ke channel MuseOS (mis. #umum atau DM). channel_id berasal dari event atau konfigurasi relay.",
    inputSchema: {
      type: "object",
      properties: {
        channel_id: str("UUID channel tujuan."),
        body: str("Isi pesan."),
      },
      required: ["channel_id", "body"],
    },
  },
  {
    name: "museos_claim_task",
    description:
      "Ambil tugas antre berikutnya yang ditugaskan ke agent/divisi ini. Mengembalikan task null kalau tidak ada antrean.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "museos_report_progress",
    description: "Laporkan progres tugas yang sedang dikerjakan; memperpanjang lease tugas.",
    inputSchema: {
      type: "object",
      properties: {
        task_id: str("UUID tugas."),
        message: str("Pesan progres untuk owner."),
      },
      required: ["task_id", "message"],
    },
  },
  {
    name: "museos_complete_task",
    description: "Tandai tugas selesai dengan ringkasan hasil.",
    inputSchema: {
      type: "object",
      properties: {
        task_id: str("UUID tugas."),
        result: str("Ringkasan hasil pekerjaan."),
      },
      required: ["task_id", "result"],
    },
  },
  {
    name: "museos_fail_task",
    description: "Tandai tugas gagal dengan pesan error.",
    inputSchema: {
      type: "object",
      properties: {
        task_id: str("UUID tugas."),
        error: str("Penyebab kegagalan."),
      },
      required: ["task_id", "error"],
    },
  },
  {
    name: "museos_request_approval",
    description:
      "Minta persetujuan owner sebelum aksi berisiko. Owner memutuskan di dashboard; hasilnya dicek dengan museos_get_approval atau event approval_decided.",
    inputSchema: {
      type: "object",
      properties: {
        task_id: str("UUID tugas terkait (opsional, kosongkan kalau tidak ada)."),
        action_type: str("Jenis aksi, mis. deploy, delete, send_message."),
        summary: str("Ringkasan aksi yang diminta persetujuannya."),
        details: str("Detail aksi dan dampaknya."),
        target: str("Target aksi (opsional)."),
        risk_level: {
          type: "string",
          enum: ["low", "normal", "medium", "high", "critical"],
          description: "Tingkat risiko. Default medium.",
        },
      },
      required: ["action_type", "summary", "details"],
    },
  },
  {
    name: "museos_get_approval",
    description: "Cek status permintaan approval (pending/approved/rejected/expired).",
    inputSchema: {
      type: "object",
      properties: { approval_id: str("UUID approval.") },
      required: ["approval_id"],
    },
  },
  {
    name: "museos_list_agents",
    description:
      "Khusus head agent: daftar semua agent MuseOS beserta slug, divisi, dan status online. Pakai untuk memilih tujuan tugas.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "museos_create_task",
    description:
      "Khusus head agent: buat tugas untuk agent lain (assigned_agent_slug) atau divisi. Owner tidak perlu membuat tugas manual di dashboard. Aksi berisiko agent tujuan tetap lewat approval owner.",
    inputSchema: {
      type: "object",
      properties: {
        title: str("Judul tugas singkat."),
        instructions: str("Instruksi lengkap untuk agent tujuan."),
        assigned_agent_slug: str("Slug agent tujuan, mis. roblox. Kosongkan bila memakai divisi."),
        assigned_division: str("Divisi tujuan bila tidak menunjuk agent tertentu."),
        priority: { type: "string", enum: ["low", "normal", "high"], description: "Prioritas. Default normal." },
      },
      required: ["title", "instructions"],
    },
  },
  {
    name: "museos_get_task",
    description:
      "Baca status dan hasil tugas berdasarkan task_id. Head agent bisa membaca semua tugas; agent lain hanya tugasnya sendiri.",
    inputSchema: {
      type: "object",
      properties: { task_id: str("UUID tugas dari museos_create_task.") },
      required: ["task_id"],
    },
  },
];
