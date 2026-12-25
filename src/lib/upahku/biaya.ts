/**
 * UpahKu — hitungan layar Biaya Proyek (fungsi murni, hanya membaca).
 * Biaya = upah penuh sebelum kasbon + nilai borongan. Rumus upahnya tetap satu: hitungUpah() di hitung.ts.
 */
import type { RabRapBreakdown, RabWorkItem } from '@/types/rab';
import { geserPeriode, hitungUpah, periodePada, type Absen, type Periode, type Tambahan, type Tarif } from './hitung.ts';

/** Urutannya tetap di semua grafik: harian, lembur, borongan, bonus. */
export const JENIS_BIAYA = ['harian', 'lembur', 'borongan', 'bonus'] as const;
export type JenisBiaya = (typeof JENIS_BIAYA)[number];
/** `bonus` berisi bonus dan koreksi, jadi boleh negatif. */
export type Porsi = Record<JenisBiaya, number>;
export type PorsiProyek = Map<string | null, Porsi>;

export interface BoronganBiaya {
  proyek_id: string;
  nilai: number;
  status: string;
  /** Tanggal ditandai selesai. Biayanya masuk ke gajian tanggal ini. */
  tgl_selesai: string | null;
}

/** Upah satu tukang pada satu periode yang sudah dibayar. Angkanya terkunci, tidak dihitung ulang dari tarif. */
export interface UpahTerkunci {
  tukang_id: string;
  periode_mulai: string;
  proyek: { proyek_id: string | null; harian: number; lembur: number; bonus: number; penyesuaian: number }[];
}

export interface BiayaPeriode {
  periode: Periode;
  proyek: PorsiProyek;
}

export interface HasilBiaya {
  /** Dari gajian pertama yang ada catatannya sampai gajian berjalan, tanpa lompatan */
  periode: BiayaPeriode[];
  /** Sesi hadir yang belum terhitung karena tarifnya belum ada */
  tanpaTarif: { tukang_id: string; sesi: number }[];
}

export const porsiKosong = (): Porsi => ({ harian: 0, lembur: 0, borongan: 0, bonus: 0 });
export const totalPorsi = (p: Porsi) => JENIS_BIAYA.reduce((s, j) => s + p[j], 0);
export function jumlahPorsi(isi: Iterable<Porsi>): Porsi {
  const hasil = porsiKosong();
  for (const p of isi) for (const j of JENIS_BIAYA) hasil[j] += p[j];
  return hasil;
}

const dihitung = (b: BoronganBiaya): b is BoronganBiaya & { tgl_selesai: string } => b.tgl_selesai !== null && (b.status === 'selesai' || b.status === 'dibayar');

export function hitungBiaya(m: { hariIni: string; absen: Absen[]; tarif: Tarif[]; tambahan: Tambahan[]; borongan: BoronganBiaya[]; terkunci: UpahTerkunci[] }): HasilBiaya {
  const perMulai = new Map<string, PorsiProyek>();
  const tambah = (mulai: string, proyekId: string | null, isi: Partial<Porsi>) => {
    let proyek = perMulai.get(mulai);
    if (!proyek) perMulai.set(mulai, (proyek = new Map()));
    proyek.set(proyekId, jumlahPorsi([proyek.get(proyekId) ?? porsiKosong(), { ...porsiKosong(), ...isi }]));
  };
  const mulaiPada = (tanggal: string) => periodePada(tanggal).mulai;

  const kunci = (mulai: string, tukangId: string) => `${mulai}|${tukangId}`;
  const sudahDibayar = new Set<string>();
  for (const t of m.terkunci) {
    sudahDibayar.add(kunci(t.periode_mulai, t.tukang_id));
    for (const p of t.proyek) tambah(t.periode_mulai, p.proyek_id, { harian: p.harian, lembur: p.lembur, bonus: p.bonus + p.penyesuaian });
  }

  // Yang belum dibayar dihitung per tukang per periode, supaya pembulatannya sama dengan Bayar Upah.
  const terbuka = new Map<string, { mulai: string; tukangId: string; absen: Absen[]; tambahan: Tambahan[] }>();
  const kelompok = (tanggal: string, tukangId: string) => {
    const mulai = mulaiPada(tanggal);
    const k = kunci(mulai, tukangId);
    if (sudahDibayar.has(k)) return null;
    let g = terbuka.get(k);
    if (!g) terbuka.set(k, (g = { mulai, tukangId, absen: [], tambahan: [] }));
    return g;
  };
  for (const a of m.absen) kelompok(a.tanggal, a.tukang_id)?.absen.push(a);
  for (const t of m.tambahan) kelompok(t.tanggal, t.tukang_id)?.tambahan.push(t);

  const tarifTukang = new Map<string, Tarif[]>();
  for (const t of m.tarif) tarifTukang.set(t.tukang_id, [...(tarifTukang.get(t.tukang_id) ?? []), t]);
  const tanpaTarif = new Map<string, number>();
  for (const g of terbuka.values()) {
    const h = hitungUpah({ tukangId: g.tukangId, periode: periodePada(g.mulai), absen: g.absen, tarif: tarifTukang.get(g.tukangId) ?? [], tambahan: g.tambahan });
    for (const p of h.proyek) tambah(g.mulai, p.proyek_id, { harian: p.harian, lembur: p.lembur, bonus: p.bonus + p.penyesuaian });
    if (h.tanpaTarif.length > 0) tanpaTarif.set(g.tukangId, (tanpaTarif.get(g.tukangId) ?? 0) + h.tanpaTarif.length);
  }

  for (const b of m.borongan) if (dihitung(b)) tambah(mulaiPada(b.tgl_selesai), b.proyek_id, { borongan: b.nilai });

  const kini = mulaiPada(m.hariIni);
  const awal = [...perMulai.keys()].reduce((a, b) => (b < a ? b : a), kini);
  const akhir = [...perMulai.keys()].reduce((a, b) => (b > a ? b : a), kini);
  const periode: BiayaPeriode[] = [];
  for (let p = periodePada(awal); p.mulai <= akhir; p = geserPeriode(p, 1)) periode.push({ periode: p, proyek: perMulai.get(p.mulai) ?? new Map() });
  return { periode, tanpaTarif: [...tanpaTarif].map(([tukang_id, sesi]) => ({ tukang_id, sesi })) };
}

/** Gabungkan beberapa periode menjadi satu jumlah per proyek. */
export function gabungProyek(periode: BiayaPeriode[]): PorsiProyek {
  const hasil: PorsiProyek = new Map();
  for (const p of periode) for (const [id, porsi] of p.proyek) hasil.set(id, jumlahPorsi([hasil.get(id) ?? porsiKosong(), porsi]));
  return hasil;
}

// ------------------------------------------------------------------ Anggaran upah dari RAB

export type AnggaranUpah =
  | { status: 'ada'; rabId: string; nilai: number; /** Pekerjaan yang upahnya belum terpisah, jadi belum ikut di nilai */ belumDirinci: number }
  | { status: 'belum_dirinci' | 'belum_disetujui'; rabId: string }
  | { status: 'belum_terhubung' };

/**
 * Anggaran upah = jumlah rincian modal (RAP) berkategori Upah pada versi RAB yang disetujui. Pekerjaan mode Cepat
 * hanya punya satu harga gabungan, jadi upahnya tidak bisa dipisah dan hanya dihitung banyaknya.
 */
export function anggaranUpah(
  versi: { rabId: string; disetujui: boolean } | null,
  pekerjaan: Pick<RabWorkItem, 'id' | 'rab_id' | 'rap_mode' | 'row_type'>[],
  rincian: Pick<RabRapBreakdown, 'work_item_id' | 'cost_category' | 'qty' | 'unit_price_rap'>[]
): AnggaranUpah {
  if (!versi) return { status: 'belum_terhubung' };
  if (!versi.disetujui) return { status: 'belum_disetujui', rabId: versi.rabId };
  const isi = pekerjaan.filter((p) => p.rab_id === versi.rabId && (p.row_type ?? 'ITEM') === 'ITEM');
  const rinci = new Set(isi.filter((p) => p.rap_mode === 'RINCI').map((p) => p.id));
  const nilai = Math.round(rincian.reduce((s, r) => (r.cost_category === 'UPAH' && rinci.has(r.work_item_id) ? s + Number(r.qty) * Number(r.unit_price_rap) : s), 0));
  return nilai > 0 ? { status: 'ada', rabId: versi.rabId, nilai, belumDirinci: isi.length - rinci.size } : { status: 'belum_dirinci', rabId: versi.rabId };
}

/** Persen dibulatkan biasa, tetapi "100%" hanya muncul bila persis habis: masih sisa paling tinggi 99, sudah lewat paling rendah 101. */
export function pemakaianAnggaran(biaya: number, anggaran: number): { persen: number; sisa: number; lewat: boolean } {
  const bulat = Math.round((biaya / anggaran) * 100);
  const persen = biaya > anggaran ? Math.max(101, bulat) : biaya < anggaran ? Math.min(99, Math.max(0, bulat)) : 100;
  return { persen, sisa: anggaran - biaya, lewat: biaya > anggaran };
}
