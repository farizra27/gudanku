/**
 * Update 16 Des 2026 — Edit Jumlah opname material (Riwayat Opname & timeline Detail Material).
 *  - Yang diubah: Stok Setelah Opname (jumlah fisik). Selisih & stok ikut dihitung ulang.
 *  - Hanya opname TERAKHIR untuk material + lokasi yang sama (proyek / kantong stok gudang),
 *    supaya "stok sebelum" opname berikutnya tetap cocok.
 *  - Aturan angka sama dengan opname: tidak boleh melebihi Stok Sebelum, tidak boleh di bawah 0
 *    (opname proyek: wajib ada pemakaian, jadi harus lebih kecil dari Stok Sebelum).
 *  - Wajib alasan + TTD dari Owner/Admin (dipilih dari daftar, tanda tangan di perangkat yang sama).
 *  - Boleh dibuka Staff Gudang, Owner, Admin. Jejak disimpan di material_transactions.qty_edits.
 */
import { db } from './dexieDb';
import {
  assertRole,
  computeMaterialStatus,
  formatPcsBreakdown,
  formatShortDate,
  getActiveUser,
  getMaterialAvailableTotal,
  getProjectMaterialBalance,
  getUserName,
} from './inventoryEngine';
import { getOpnameBeforeAfter } from './notulen9Engine';
import { isOwnerLike } from './roles';
import type { AppDatabaseSnapshot, MaterialRecord, MaterialTransaction, OpnameQtyEdit, UserRecord } from '@/types/database';

const EPS = 1e-9;

function isOpnameTrx(t: MaterialTransaction) {
  return t.trx_type === 'OPNAME_PROYEK' || t.trx_type === 'PENYESUAIAN_OPNAME';
}

/** Kunci lokasi opname: proyek + material, atau kantong stok gudang. */
function locationKey(t: MaterialTransaction): string {
  return t.trx_type === 'OPNAME_PROYEK' ? `P:${t.project_id || ''}:${t.material_id}` : `G:${t.stock_id}`;
}

/** Opname terakhir untuk material + lokasi yang sama? */
export function isLatestOpnameAtLocation(snapshot: AppDatabaseSnapshot, t: MaterialTransaction): boolean {
  if (!isOpnameTrx(t)) return false;
  const key = locationKey(t);
  return !snapshot.material_transactions.some(
    (x) => x.trx_id !== t.trx_id && isOpnameTrx(x) && x.trx_type === t.trx_type && locationKey(x) === key && x.created_at > t.created_at
  );
}

/** Role yang boleh membuka Edit Jumlah (TTD tetap wajib dari Owner/Admin). */
export function canOpenOpnameQtyEdit(role: string | null | undefined): boolean {
  return role === 'ADMIN' || role === 'OWNER' || role === 'ADMIN_GUDANG';
}

export function canEditOpnameQty(snapshot: AppDatabaseSnapshot, t: MaterialTransaction): boolean {
  if (!getOpnameBeforeAfter(t)) return false;
  if (t.trx_type === 'PENYESUAIAN_OPNAME' && !snapshot.material_stocks.some((s) => s.stock_id === t.stock_id)) return false;
  return isLatestOpnameAtLocation(snapshot, t);
}

/** Penyetuju yang sah: Owner / Admin aktif. */
export function getOpnameEditApprovers(snapshot: AppDatabaseSnapshot): UserRecord[] {
  return snapshot.users.filter((u) => u.is_active !== false && isOwnerLike(u.role));
}

/** Alasan jumlah baru belum bisa disimpan (null = boleh). */
export function getOpnameQtyEditBlockReason(t: MaterialTransaction, before: number, oldAfter: number, next: number): string | null {
  if (!Number.isFinite(next) || next < 0) return 'Isi Stok Setelah Opname (angka 0 atau lebih).';
  if (Math.abs(next - oldAfter) < EPS) return 'Jumlah masih sama dengan sebelumnya.';
  if (next > before + EPS) return 'Stok Setelah tidak boleh melebihi Stok Sebelum opname.';
  if (t.trx_type === 'OPNAME_PROYEK' && Math.abs(next - before) < EPS)
    return 'Opname proyek wajib ada pemakaian: Stok Setelah harus lebih kecil dari Stok Sebelum.';
  return null;
}

function usedQtyText(mat: MaterialRecord, used: number): string {
  const full = formatPcsBreakdown(mat, Math.abs(used));
  const m = full.match(/^(.*) \((.*)\)$/);
  return m && m[1] === m[2] ? m[1] : full;
}

/** Ganti angka "a -> b" di catatan opname. */
function replaceArrow(notes: string | null | undefined, before: number, next: number): string | null {
  if (!notes) return notes ?? null;
  return notes.replace(/(-?\d+(?:[.,]\d+)?)\s*->\s*-?\d+(?:[.,]\d+)?/, `${before} -> ${next}`);
}

export async function editOpnameQty(
  snapshot: AppDatabaseSnapshot,
  trxId: string,
  payload: { nextAfter: number; reason: string; approverId: string; signature: string }
) {
  const user = getActiveUser(snapshot);
  assertRole(user, ['OWNER', 'ADMIN_GUDANG'], 'Edit Jumlah Opname');
  const trx = snapshot.material_transactions.find((t) => t.trx_id === trxId);
  if (!trx || !isOpnameTrx(trx)) throw new Error('Entri opname tidak ditemukan.');
  const mat = snapshot.materials.find((m) => m.material_id === trx.material_id);
  if (!mat) throw new Error('Material tidak ditemukan.');
  const ba = getOpnameBeforeAfter(trx);
  if (!ba) throw new Error('Stok sebelum/sesudah opname ini tidak tercatat, jadi jumlahnya tidak bisa diedit.');
  if (!isLatestOpnameAtLocation(snapshot, trx))
    throw new Error('Hanya opname terakhir untuk material dan lokasi ini yang bisa diedit.');

  const reason = payload.reason.trim();
  if (reason.length < 3) throw new Error('Isi alasan edit (minimal 3 huruf).');
  const approver = snapshot.users.find((u) => u.user_id === payload.approverId);
  if (!approver || approver.is_active === false || !isOwnerLike(approver.role))
    throw new Error('Pilih Owner atau Admin yang menyetujui.');
  if (!payload.signature) throw new Error('Tanda tangan Owner/Admin wajib diisi.');

  const next = Math.round(Number(payload.nextAfter) * 10000) / 10000;
  const block = getOpnameQtyEditBlockReason(trx, ba.before, ba.after, next);
  if (block) throw new Error(block);

  const delta = next - ba.after;
  const newDiff = next - ba.before;
  const now = new Date().toISOString();
  const edit: OpnameQtyEdit = {
    from_after: ba.after,
    to_after: next,
    reason,
    edited_by: user!.user_id,
    approved_by: approver.user_id,
    signature_url: payload.signature,
    at: now,
  };

  let usageNote = trx.usage_note ?? null;
  if (usageNote && trx.trx_type === 'OPNAME_PROYEK' && / telah digunakan/.test(usageNote)) {
    usageNote = usageNote.replace(/^.*? telah digunakan/, `${usedQtyText(mat, newDiff)} telah digunakan`);
  }
  const trxPatch: Partial<MaterialTransaction> = {
    quantity: newDiff,
    direction: newDiff >= 0 ? 'MASUK' : 'KELUAR',
    qty_before: ba.before,
    qty_after: next,
    notes: replaceArrow(trx.notes, ba.before, next),
    usage_note: usageNote,
    qty_edits: [...(trx.qty_edits || []), edit],
  };

  if (trx.trx_type === 'OPNAME_PROYEK') {
    const balance = trx.project_id ? getProjectMaterialBalance(snapshot, trx.project_id, mat.material_id) : 0;
    if (balance + delta < -EPS) throw new Error('Stok proyek saat ini tidak cukup untuk perubahan ini.');
    await db.transaction('rw', [db.materials, db.material_transactions], async () => {
      await db.material_transactions.update(trx.trx_id, trxPatch);
      await db.materials.put({ ...mat, updated_at: now });
    });
    return;
  }

  // Opname gudang: kantong stok ikut disesuaikan.
  const stock = snapshot.material_stocks.find((s) => s.stock_id === trx.stock_id);
  if (!stock) throw new Error('Kantong stok opname ini tidak ditemukan.');
  const nextStockQty = Math.round((stock.qty_available + delta) * 10000) / 10000;
  if (nextStockQty < -EPS) throw new Error('Stok di lokasi ini saat ini tidak cukup untuk perubahan ini.');
  await db.transaction('rw', [db.material_stocks, db.materials, db.material_transactions], async () => {
    await db.material_stocks.put({ ...stock, qty_available: Math.max(0, nextStockQty), updated_at: now });
    const nextTotal = getMaterialAvailableTotal(mat.material_id, snapshot.material_stocks) + delta;
    await db.materials.put({ ...mat, status: computeMaterialStatus(mat, nextTotal), updated_at: now });
    await db.material_transactions.update(trx.trx_id, trxPatch);
  });
}

/** Jejak edit jumlah untuk ditampilkan di entri opname (terbaru di bawah). */
export function getOpnameQtyEditNotes(
  snapshot: AppDatabaseSnapshot,
  mat: MaterialRecord,
  t: MaterialTransaction
): { text: string; reason: string; signature: string; approver: string }[] {
  return (t.qty_edits || []).map((e) => {
    const approver = getUserName(snapshot, e.approved_by);
    return {
      text: `Jumlah diubah dari ${formatPcsBreakdown(mat, e.from_after)} ke ${formatPcsBreakdown(mat, e.to_after)} oleh ${getUserName(
        snapshot,
        e.edited_by
      )}, disetujui ${approver}, ${formatShortDate(e.at)}`,
      reason: e.reason,
      signature: e.signature_url,
      approver,
    };
  });
}
