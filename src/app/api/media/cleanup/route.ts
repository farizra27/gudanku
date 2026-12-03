import { isOwnerLike } from '@/lib/roles';
import { HttpError, getAdminClient, getCaller, jsonError } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

/**
 * Notulen 8.1: hapus file fisik media non-produk di Supabase Storage.
 *
 * POST (dipanggil aplikasi di HP OWNER saat membersihkan media jatuh tempo):
 *   Authorization: Bearer <access_token OWNER>, body { items: [{ media_id, bucket, path }] }
 *
 * GET (cron, mis. Vercel Cron / penjadwal lain): Authorization: Bearer <CRON_SECRET>.
 *   Membersihkan semua log media_retention_logs (di sync_records) yang scheduled_delete_at <= sekarang:
 *   hapus file storage (bila ada), kosongkan kolom media pada record sumber, tandai is_deleted = TRUE.
 *   Foto Produk tidak pernah tercatat di log sehingga tidak tersentuh.
 */
interface Item {
  media_id?: string;
  bucket?: string;
  path?: string;
}

const PRODUCT_COLUMNS = new Set(['assets.photo_url', 'materials.motif_photo_url']);
const STRING_COLUMNS = new Set([
  'asset_repairs.receipt_photo_url',
  'asset_repairs.proof_video_url',
  'material_transactions.document_photo_url',
]);

async function removeFromStorage(items: Item[]): Promise<{ removed: number; failed: string[] }> {
  const admin = getAdminClient();
  const byBucket = new Map<string, string[]>();
  for (const it of items) {
    if (!it.bucket || !it.path || it.bucket === 'inline') continue;
    byBucket.set(it.bucket, [...(byBucket.get(it.bucket) || []), it.path]);
  }
  let removed = 0;
  const failed: string[] = [];
  for (const [bucket, paths] of byBucket) {
    const { error } = await admin.storage.from(bucket).remove(paths);
    if (error) failed.push(`${bucket}: ${error.message}`);
    else removed += paths.length;
  }
  return { removed, failed };
}

export async function POST(req: Request) {
  try {
    const caller = await getCaller(req);
    if (!isOwnerLike(caller.role)) throw new HttpError(403, 'Hanya OWNER yang dapat menghapus media.');
    const { items } = (await req.json().catch(() => ({}))) as { items?: Item[] };
    if (!Array.isArray(items) || items.length === 0) return Response.json({ removed: 0 });
    const res = await removeFromStorage(items.slice(0, 200));
    if (res.failed.length) return Response.json({ error: res.failed.join('; '), ...res }, { status: 502 });
    return Response.json(res);
  } catch (err) {
    return jsonError(err);
  }
}

export async function GET(req: Request) {
  try {
    const secret = process.env.CRON_SECRET;
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!secret || token !== secret) throw new HttpError(401, 'CRON_SECRET tidak cocok.');
    const admin = getAdminClient();
    const nowIso = new Date().toISOString();
    const { data: rows, error } = await admin
      .from('sync_records')
      .select('row_id, data')
      .eq('table_name', 'media_retention_logs')
      .eq('deleted', false)
      .lte('data->>scheduled_delete_at', nowIso)
      .limit(200);
    if (error) throw new HttpError(500, error.message);
    let cleaned = 0;
    for (const row of rows || []) {
      const log = row.data as Record<string, unknown>;
      if (log.is_deleted === true || !log.scheduled_delete_at) continue;
      const table = String(log.source_table || '');
      const column = String(log.source_column || '');
      const recordId = String(log.source_record_id || '');
      if (!table || !column || !recordId || PRODUCT_COLUMNS.has(`${table}.${column}`)) continue;
      if (log.bucket_name && log.bucket_name !== 'inline') {
        const m = String(log.public_url || '').match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/([^?#]+)/);
        const res = await removeFromStorage([{ bucket: m?.[1] || String(log.bucket_name), path: m ? decodeURIComponent(m[2]) : String(log.file_path) }]);
        if (res.failed.length) continue;
      }
      const { data: src } = await admin
        .from('sync_records')
        .select('data')
        .eq('table_name', table)
        .eq('row_id', recordId)
        .maybeSingle();
      if (src?.data && (src.data as Record<string, unknown>)[column]) {
        const empty = STRING_COLUMNS.has(`${table}.${column}`) ? '' : null;
        await admin
          .from('sync_records')
          .update({ data: { ...(src.data as Record<string, unknown>), [column]: empty } })
          .eq('table_name', table)
          .eq('row_id', recordId);
      }
      await admin
        .from('sync_records')
        .update({ data: { ...log, is_deleted: true, deleted_at: nowIso, public_url: null } })
        .eq('table_name', 'media_retention_logs')
        .eq('row_id', row.row_id);
      // tabel relasional (bila dipakai)
      await admin
        .from('media_retention_logs')
        .update({ is_deleted: true, deleted_at: nowIso, public_url: null })
        .eq('media_id', String(log.media_id || row.row_id));
      cleaned += 1;
    }
    return Response.json({ cleaned });
  } catch (err) {
    return jsonError(err);
  }
}
