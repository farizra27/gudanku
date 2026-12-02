/**
 * Update 2 Des 2026 (Opname Proyek):
 *  - Opname di proyek hanya mencatat PEMAKAIAN: stok setelah task tidak boleh lebih besar dari stok terakhir
 *    (penambahan stok wajib lewat Transfer / Barang Masuk).
 *  - Kalimat pemakaian: "[jumlah + satuan] telah digunakan untuk melakukan [task] untuk luas bangunan [luas]".
 *  - Pencarian task dari Master Task (selain ketik manual).
 */
import { normalizeText } from './categoryEngine';
import { formatPcsBreakdown } from './inventoryEngine';
import type { AppDatabaseSnapshot, AreaBasis, MaterialRecord, MaterialTransaction, TaskMaster } from '@/types/database';

function fmtNum(n: number): string {
  const r = Math.round(n * 100) / 100;
  return r.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

/** Alasan opname belum bisa disimpan (null = boleh). */
export function getProjectOpnameBlockReason(current: number, after: number): string | null {
  if (!Number.isFinite(after) || after < 0) return 'Isi Stok Setelah Task Dilakukan (angka 0 atau lebih).';
  const diff = Math.round((after - current) * 10000) / 10000;
  if (diff === 0) return 'Belum ada pemakaian: Stok Setelah Task Dilakukan masih sama dengan stok terakhir.';
  if (diff > 0)
    return 'Stok tidak bisa bertambah lewat opname. Penambahan stok di proyek harus lewat Transfer / Barang Masuk.';
  return null;
}

/**
 * "4 Lembar telah digunakan untuk melakukan Pasang Wiremesh untuk luas bangunan 24 m²."
 * Dengan ruangan: "2 Pail telah digunakan untuk melakukan Cat Dinding di Kamar Utama (sisi A, B) + Dapur untuk luas 38,4 m² dinding."
 */
export function buildOpnameUsageSentence(
  mat: MaterialRecord,
  used: number,
  taskName: string,
  areaM2?: number | null,
  opts?: { basis?: AreaBasis | null; roomsText?: string }
): string {
  const full = formatPcsBreakdown(mat, Math.abs(used));
  // "5 Biji (5 Biji)" → "5 Biji"; "60 Biji (1 Box · 2 Pack)" tetap lengkap
  const m = full.match(/^(.*) \((.*)\)$/);
  const qty = m && m[1] === m[2] ? m[1] : full;
  const task = taskName.trim() || '(task belum diisi)';
  const rooms = opts?.roomsText ? ` di ${opts.roomsText}` : '';
  const total = Number(areaM2 || 0);
  const basis = opts?.basis || null;
  let area = '';
  if (total > 0) {
    if (basis === 'METER_LARI') area = ` untuk panjang ${fmtNum(total)} m`;
    else if (basis === 'LANTAI' || basis === 'DINDING' || basis === 'PLAFON')
      area = ` untuk luas ${fmtNum(total)} m² ${basis.toLowerCase()}`;
    else if (basis === 'LUAS_TANAH') area = ` untuk luas tanah ${fmtNum(total)} m²`;
    else area = ` untuk luas bangunan ${fmtNum(total)} m²`;
  }
  return `${qty} telah digunakan untuk melakukan ${task}${rooms}${area}.`;
}

/** Transaksi terakhir material ini di proyek (untuk card Jumlah Stok Material Terakhir). */
export function getLastProjectMaterialChange(
  snapshot: AppDatabaseSnapshot,
  projectId: string,
  materialId: string
): MaterialTransaction | null {
  return (
    snapshot.material_transactions
      .filter((t) => t.material_id === materialId && t.project_id === projectId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] || null
  );
}

/** Cari task di Master Task (abaikan task yang sudah di-merge). */
export function searchTaskMasters(snapshot: AppDatabaseSnapshot, query: string, limit = 6): TaskMaster[] {
  const q = normalizeText(query);
  const list = snapshot.task_masters.filter((t) => !t.merged_into_task_id);
  if (!q) return [];
  const words = q.split(/\s+/).filter(Boolean);
  return list
    .map((t) => {
      const n = normalizeText(t.task_name);
      let score = 0;
      if (n === q) score = 100;
      else if (n.startsWith(q)) score = 80;
      else if (n.includes(q)) score = 60;
      else if (words.every((w) => n.includes(w))) score = 40;
      return { t, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.t.task_name.localeCompare(b.t.task_name))
    .slice(0, limit)
    .map((x) => x.t);
}

export function findTaskMasterByName(snapshot: AppDatabaseSnapshot, name: string): TaskMaster | undefined {
  const n = normalizeText(name);
  if (!n) return undefined;
  return snapshot.task_masters.find((t) => !t.merged_into_task_id && normalizeText(t.task_name) === n);
}
