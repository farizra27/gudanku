/**
 * Revisi 16 Des (Rooftop & material): Master Spesifikasi Material.
 *
 * - Tabel Dexie `master_material_specs` (v15, disinkron lewat sync_records). Milik RaB.Ku: tambah, ubah (= versi baru),
 *   arsipkan. Riwayat versi tidak pernah dihapus supaya penyusutan ukuran terlihat.
 * - Tautan ke Master Barang GudanKu lewat material_id. RaB.Ku tidak mengubah/menghapus Master Barang, hanya boleh
 *   MENAMBAH barang baru (keputusan Fariz 16 Des, opsi "Seperti 1, RaB.Ku boleh tambah barang").
 * - Aturan SKU: SKU tetap sama selama produknya sama; perubahan ukuran = versi baru dengan tanggal berlaku. Batch stok
 *   GudanKu memakai versi yang berlaku pada tanggal masuk batch (`versionAt(spec, entry_date)`), jadi tidak perlu
 *   menulis apa pun ke tabel stok.
 * - Hitungan bertumpuk: ukuran efektif = ukuran − overlap; jumlah = kolom × baris per bidang + % sisa potong.
 */
import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { db } from '@/lib/dexieDb';
import { rabUid } from './rabId';
import { ROOF_TILES } from './rabRoofTiles';
import { canUseRabApp } from '@/lib/roles';
import { getActiveUser, previewMaterialId } from '@/lib/inventoryEngine';
import type { AppDatabaseSnapshot, MaterialRecord } from '@/types/database';
import type { MasterMaterialSpec, MaterialSpecCalc, MaterialSpecGroup, MaterialSpecVersion, RoofMaterialKind } from '@/types/rab';

export const SPEC_GROUP_LABEL: Record<MaterialSpecGroup, string> = {
  ATAP: 'Material Atap',
  FINISHING: 'Finishing (keramik, granit, plint)',
  PEMIPAAN: 'Pemipaan',
  SANITASI: 'Sanitasi (kran, wastafel, kloset)',
  LISTRIK: 'Kelistrikan',
  LAIN: 'Lainnya',
};
export const SPEC_GROUPS = Object.keys(SPEC_GROUP_LABEL) as MaterialSpecGroup[];

export const SPEC_CALC_LABEL: Record<MaterialSpecCalc, string> = {
  BIJI: 'Per biji, bertumpuk (genteng)',
  LEMBAR: 'Per lembar (lebar efektif × panjang sisi)',
  LUAS: 'Per m²',
  BATANG: 'Per batang (panjang)',
  UNIT: 'Per buah',
};

export const ROOF_MATERIAL_LABEL: Record<RoofMaterialKind, string> = {
  GENTENG_BETON: 'Genteng beton',
  GENTENG_TANAH_LIAT: 'Genteng tanah liat',
  GENTENG_KERAMIK: 'Genteng keramik',
  UPVC: 'uPVC',
  SPANDEK: 'Spandek',
  ZINCALUME: 'Zincalume',
  GENTENG_METAL: 'Genteng metal',
  KACA_MEMBRAN: 'Kaca & membran',
  POLIKARBONAT: 'Polikarbonat',
};
export const ROOF_MATERIAL_KINDS = Object.keys(ROOF_MATERIAL_LABEL) as RoofMaterialKind[];

const today = () => new Date().toISOString().slice(0, 10);
const num = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

type VerInput = Omit<MaterialSpecVersion, 'id' | 'created_at' | 'created_by' | 'valid_from'> & { valid_from?: string };

/**
 * Data awal (contoh ukuran pasaran — WAJIB dicek estimator; ubah lewat "Ubah ukuran" agar tercatat di riwayat).
 * Atap: P = arah kemiringan, L = arah lisplang.
 */
export const SPEC_SEED: { name: string; group: MaterialSpecGroup; calc: MaterialSpecCalc; roof_kind?: RoofMaterialKind; v: VerInput }[] = [
  { name: 'Genteng beton flat', group: 'ATAP', calc: 'BIJI', roof_kind: 'GENTENG_BETON', v: { p_cm: 42, l_cm: 33, overlap_p_cm: 8, overlap_l_cm: 3, waste_pct: 5, min_pitch_deg: 30, weight_kg: 4.5 } },
  { name: 'Genteng tanah liat', group: 'ATAP', calc: 'BIJI', roof_kind: 'GENTENG_TANAH_LIAT', v: { p_cm: 28, l_cm: 24, overlap_p_cm: 8, overlap_l_cm: 4, waste_pct: 7, min_pitch_deg: 30, weight_kg: 2.2 } },
  ...ROOF_TILES.map((t) => ({ name: t.name, group: 'ATAP' as const, calc: 'BIJI' as const, roof_kind: t.kind, v: t.v })),
  { name: 'Genteng metal pasir', group: 'ATAP', calc: 'BIJI', roof_kind: 'GENTENG_METAL', v: { p_cm: 80, l_cm: 77, overlap_p_cm: 8, overlap_l_cm: 7, waste_pct: 5, min_pitch_deg: 15 } },
  { name: 'Spandek 0,30 mm', group: 'ATAP', calc: 'LEMBAR', roof_kind: 'SPANDEK', v: { l_cm: 100, overlap_l_cm: 8, overlap_p_cm: 20, len_m: 12, waste_pct: 3, min_pitch_deg: 5 } },
  { name: 'Zincalume gelombang', group: 'ATAP', calc: 'LEMBAR', roof_kind: 'ZINCALUME', v: { l_cm: 80, overlap_l_cm: 8, overlap_p_cm: 20, len_m: 6, waste_pct: 3, min_pitch_deg: 10 } },
  { name: 'Atap uPVC', group: 'ATAP', calc: 'LEMBAR', roof_kind: 'UPVC', v: { l_cm: 105, overlap_l_cm: 9, overlap_p_cm: 20, len_m: 11.8, waste_pct: 3, min_pitch_deg: 10 } },
  { name: 'Polikarbonat 6 mm', group: 'ATAP', calc: 'LEMBAR', roof_kind: 'POLIKARBONAT', v: { l_cm: 210, overlap_l_cm: 5, overlap_p_cm: 15, len_m: 5.8, waste_pct: 5, min_pitch_deg: 5 } },
  { name: 'Kaca & membran', group: 'ATAP', calc: 'LUAS', roof_kind: 'KACA_MEMBRAN', v: { waste_pct: 5 } },
  { name: 'Keramik 40×40', group: 'FINISHING', calc: 'BIJI', v: { p_cm: 40, l_cm: 40, pcs_per_pack: 6, waste_pct: 5 } },
  { name: 'Granit 60×60', group: 'FINISHING', calc: 'BIJI', v: { p_cm: 60, l_cm: 60, pcs_per_pack: 4, waste_pct: 5 } },
  { name: 'Pipa PVC (batang 4 m)', group: 'PEMIPAAN', calc: 'BATANG', v: { len_m: 4, waste_pct: 5 } },
];

/** Versi yang berlaku pada tanggal itu (YYYY-MM-DD); sebelum versi pertama = versi pertama. */
export function versionAt(spec: Pick<MasterMaterialSpec, 'versions'>, date: string = today()): MaterialSpecVersion | null {
  const vs = [...(spec.versions || [])].sort((a, b) => a.valid_from.localeCompare(b.valid_from) || a.created_at.localeCompare(b.created_at));
  if (!vs.length) return null;
  let cur = vs[0];
  for (const v of vs) if (v.valid_from <= date) cur = v;
  return cur;
}
export const activeVersion = (spec: Pick<MasterMaterialSpec, 'versions'>) => versionAt(spec, today());
/** Nomor versi (1-based) dalam riwayat. */
export function versionNo(spec: Pick<MasterMaterialSpec, 'versions'>, v: MaterialSpecVersion | null): number {
  if (!v) return 0;
  const vs = [...(spec.versions || [])].sort((a, b) => a.valid_from.localeCompare(b.valid_from) || a.created_at.localeCompare(b.created_at));
  return vs.findIndex((x) => x.id === v.id) + 1;
}

/** Ukuran efektif (cm) setelah tumpang. */
export function effectiveCm(v: MaterialSpecVersion): { p: number; l: number } {
  return { p: Math.max(0, num(v.p_cm) - num(v.overlap_p_cm)), l: Math.max(0, num(v.l_cm) - num(v.overlap_l_cm)) };
}

export interface SlopeQty {
  /** Jumlah (biji / lembar / m² / batang / buah) sudah termasuk % sisa potong. */
  qty: number;
  unit: string;
  /** Rincian (kolom × baris, panjang lembar, dsb.). */
  detail: string;
}

/**
 * Kebutuhan satu bidang atap: lebar w (m, sejajar lisplang) × panjang miring len (m, lisplang → nok).
 * BIJI: kolom = ⌈w / L efektif⌉, baris = ⌈len / P efektif⌉. LEMBAR: kolom = ⌈w / L efektif⌉; tiap kolom
 * disambung bila len > panjang maks (sambungan tumpang P). LUAS: w × len.
 */
export function slopeQty(calc: MaterialSpecCalc, v: MaterialSpecVersion, w: number, len: number): SlopeQty {
  const waste = 1 + num(v.waste_pct) / 100;
  const e = effectiveCm(v);
  if (calc === 'BIJI') {
    if (!e.p || !e.l) return { qty: 0, unit: 'biji', detail: 'ukuran belum diisi' };
    const cols = Math.ceil((w * 100) / e.l - 1e-9);
    const rows = Math.ceil((len * 100) / e.p - 1e-9);
    return { qty: Math.ceil(cols * rows * waste), unit: 'biji', detail: `${cols} kolom × ${rows} baris` };
  }
  if (calc === 'LEMBAR') {
    if (!e.l) return { qty: 0, unit: 'lembar', detail: 'lebar belum diisi' };
    const cols = Math.ceil((w * 100) / e.l - 1e-9);
    const maxL = num(v.len_m);
    const ov = num(v.overlap_p_cm) / 100;
    const per = maxL && len > maxL ? Math.ceil((len - ov) / Math.max(0.1, maxL - ov) - 1e-9) : 1;
    const each = per > 1 ? maxL : len;
    return { qty: Math.ceil(cols * per * waste), unit: 'lembar', detail: `${cols} kolom × ${per} lembar @ ${fmt2(each)} m` };
  }
  if (calc === 'LUAS') return { qty: Math.round(w * len * waste * 100) / 100, unit: 'm²', detail: `${fmt2(w)} × ${fmt2(len)} m` };
  if (calc === 'BATANG') {
    const L = num(v.len_m);
    if (!L) return { qty: 0, unit: 'batang', detail: 'panjang batang belum diisi' };
    return { qty: Math.ceil((len * waste) / L - 1e-9), unit: 'batang', detail: `${fmt2(len)} m ÷ ${fmt2(L)} m` };
  }
  return { qty: Math.ceil(len * waste), unit: 'buah', detail: '' };
}

/** Kebutuhan per m² bidang (untuk info cepat), dihitung dari bidang 10 × 10 m. */
export function perM2(calc: MaterialSpecCalc, v: MaterialSpecVersion): number {
  if (calc === 'BIJI') {
    const e = effectiveCm(v);
    return e.p && e.l ? Math.round((1e4 / (e.p * e.l)) * 100) / 100 : 0;
  }
  if (calc === 'LEMBAR') {
    const e = effectiveCm(v);
    return e.l ? Math.round((100 / e.l) * 100) / 100 : 0; // lembar per meter lebar
  }
  return 0;
}

const fmt2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });

/** Ringkasan ukuran versi untuk ditampilkan (GudanKu & RaB.Ku). */
export function describeVersion(calc: MaterialSpecCalc, v: MaterialSpecVersion | null): string {
  if (!v) return '-';
  const parts: string[] = [];
  if (calc === 'LEMBAR' && num(v.l_cm) && !num(v.p_cm)) parts.push(`lebar ${fmt2(num(v.l_cm))} cm`);
  else if (num(v.p_cm) || num(v.l_cm)) parts.push(`${fmt2(num(v.p_cm))} × ${fmt2(num(v.l_cm))} cm`);
  if (num(v.overlap_p_cm) || num(v.overlap_l_cm)) {
    const e = effectiveCm(v);
    if (calc === 'BIJI') parts.push(`efektif ${fmt2(e.p)} × ${fmt2(e.l)} cm`);
    else if (calc === 'LEMBAR') parts.push(`lebar efektif ${fmt2(e.l)} cm`);
  }
  if (num(v.len_m)) parts.push(calc === 'BATANG' ? `${fmt2(num(v.len_m))} m/batang` : `maks ${fmt2(num(v.len_m))} m/lembar`);
  if (num(v.pcs_per_pack)) parts.push(`${fmt2(num(v.pcs_per_pack))} biji/dus`);
  const pm = perM2(calc, v);
  if (pm) parts.push(calc === 'BIJI' ? `±${fmt2(pm)} biji/m²` : `${fmt2(pm)} lembar per m lebar`);
  if (num(v.waste_pct)) parts.push(`sisa ${fmt2(num(v.waste_pct))}%`);
  return parts.join(' · ') || 'per m²';
}

/** Field ukuran yang dipakai tiap cara hitung (untuk form). */
export const CALC_FIELDS: Record<MaterialSpecCalc, (keyof MaterialSpecVersion)[]> = {
  BIJI: ['p_cm', 'l_cm', 'overlap_p_cm', 'overlap_l_cm', 'pcs_per_pack', 'waste_pct', 'min_pitch_deg', 'weight_kg'],
  LEMBAR: ['l_cm', 'overlap_l_cm', 'len_m', 'overlap_p_cm', 'waste_pct', 'min_pitch_deg', 'weight_kg'],
  LUAS: ['waste_pct', 'min_pitch_deg'],
  BATANG: ['len_m', 'waste_pct'],
  UNIT: ['p_cm', 'l_cm', 'weight_kg'],
};
export const FIELD_LABEL: Partial<Record<keyof MaterialSpecVersion, string>> = {
  p_cm: 'Panjang P (cm)',
  l_cm: 'Lebar L (cm)',
  overlap_p_cm: 'Tumpang arah P (cm)',
  overlap_l_cm: 'Tumpang arah L (cm)',
  len_m: 'Panjang per lembar/batang (m)',
  pcs_per_pack: 'Isi per dus (biji)',
  waste_pct: 'Sisa potong (%)',
  min_pitch_deg: 'Kemiringan min (°)',
  weight_kg: 'Berat (kg/biji)',
};

const pickVer = (v: VerInput): VerInput => {
  const out: VerInput = {};
  for (const k of Object.keys(v) as (keyof VerInput)[]) {
    const val = v[k];
    if (k === 'note' || k === 'valid_from') {
      if (typeof val === 'string' && val.trim()) (out as Record<string, unknown>)[k] = val.trim();
    } else if (Number.isFinite(Number(val)) && Number(val) > 0) (out as Record<string, unknown>)[k] = Math.round(Number(val) * 1000) / 1000;
  }
  return out;
};

function userId(snapshot?: AppDatabaseSnapshot | null): string | null {
  if (!snapshot) return null;
  return getActiveUser(snapshot)?.user_id ?? null;
}

type SpecInput = { name: string; group: MaterialSpecGroup; calc: MaterialSpecCalc; roof_kind?: RoofMaterialKind; material_id?: string | null; v: VerInput };

/** Baris spesifikasi baru (belum disimpan). */
export function newSpec(input: SpecInput, snapshot?: AppDatabaseSnapshot | null): MasterMaterialSpec {
  const now = new Date().toISOString();
  const row: MasterMaterialSpec = {
    spec_id: rabUid(),
    name: input.name.trim() || 'Material',
    group: input.group,
    calc: input.calc,
    ...(input.group === 'ATAP' && input.roof_kind ? { roof_kind: input.roof_kind } : {}),
    material_id: input.material_id || null,
    versions: [{ id: rabUid(), valid_from: input.v.valid_from || today(), ...pickVer(input.v), created_at: now, created_by: userId(snapshot) }],
    created_at: now,
    updated_at: now,
  };
  return row;
}

export async function createSpec(input: SpecInput, snapshot?: AppDatabaseSnapshot | null): Promise<MasterMaterialSpec> {
  const row = newSpec(input, snapshot);
  await db.master_material_specs.put(row);
  return row;
}

/** Ubah ukuran = tambah versi baru (riwayat lama tetap). */
export async function addSpecVersion(specId: string, v: VerInput, snapshot?: AppDatabaseSnapshot | null): Promise<void> {
  const cur = await db.master_material_specs.get(specId);
  if (!cur) return;
  const now = new Date().toISOString();
  const nv: MaterialSpecVersion = { id: rabUid(), valid_from: v.valid_from || today(), ...pickVer(v), created_at: now, created_by: userId(snapshot) };
  await db.master_material_specs.put({ ...cur, versions: [...(cur.versions || []), nv], updated_at: now });
}

/** Nama, tautan Master Barang, jenis atap, arsip (tanpa mengubah riwayat ukuran). */
export async function patchSpec(specId: string, p: Partial<Pick<MasterMaterialSpec, 'name' | 'material_id' | 'roof_kind' | 'is_archived'>>): Promise<void> {
  await db.master_material_specs.update(specId, { ...p, updated_at: new Date().toISOString() });
}

/** Isi data awal (lewati nama yang sudah ada). */
export async function seedSpecs(snapshot?: AppDatabaseSnapshot | null): Promise<number> {
  const have = new Set((await db.master_material_specs.toArray()).map((r) => r.name.trim().toLowerCase()));
  let n = 0;
  for (const s of SPEC_SEED) {
    if (have.has(s.name.toLowerCase())) continue;
    await createSpec({ name: s.name, group: s.group, calc: s.calc, roof_kind: s.roof_kind, v: s.v }, snapshot);
    n++;
  }
  return n;
}

/**
 * RaB.Ku menambah barang baru ke Master Barang GudanKu (stok 0). Tidak pernah mengubah barang yang sudah ada:
 * nama + ukuran yang sama dipakai apa adanya.
 */
export async function rabCreateMaterial(
  snapshot: AppDatabaseSnapshot,
  input: { name: string; size: string; category: string; unit: string }
): Promise<{ material_id: string; existed: boolean }> {
  const user = getActiveUser(snapshot);
  if (!canUseRabApp(user)) throw new Error('Akses ditolak: hanya pengguna RaB.Ku yang bisa menambah barang dari sini.');
  const name = input.name.trim();
  if (!name) throw new Error('Nama barang wajib diisi.');
  const size = input.size.trim() || '-';
  const cats = (snapshot.master_categories || []).filter((c) => c.category_type === 'MATERIAL');
  const cat = cats.find((c) => c.category_name === input.category) || cats[0];
  const categoryName = cat?.category_name || input.category.trim() || 'Material Umum';
  const prev = previewMaterialId(snapshot, { material_name: name, size, category: categoryName, factory_code: null });
  if (prev.mergeTarget) return { material_id: prev.mergeTarget.material_id, existed: true };
  if (!prev.materialId) throw new Error('Gagal membuat kode barang.');
  const now = new Date().toISOString();
  const unit = input.unit.trim() || 'Biji';
  const mat: MaterialRecord = {
    material_id: prev.materialId,
    material_name: name,
    size,
    purchase_unit: unit,
    packs_per_box: 1,
    pcs_per_pack: 1,
    qty_initial_purchased: 0,
    total_pcs_initial: 0,
    qty_remaining: 0,
    remaining_unit: 'Biji',
    purchase_date: now.slice(0, 10),
    qty_damaged: 0,
    service_date: null,
    status: 'Sehat',
    project_location: '',
    category: categoryName,
    category_id: cat?.category_id || null,
    color_motif: null,
    motif_photo_url: null,
    photo_source: null,
    min_stock_alert: 0,
    harga_beli_terakhir: 0,
    updated_at: now,
    is_fifo: false,
    factory_code: null,
  };
  await db.materials.put(mat);
  return { material_id: mat.material_id, existed: false };
}

/** Daftar spek (live). */
export function useMaterialSpecs(): MasterMaterialSpec[] {
  const [rows, setRows] = useState<MasterMaterialSpec[]>([]);
  useEffect(() => {
    const sub = liveQuery(() => db.master_material_specs.toArray()).subscribe({
      next: (r) => setRows(r.sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name))),
      error: () => setRows([]),
    });
    return () => sub.unsubscribe();
  }, []);
  return rows;
}
