# Approve lewat chat

Owner bisa memutuskan approval yang pending tanpa membuka dashboard:
bilang "approve" di chat ke head agent, head agent memanggil API ini
dengan secret approval owner. Agent lain tidak memegang secret ini,
jadi mereka tetap tidak bisa menyetujui write-nya sendiri. Semua
keputusan tercatat di activity log dengan `via: chat`.

## Setup sekali

1. Jalankan migration `supabase/migrations/202612140008_owner_chat_approval.sql`
   di Supabase SQL editor.
2. Buat secret acak panjang (40+ karakter), simpan hash-nya saja:

   ```sql
   insert into public.owner_approval_secrets (label, secret_hash)
   values ('chat', encode(extensions.digest('SECRET-HERE', 'sha256'), 'hex'));
   ```

3. Simpan secret aslinya di tempat aman milik head agent (vault/file
   chmod 600), jangan commit ke repo, jangan kirim ke agent lain.
4. Deploy app seperti biasa. Tidak ada env baru.

Cabut secret: `update public.owner_approval_secrets set revoked_at = now();`
Rotasi: cabut yang lama, insert yang baru.

## API

Lihat approval pending:

```bash
curl https://<domain>/api/owner/approvals \
  -H "Authorization: Bearer $MUSEOS_OWNER_APPROVAL_SECRET"
```

Putuskan satu approval:

```bash
curl -X POST https://<domain>/api/owner/approvals/<approval-id>/decide \
  -H "Authorization: Bearer $MUSEOS_OWNER_APPROVAL_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"decision":"approved"}'
```

`decision` hanya `approved` atau `rejected`. Approval yang sudah
diputuskan atau kedaluwarsa ditolak dengan 409. Task yang menunggu
approval otomatis kembali ke `running`, dan agent menerima event
`approval_decided` yang sama seperti keputusan dari dashboard.
