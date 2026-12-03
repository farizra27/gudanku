/**
 * Notulen 8.1: Kebijakan Retensi 24 Jam Media NON-Produk + tombol Download.
 *
 * - Foto Produk (foto master SKU Aset `assets.photo_url`, foto Material `materials.motif_photo_url`)
 *   TIDAK pernah dicatat → permanen.
 * - Media non-produk (nota pembelian, bukti servis foto/video, bukti mutasi, bukti cross-check,
 *   foto barang rusak) dicatat di `media_retention_logs` saat dilihat / diunduh.
 *   Bila yang melihat ber-role OWNER dan hitung mundur belum dimulai:
 *     owner_first_viewed_at = now, scheduled_delete_at = now + 24 jam.
 *   ADMIN_GUDANG / MANDOR hanya tercatat melihat (hitung mundur belum dimulai).
 * - runMediaRetentionCleanup() (dipanggil AppShell saat aplikasi dibuka + tiap 30 menit, di HP OWNER)
 *   mengosongkan kolom media pada record sumber, menghapus file fisik di Supabase Storage (bila media
 *   berupa URL storage, lewat /api/media/cleanup), lalu menandai is_deleted = TRUE.
 *   Server juga punya mode cron: GET /api/media/cleanup (Authorization: Bearer CRON_SECRET).
 */
import { isOwnerLike } from '@/lib/roles';
import { db } from './dexieDb';
import { isOnlineMode } from './supabaseClient';
import type { MediaCategory, MediaRetentionLog, UserRecord } from '@/types/database';

export const RETENTION_HOURS = 24;
export const RETENTION_NOTE = 'Media non-produk akan terhapus otomatis dari server 24 jam setelah dilihat/diunduh Owner';

export const MEDIA_CATEGORY_LABEL: Record<MediaCategory, string> = {
  NOTA_PEMBELIAN: 'Nota Pembelian',
  BUKTI_SERVIS: 'Bukti Servis',
  VIDEO_SERVIS: 'Video Servis',
  BUKTI_MUTASI: 'Bukti Mutasi',
  BUKTI_CROSSCHECK: 'Bukti Cross-Check',
  FOTO_RUSAK: 'Foto Barang Rusak',
};

/** Rujukan ke satu media non-produk: tabel + id record + kolom tempat URL/data URL disimpan. */
export interface MediaRef {
  category: MediaCategory;
  table: string;
  recordId: string;
  column: string;
}

/** Tabel & kolom Foto Produk yang permanen (dijaga agar tidak pernah masuk log retensi). */
const PRODUCT_COLUMNS = new Set(['assets.photo_url', 'materials.motif_photo_url']);
/** Kolom bertipe string wajib (bukan nullable) → dikosongkan dengan '' bukan null. */
const STRING_COLUMNS = new Set(['asset_repairs.receipt_photo_url', 'asset_repairs.proof_video_url']);

export function isProductMedia(ref: Pick<MediaRef, 'table' | 'column'>): boolean {
  return PRODUCT_COLUMNS.has(`${ref.table}.${ref.column}`);
}

export function mediaFilePath(ref: MediaRef): string {
  return `${ref.table}/${ref.recordId}/${ref.column}`;
}

/** Kenali URL Supabase Storage: .../storage/v1/object/(public|sign|authenticated)/<bucket>/<path> */
export function parseStorageUrl(url: string | null | undefined): { bucket: string; path: string } | null {
  if (!url || url.startsWith('data:') || url.startsWith('blob:')) return null;
  const m = url.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/([^?#]+)/);
  return m ? { bucket: decodeURIComponent(m[1]), path: decodeURIComponent(m[2]) } : null;
}

function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const h = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16));
  h[12] = '4';
  h[16] = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  const s = h.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

export async function getMediaLog(ref: MediaRef): Promise<MediaRetentionLog | undefined> {
  return db.media_retention_logs.where('file_path').equals(mediaFilePath(ref)).first();
}

/**
 * Catat bahwa media dilihat / diunduh. Mengembalikan log terbaru (untuk menampilkan hitung mundur).
 * Hanya OWNER yang memulai hitung mundur 24 jam.
 */
export async function registerMediaView(
  ref: MediaRef,
  url: string | null | undefined,
  viewer: Pick<UserRecord, 'user_id' | 'role'> | null
): Promise<MediaRetentionLog | null> {
  if (!url || isProductMedia(ref)) return null;
  const nowIso = new Date().toISOString();
  const storage = parseStorageUrl(url);
  const existing = await getMediaLog(ref);
  const log: MediaRetentionLog = existing
    ? { ...existing }
    : {
        media_id: uuid(),
        bucket_name: storage?.bucket || 'inline',
        file_path: mediaFilePath(ref),
        public_url: storage ? url : null,
        media_category: ref.category,
        source_table: ref.table,
        source_record_id: ref.recordId,
        source_column: ref.column,
        owner_first_viewed_at: null,
        scheduled_delete_at: null,
        is_deleted: false,
        deleted_at: null,
        created_at: nowIso,
      };
  if (log.is_deleted) return log;
  let changed = !existing;
  if (isOwnerLike(viewer?.role) && !log.owner_first_viewed_at) {
    log.owner_first_viewed_at = nowIso;
    log.scheduled_delete_at = new Date(Date.now() + RETENTION_HOURS * 3600_000).toISOString();
    changed = true;
  }
  if (viewer && log.last_viewed_by !== viewer.user_id) {
    log.last_viewed_by = viewer.user_id;
    changed = true;
  }
  if (changed) await db.media_retention_logs.put(log);
  return log;
}

/** Sisa waktu sebelum terhapus, mis. "23 jam 10 menit". */
export function describeCountdown(log: MediaRetentionLog | null | undefined, now = Date.now()): string | null {
  if (!log?.scheduled_delete_at || log.is_deleted) return null;
  const ms = new Date(log.scheduled_delete_at).getTime() - now;
  if (ms <= 0) return 'segera dihapus';
  const h = Math.floor(ms / 3600_000);
  const m = Math.floor((ms % 3600_000) / 60_000);
  return h > 0 ? `${h} jam ${m} menit lagi` : `${m} menit lagi`;
}

function extFromUrl(url: string): string {
  const mime = url.match(/^data:([^;,]+)/)?.[1] || '';
  if (mime) {
    const map: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/gif': 'gif',
      'image/heic': 'heic',
      'application/pdf': 'pdf',
      'video/mp4': 'mp4',
      'video/quicktime': 'mov',
      'video/webm': 'webm',
    };
    return map[mime] || mime.split('/')[1] || 'bin';
  }
  return url.split(/[?#]/)[0].match(/\.([a-z0-9]{2,5})$/i)?.[1] || 'jpg';
}

export function mediaDownloadName(ref: MediaRef | null, url: string, title?: string): string {
  const base = (title || (ref ? `${MEDIA_CATEGORY_LABEL[ref.category]}-${ref.recordId}` : 'media'))
    .replace(/[^\w\- ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60);
  return `GudanKu-${base || 'media'}.${extFromUrl(url)}`;
}

/** Unduh file langsung ke perangkat (data URL / URL storage). iOS Safari & Chrome mendukung atribut download. */
export async function downloadMedia(url: string, filename: string): Promise<void> {
  let href = url;
  let revoke: string | null = null;
  if (!url.startsWith('data:') && !url.startsWith('blob:')) {
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      href = URL.createObjectURL(blob);
      revoke = href;
    } catch {
      window.open(url, '_blank', 'noopener');
      return;
    }
  } else if (url.startsWith('data:')) {
    // data URL besar (video) lebih aman diunduh sebagai blob
    try {
      const blob = await (await fetch(url)).blob();
      href = URL.createObjectURL(blob);
      revoke = href;
    } catch {
      /* pakai data URL langsung */
    }
  }
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (revoke) window.setTimeout(() => URL.revokeObjectURL(revoke!), 30_000);
}

/**
 * Foto bukti/nota juga disalin ke baris riwayat (asset_movements.evidence_photo_url,
 * material_transactions.document_photo_url). Salinan dengan isi yang sama ikut dikosongkan
 * agar file benar-benar hilang dari server.
 */
async function clearDuplicateCopies(value: string): Promise<void> {
  const moves = await db.asset_movements.filter((m) => m.evidence_photo_url === value).primaryKeys();
  for (const k of moves) await db.asset_movements.update(k, { evidence_photo_url: null });
  const trx = await db.material_transactions.filter((t) => t.document_photo_url === value).primaryKeys();
  for (const k of trx) await db.material_transactions.update(k, { document_photo_url: null });
}

let cleaning = false;

/**
 * Hapus media yang sudah jatuh tempo. Hanya berjalan di HP OWNER (record sumber hanya boleh diubah
 * OWNER di mode online); HP lain menerima hasilnya lewat sinkron. Mengembalikan jumlah media yang dihapus.
 */
export async function runMediaRetentionCleanup(isOwner: boolean): Promise<number> {
  if (!isOwner || cleaning) return 0;
  cleaning = true;
  try {
    const nowIso = new Date().toISOString();
    const due = (await db.media_retention_logs.toArray()).filter(
      (l) => !l.is_deleted && l.scheduled_delete_at && l.scheduled_delete_at <= nowIso
    );
    if (due.length === 0) return 0;

    // 1) File fisik di Supabase Storage (bila ada)
    const storageItems = due.filter((l) => l.bucket_name !== 'inline' && l.public_url);
    const storageFailed = new Set<string>();
    if (storageItems.length > 0 && isOnlineMode()) {
      try {
        const { getAccessToken } = await import('./onlineAuth');
        const res = await fetch('/api/media/cleanup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await getAccessToken()}` },
          body: JSON.stringify({
            items: storageItems.map((l) => {
              const s = parseStorageUrl(l.public_url);
              return { media_id: l.media_id, bucket: s?.bucket || l.bucket_name, path: s?.path || l.file_path };
            }),
          }),
        });
        if (!res.ok) storageItems.forEach((l) => storageFailed.add(l.media_id));
      } catch {
        storageItems.forEach((l) => storageFailed.add(l.media_id));
      }
    } else {
      storageItems.forEach((l) => storageFailed.add(l.media_id)); // coba lagi saat online
    }

    // 2) Kosongkan URL media pada record sumber + tandai log terhapus
    let count = 0;
    for (const log of due) {
      if (storageFailed.has(log.media_id)) continue;
      if (isProductMedia({ table: log.source_table, column: log.source_column })) continue;
      try {
        const table = db.table(log.source_table);
        const rec = (await table.get(log.source_record_id)) as Record<string, unknown> | undefined;
        const original = rec?.[log.source_column];
        if (rec && original) {
          const empty = STRING_COLUMNS.has(`${log.source_table}.${log.source_column}`) ? '' : null;
          await table.update(log.source_record_id, { [log.source_column]: empty });
          if (typeof original === 'string') await clearDuplicateCopies(original);
        }
      } catch (err) {
        console.warn('[GudanKu] Gagal mengosongkan media', log.file_path, err);
        continue;
      }
      await db.media_retention_logs.update(log.media_id, {
        is_deleted: true,
        deleted_at: new Date().toISOString(),
        public_url: null,
      });
      count += 1;
    }
    return count;
  } finally {
    cleaning = false;
  }
}
