/**
 * UpahKu — tipe data dan seluruh aturan hitung upah (fungsi murni, tanpa import, supaya mudah diuji:
 * `npm run test:upahku`). Uang selalu rupiah bulat. Tanggal selalu teks YYYY-MM-DD menurut WITA.
 */

export type Sesi = 'pagi' | 'siang';
export type StatusAbsen = 'hadir' | 'absen';
export type JenisSesi = 'harian' | 'borongan';
export type JenisTambahan = 'lembur' | 'bonus' | 'penyesuaian';

export const SEMUA_SESI: readonly Sesi[] = ['pagi', 'siang'];

export interface Tarif {
  tukang_id: string;
  /** Rupiah per hari penuh (2 sesi) */
  harian: number;
  /** Berlaku mulai tanggal ini */
  mulai: string;
  dicoret?: string | null;
}

export interface Absen {
  tukang_id: string;
  tanggal: string;
  sesi: Sesi;
  proyek_id: string;
  status: StatusAbsen;
  /** Kosong = harian */
  jenis?: JenisSesi;
}

export interface Tambahan {
  tukang_id: string;
  /** null = tanpa proyek, hanya boleh untuk bonus */
  proyek_id: string | null;
  tanggal: string;
  jenis: JenisTambahan;
  /** Hanya penyesuaian yang boleh negatif */
  nominal: number;
  dicoret?: string | null;
}

export interface Periode {
  mulai: string;
  selesai: string;
}

export interface BarisProyek {
  proyek_id: string | null;
  sesiHarian: number;
  harian: number;
  lembur: number;
  bonus: number;
  penyesuaian: number;
  jumlah: number;
}

export interface HasilUpah {
  proyek: BarisProyek[];
  sesiHarian: number;
  sesiBorongan: number;
  upahHarian: number;
  lembur: number;
  bonus: number;
  penyesuaian: number;
  upahPenuh: number;
  potongKasbon: number;
  isiAmplop: number;
  /** Kasbon yang terbawa ke periode berikutnya */
  sisaKasbon: number;
  /** Sesi hadir harian yang tarifnya belum ada. Bila terisi, upah belum lengkap dan tidak boleh dibayar. */
  tanpaTarif: { tanggal: string; sesi: Sesi }[];
  bolehDibayar: boolean;
}

// ------------------------------------------------------------------ Tanggal dan periode

const HARI_MS = 86_400_000;
export const HARI_PER_PERIODE = 14;
/**
 * Hari pertama salah satu periode gajian (Minggu). Periode lain dihitung maju dan mundur dari sini.
 * SEMENTARA: menunggu jawaban Fariz tentang hari mulai gajian (rancangan bagian 12 nomor 3).
 */
export const ACUAN_PERIODE = '2026-12-13';

const keHari = (tanggal: string) => Math.round(Date.parse(`${tanggal}T00:00:00Z`) / HARI_MS);
const dariHari = (hari: number) => new Date(hari * HARI_MS).toISOString().slice(0, 10);

export function geserHari(tanggal: string, jumlah: number): string {
  return dariHari(keHari(tanggal) + jumlah);
}

/** Tanggal hari ini di Bali (WITA), apa pun zona waktu perangkatnya. */
export function hariIniWita(saat: Date = new Date()): string {
  return new Date(saat.getTime() + 8 * 3_600_000).toISOString().slice(0, 10);
}

export function periodePada(tanggal: string, acuan: string = ACUAN_PERIODE): Periode {
  const ke = Math.floor((keHari(tanggal) - keHari(acuan)) / HARI_PER_PERIODE);
  const mulai = geserHari(acuan, ke * HARI_PER_PERIODE);
  return { mulai, selesai: geserHari(mulai, HARI_PER_PERIODE - 1) };
}

export function geserPeriode(p: Periode, jumlah: number): Periode {
  return { mulai: geserHari(p.mulai, jumlah * HARI_PER_PERIODE), selesai: geserHari(p.selesai, jumlah * HARI_PER_PERIODE) };
}

/** Selama hari ini setelah periode selesai, layar masih membuka periode itu, supaya gajian yang terlambat sehari dua hari tidak terlewat. */
export const TENGGANG_GAJIAN = 3;
/** Periode gajian yang dibuka pertama di Bayar Upah dan disebut di Kasbon. Mulai hari ke-4 periode berikutnya, pindah ke periode itu. */
export const periodeGajian = (hariIni: string): Periode => periodePada(geserHari(hariIni, -TENGGANG_GAJIAN));

export function tanggalDalam(p: Periode): string[] {
  const awal = keHari(p.mulai);
  return Array.from({ length: keHari(p.selesai) - awal + 1 }, (_, i) => dariHari(awal + i));
}

const dalam = (tanggal: string, p: Periode) => tanggal >= p.mulai && tanggal <= p.selesai;

// ------------------------------------------------------------------ Upah

/** Tarif harian tukang pada tanggal itu, atau null bila belum ada. */
export function tarifPada(tarif: Tarif[], tukangId: string, tanggal: string): number | null {
  let pilih: Tarif | null = null;
  for (const t of tarif) {
    if (t.tukang_id !== tukangId || t.dicoret || t.mulai > tanggal) continue;
    if (!pilih || t.mulai > pilih.mulai) pilih = t;
  }
  return pilih ? pilih.harian : null;
}

export function hitungUpah(masukan: {
  tukangId: string;
  periode: Periode;
  absen: Absen[];
  tarif: Tarif[];
  tambahan?: Tambahan[];
  /** Seluruh kasbon yang belum lunas */
  sisaKasbon?: number;
  /** Potongan pilihan owner. Kosong = sebanyak mungkin. */
  potongan?: number;
}): HasilUpah {
  const { tukangId, periode, absen, tarif, tambahan = [], sisaKasbon = 0, potongan } = masukan;
  const proyek = new Map<string | null, BarisProyek & { tarifDuaKali: number }>();
  const baris = (id: string | null) => {
    let b = proyek.get(id);
    if (!b) proyek.set(id, (b = { proyek_id: id, sesiHarian: 0, harian: 0, lembur: 0, bonus: 0, penyesuaian: 0, jumlah: 0, tarifDuaKali: 0 }));
    return b;
  };

  let sesiBorongan = 0;
  const tanpaTarif: HasilUpah['tanpaTarif'] = [];
  for (const a of absen) {
    if (a.tukang_id !== tukangId || a.status !== 'hadir' || !dalam(a.tanggal, periode)) continue;
    if (a.jenis === 'borongan') {
      sesiBorongan += 1;
      continue;
    }
    const b = baris(a.proyek_id);
    b.sesiHarian += 1;
    const harian = tarifPada(tarif, tukangId, a.tanggal);
    if (harian === null) tanpaTarif.push({ tanggal: a.tanggal, sesi: a.sesi });
    else b.tarifDuaKali += harian;
  }
  for (const t of tambahan) {
    if (t.tukang_id !== tukangId || t.dicoret || !dalam(t.tanggal, periode)) continue;
    baris(t.proyek_id)[t.jenis] += t.nominal;
  }

  const hasil: BarisProyek[] = [...proyek.values()].map(({ tarifDuaKali, ...b }) => {
    // Satu-satunya pembulatan: total upah harian per proyek
    const harian = Math.round(tarifDuaKali / 2);
    return { ...b, harian, jumlah: harian + b.lembur + b.bonus + b.penyesuaian };
  });
  const jumlah = (k: 'sesiHarian' | 'harian' | 'lembur' | 'bonus' | 'penyesuaian' | 'jumlah') => hasil.reduce((s, b) => s + b[k], 0);
  const upahPenuh = jumlah('jumlah');
  const maksimal = Math.min(sisaKasbon, Math.max(0, upahPenuh));
  const potongKasbon = potongan === undefined ? maksimal : potongan;
  if (!Number.isInteger(potongKasbon) || potongKasbon < 0 || potongKasbon > maksimal) {
    throw new RangeError(`Potongan kasbon harus antara 0 dan ${maksimal}.`);
  }
  return {
    proyek: hasil,
    sesiHarian: jumlah('sesiHarian'),
    sesiBorongan,
    upahHarian: jumlah('harian'),
    lembur: jumlah('lembur'),
    bonus: jumlah('bonus'),
    penyesuaian: jumlah('penyesuaian'),
    upahPenuh,
    potongKasbon,
    isiAmplop: upahPenuh - potongKasbon,
    sisaKasbon: sisaKasbon - potongKasbon,
    tanpaTarif,
    bolehDibayar: upahPenuh >= 0 && tanpaTarif.length === 0,
  };
}

/** Kasbon seorang tukang yang belum lunas. Selalu dihitung dari catatannya, tidak pernah disimpan. */
export function sisaKasbon(tukangId: string, kasbon: { tukang_id: string; nominal: number; dicoret?: string | null }[], bayar: { tukang_id: string; potongan_kasbon: number }[]): number {
  let sisa = 0;
  for (const k of kasbon) if (k.tukang_id === tukangId && !k.dicoret) sisa += k.nominal;
  for (const b of bayar) if (b.tukang_id === tukangId) sisa -= b.potongan_kasbon;
  return sisa;
}

/** Pembanding borongan: berapa upahnya bila sesi yang sama dibayar harian. null = ada yang belum punya tarif. */
export function seandainyaHarian(sesiBorongan: Absen[], tarif: Tarif[]): { sesi: number; nilai: number | null } {
  let sesi = 0;
  let duaKali: number | null = 0;
  for (const a of sesiBorongan) {
    if (a.status !== 'hadir') continue;
    sesi += 1;
    const harian = tarifPada(tarif, a.tukang_id, a.tanggal);
    duaKali = harian === null || duaKali === null ? null : duaKali + harian;
  }
  return { sesi, nilai: duaKali === null ? null : Math.round(duaKali / 2) };
}

/** Biaya upah per proyek: upah penuh semua tukang (sebelum kasbon) ditambah nilai borongan. Kunci null = tanpa proyek. */
export function biayaProyek(upah: HasilUpah[], borongan: { proyek_id: string; nilai: number }[]): Map<string | null, number> {
  const biaya = new Map<string | null, number>();
  const tambah = (id: string | null, n: number) => biaya.set(id, (biaya.get(id) ?? 0) + n);
  for (const u of upah) for (const b of u.proyek) tambah(b.proyek_id, b.jumlah);
  for (const b of borongan) tambah(b.proyek_id, b.nilai);
  return biaya;
}

// ------------------------------------------------------------------ Absen

export type PutusanAbsen = 'simpan' | 'ganti' | 'bentrok' | 'abaikan';

/**
 * Yang terjadi bila tukang yang sudah tercatat pada satu sesi dicatat lagi pada sesi yang sama.
 * Aturan yang sama dijaga database di upahku_simpan_absen(); ini untuk memberi tahu sebelum disimpan.
 */
export function putusanAbsen(
  lama: Pick<Absen, 'proyek_id' | 'status'> | null,
  baru: Pick<Absen, 'proyek_id' | 'status'>
): PutusanAbsen {
  if (!lama || lama.proyek_id === baru.proyek_id) return 'simpan';
  if (baru.status === 'absen') return 'abaikan'; // sudah tercatat di proyek lain
  return lama.status === 'hadir' ? 'bentrok' : 'ganti'; // hadir mengalahkan absen
}

export interface SesiKosong {
  tukang_id: string;
  tanggal: string;
  sesi: Sesi;
}

/**
 * Sesi yang belum diisi: sudah ada tukang lain yang dicatat pada sesi itu, tetapi tukang ini belum.
 * Hanya untuk tukang yang punya tarif pada tanggal itu. Hari tanpa catatan sama sekali dianggap libur.
 */
export function sesiBelumDiisi(periode: Periode, tukangIds: string[], absen: Absen[], tarif: Tarif[]): { kosong: SesiKosong[]; hariTanpaCatatan: string[] } {
  const kunci = (tanggal: string, sesi: Sesi) => `${tanggal}|${sesi}`;
  const terisi = new Map<string, Set<string>>();
  for (const a of absen) {
    if (!dalam(a.tanggal, periode)) continue;
    const k = kunci(a.tanggal, a.sesi);
    if (!terisi.has(k)) terisi.set(k, new Set());
    terisi.get(k)!.add(a.tukang_id);
  }
  const kosong: SesiKosong[] = [];
  const hariTanpaCatatan: string[] = [];
  for (const tanggal of tanggalDalam(periode)) {
    if (!SEMUA_SESI.some((s) => terisi.has(kunci(tanggal, s)))) {
      hariTanpaCatatan.push(tanggal);
      continue;
    }
    for (const sesi of SEMUA_SESI) {
      const ada = terisi.get(kunci(tanggal, sesi));
      if (!ada) continue;
      for (const tukang_id of tukangIds) {
        if (!ada.has(tukang_id) && tarifPada(tarif, tukang_id, tanggal) !== null) kosong.push({ tukang_id, tanggal, sesi });
      }
    }
  }
  return { kosong, hariTanpaCatatan };
}
