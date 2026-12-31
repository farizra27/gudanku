/**
 * DWG Notulen 01 Tahap 5: Master Ukuran Struktur (template ukuran) + pemetaan komponen ↔ RabStructure.
 * Tabel: master_structure_sizes (Dexie v13, disinkron lewat sync_records). Ukuran template dalam cm.
 */
import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';
import { db } from '@/lib/dexieDb';
import { rabUid } from './rabId';
import type { MasterStructureSize, RabStructure, StructureComponentType } from '@/types/rab';
import { DEFAULT_WALL_T } from './rabWallDefaults';

export const COMPONENT_LABEL: Record<StructureComponentType, string> = {
  CAKAR_AYAM: 'Cakar Ayam',
  KOLOM_INDUK: 'Kolom Induk',
  KOLOM_TANAM: 'Kolom Tanam',
  KOLOM_PRAKTIS: 'Kolom Praktis',
  DAK: 'Dak',
  DINDING: 'Dinding',
  BALOK_INDUK: 'Balok Induk',
  BALOK_GANTUNG: 'Balok Gantung',
  RING_BALOK: 'Ring Balok',
  BALOK_ANAK: 'Balok Anak',
  SLOOF: 'Sloof',
};
export const COMPONENT_TYPES = Object.keys(COMPONENT_LABEL) as StructureComponentType[];

export interface Dims {
  l: number;
  w: number;
  h: number;
}

/** Satu isian ukuran suatu komponen. dim = bagian P/L/T template yang diwakili. */
export interface SpecField {
  key: keyof RabStructure | 'wall_t';
  label: string;
  /** true = cm, false = m */
  cm: boolean;
  dims: ('l' | 'w' | 'h')[];
  fallback?: number;
}

export interface SpecComponent {
  id: string;
  type: StructureComponentType;
  label: string;
  fields: SpecField[];
  /** keterangan di bawah baris (mis. rumus tinggi otomatis) */
  note?: string;
}

export const SPEC_COMPONENTS: SpecComponent[] = [
  {
    id: 'cakar',
    type: 'CAKAR_AYAM',
    label: 'Cakar Ayam',
    fields: [
      { key: 'foot_size', label: 'Sisi P = L (cm)', cm: true, dims: ['l', 'w'] },
      { key: 'foot_t', label: 'Tebal T (cm)', cm: true, dims: ['h'] },
      { key: 'foot_depth', label: 'Galian (m)', cm: false, dims: [] },
    ],
  },
  {
    id: 'kolom_induk',
    type: 'KOLOM_INDUK',
    label: 'Kolom Induk',
    fields: [
      { key: 'col_size', label: 'Panjang P (cm)', cm: true, dims: ['l'] },
      { key: 'col_l', label: 'Lebar L (cm)', cm: true, dims: ['w'] },
    ],
    note: 'Tinggi cor otomatis = tinggi dinding + tinggi balok induk + tebal dak di atasnya. Besi tulangan dihitung di bagian Besi Tulangan. Kolom tanam dihitung terpisah.',
  },
  {
    id: 'kolom_tanam',
    type: 'KOLOM_TANAM',
    label: 'Kolom Tanam',
    fields: [{ key: 'tanam_h', label: 'Tinggi dasar kolom tanam (cm)', cm: true, dims: ['h'], fallback: 0 }],
    note: 'Revisi 17 Des: kolom tanam = atas plat cakar ayam s/d lantai. 0 = otomatis (galian − tebal plat cakar ayam). Elevasi lantai dari tanah ditambahkan otomatis.',
  },
  {
    id: 'kolom_praktis',
    type: 'KOLOM_PRAKTIS',
    label: 'Kolom Praktis',
    fields: [
      { key: 'prac_size', label: 'Panjang P (cm)', cm: true, dims: ['l'] },
      { key: 'prac_l', label: 'Lebar L (cm)', cm: true, dims: ['w'] },
      // Revisi 14 Des: dipindah dari "Ukuran struktur" (dipakai bila KP otomatis aktif).
      { key: 'max_span', label: 'Jarak maks. kolom (m)', cm: false, dims: [] },
    ],
    note: 'Tinggi otomatis = jarak sisi atas sloof sampai sisi bawah balok induk / ring balok / balok anak (setinggi dinding).',
  },
  { id: 'dak', type: 'DAK', label: 'Dak', fields: [{ key: 'slab_t', label: 'Tebal T (cm)', cm: true, dims: ['h'] }] },
  {
    id: 'dinding',
    type: 'DINDING',
    label: 'Tebal Dinding Jadi',
    fields: [{ key: 'wall_t', label: 'Tebal dinding jadi (cm)', cm: true, dims: ['w'], fallback: DEFAULT_WALL_T }],
    note: 'Tebal dinding di denah = bahan dinding + plester, acian, dan cat di kedua mukanya. Mengganti bahan dinding tidak mengubah angka ini.',
  },
  {
    id: 'balok_induk',
    type: 'BALOK_INDUK',
    label: 'Balok Induk',
    fields: [
      { key: 'beam_w', label: 'Lebar L (cm)', cm: true, dims: ['w'] },
      { key: 'beam_h', label: 'Tinggi T (cm)', cm: true, dims: ['h'] },
    ],
    note: 'Balok di puncak dinding yang menopang dak lantai di atasnya (Balok Struktur Lantai).',
  },
  {
    // Revisi 20 Des: ukuran Ring Balok dipisah dari Balok Induk.
    id: 'ring_balok',
    type: 'RING_BALOK',
    label: 'Ring Balok',
    fields: [
      { key: 'ring_w', label: 'Lebar L (cm)', cm: true, dims: ['w'] },
      { key: 'ring_h', label: 'Tinggi T (cm)', cm: true, dims: ['h'] },
    ],
    note: 'Balok di puncak dinding lantai teratas / lantai tepat di bawah Rooftop. Kosong = sama dengan Balok Induk.',
  },
  {
    id: 'balok_gantung',
    type: 'BALOK_GANTUNG',
    label: 'Balok Gantung',
    fields: [
      { key: 'hang_seat', label: 'Dudukan kiri/kanan (cm)', cm: true, dims: ['l'], fallback: 0.15 },
      { key: 'hang_w', label: 'Lebar L (cm)', cm: true, dims: ['w'], fallback: 0.1 },
      { key: 'hang_h', label: 'Tinggi T (cm)', cm: true, dims: ['h'], fallback: 0.15 },
    ],
    note: 'Panjang balok gantung = lebar kusen + 2 × dudukan. Lebar = tebal bahan dinding tanpa plester, acian & cat (hebel dan batako 10 cm, bata merah 11 cm); isi 0 untuk kembali otomatis. Topian menempel ke balok gantung.',
  },
  {
    id: 'balok_anak',
    type: 'BALOK_ANAK',
    label: 'Balok Anak',
    fields: [
      { key: 'anak_w', label: 'Lebar L (cm)', cm: true, dims: ['w'], fallback: 0.12 },
      { key: 'anak_h', label: 'Tinggi T (cm)', cm: true, dims: ['h'], fallback: 0.2 },
    ],
  },
  {
    id: 'sloof',
    type: 'SLOOF',
    label: 'Sloof',
    fields: [
      { key: 'sloof_w', label: 'Lebar L (cm)', cm: true, dims: ['w'] },
      { key: 'sloof_h', label: 'Tinggi T (cm)', cm: true, dims: ['h'] },
    ],
  },
];

const r2 = (n: number) => Math.round(n * 100) / 100;

export function fieldValue(st: RabStructure, wallT: number, f: SpecField): number {
  const rec = st as unknown as Record<string, number | undefined>;
  // Notulen 02 (F): lebar kolom kosong = sama dengan panjangnya.
  // Revisi 20 Des: ring balok kosong = ukuran balok induk.
  const FB: Record<string, string> = { col_l: 'col_size', prac_l: 'prac_size', ring_w: 'beam_w', ring_h: 'beam_h' };
  const rawL = FB[f.key as string] ? (Number(rec[f.key]) > 0 ? rec[f.key] : rec[FB[f.key as string]]) : rec[f.key as string];
  const raw = f.key === 'wall_t' ? wallT : Number(rawL);
  const v = Number.isFinite(raw) && raw !== undefined ? raw : f.fallback ?? 0;
  return f.cm ? r2(v * 100) : v;
}

/** Ukuran komponen proyek → dims template (cm). */
export function componentDims(c: SpecComponent, st: RabStructure, wallT: number): { dims: Dims; extra: Record<string, number> } {
  const dims: Dims = { l: 0, w: 0, h: 0 };
  const extra: Record<string, number> = {};
  for (const f of c.fields) {
    const v = fieldValue(st, wallT, f);
    if (f.dims.length) for (const d of f.dims) dims[d] = v;
    else extra[String(f.key)] = v;
  }
  return { dims, extra };
}

/** Template → patch nilai (satuan model: m). */
export function applyTemplate(c: SpecComponent, t: MasterStructureSize): Partial<Record<SpecField['key'], number>> {
  const out: Partial<Record<SpecField['key'], number>> = {};
  const src: Dims = { l: t.length_cm, w: t.width_cm, h: t.height_cm };
  for (const f of c.fields) {
    let v: number | undefined;
    if (f.dims.length) v = src[f.dims[0]];
    else if (t.extra_specs && t.extra_specs[String(f.key)] != null) v = t.extra_specs[String(f.key)];
    if (v == null) continue;
    out[f.key] = f.cm ? r2(v) / 100 : v;
  }
  return out;
}

export function sameSize(a: { component_type: string; length_cm: number; width_cm: number; height_cm: number }, b: typeof a): boolean {
  return a.component_type === b.component_type && r2(a.length_cm) === r2(b.length_cm) && r2(a.width_cm) === r2(b.width_cm) && r2(a.height_cm) === r2(b.height_cm);
}

export function describeSize(t: Pick<MasterStructureSize, 'component_type' | 'length_cm' | 'width_cm' | 'height_cm'>): string {
  const comp = SPEC_COMPONENTS.find((c) => c.type === t.component_type);
  if (comp) {
    const parts = (['l', 'w', 'h'] as const).filter((d) => comp.fields.some((f) => f.dims.includes(d)));
    const val = { l: t.length_cm, w: t.width_cm, h: t.height_cm };
    return parts.map((d) => String(val[d]).replace('.', ',')).join(' × ') + ' cm';
  }
  return `${t.length_cm} × ${t.width_cm} × ${t.height_cm} cm`;
}

/**
 * Simpan template. Ukuran identik (jenis + P × L × T) TIDAK dibuat dobel: otomatis digabung ke template yang ada
 * (nama lama dipertahankan). merged=true bila digabung.
 */
export async function saveStructureTemplate(input: {
  component_type: StructureComponentType;
  template_name: string;
  dims: Dims;
  extra?: Record<string, number>;
}): Promise<{ row: MasterStructureSize; merged: boolean }> {
  const name = input.template_name.trim() || `${COMPONENT_LABEL[input.component_type]} ${input.dims.l}×${input.dims.w}×${input.dims.h}`;
  const probe = { component_type: input.component_type, length_cm: input.dims.l, width_cm: input.dims.w, height_cm: input.dims.h };
  const existing = (await db.master_structure_sizes.where('component_type').equals(input.component_type).toArray()).find((t) => sameSize(t, probe));
  if (existing) {
    const extra = input.extra && Object.keys(input.extra).length ? { ...(existing.extra_specs || {}), ...input.extra } : existing.extra_specs;
    if (extra !== existing.extra_specs) await db.master_structure_sizes.update(existing.structure_size_id, { extra_specs: extra, updated_at: new Date().toISOString() });
    return { row: { ...existing, extra_specs: extra }, merged: true };
  }
  const now = new Date().toISOString();
  const row: MasterStructureSize = {
    structure_size_id: rabUid(),
    component_type: input.component_type,
    template_name: name,
    length_cm: r2(input.dims.l),
    width_cm: r2(input.dims.w),
    height_cm: r2(input.dims.h),
    extra_specs: input.extra && Object.keys(input.extra).length ? input.extra : undefined,
    created_at: now,
    updated_at: now,
  };
  await db.master_structure_sizes.put(row);
  return { row, merged: false };
}

/** Ubah template dari halaman master. Bila ukuran baru sama dengan template lain → digabung (yang diedit dihapus). */
export async function updateStructureTemplate(
  id: string,
  patch: { template_name?: string; length_cm?: number; width_cm?: number; height_cm?: number },
): Promise<{ merged: boolean }> {
  const cur = await db.master_structure_sizes.get(id);
  if (!cur) return { merged: false };
  const next = { ...cur, ...patch, updated_at: new Date().toISOString() };
  const dup = (await db.master_structure_sizes.where('component_type').equals(cur.component_type).toArray()).find(
    (t) => t.structure_size_id !== id && sameSize(t, next),
  );
  if (dup) {
    await db.master_structure_sizes.delete(id);
    return { merged: true };
  }
  await db.master_structure_sizes.put(next);
  return { merged: false };
}

export async function deleteStructureTemplate(id: string) {
  await db.master_structure_sizes.delete(id);
}

/** Daftar template (live). */
export function useStructureTemplates(): MasterStructureSize[] {
  const [rows, setRows] = useState<MasterStructureSize[]>([]);
  useEffect(() => {
    const sub = liveQuery(() => db.master_structure_sizes.toArray()).subscribe({
      next: (r) => setRows(r.sort((a, b) => a.component_type.localeCompare(b.component_type) || a.template_name.localeCompare(b.template_name))),
      error: () => setRows([]),
    });
    return () => sub.unsubscribe();
  }, []);
  return rows;
}
