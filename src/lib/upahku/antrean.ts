/**
 * UpahKu — penyimpan isian absen di perangkat dan pengirimnya. Hanya absen yang belum tersimpan dan salinan nama tukang
 * yang disimpan di sini, per akun. Tarif dan upah tidak pernah disimpan di perangkat.
 */
import { useSyncExternalStore } from 'react';
import { GalatUpahku, kirimAbsen, type Tukang } from './data';
import { barisKirim, hitungDraf, kunciLembar, terapkanHasil, tolakKiriman, type Draf, type HasilSimpan, type KunciLembar } from './draf';

const KUNCI_DRAF = 'upahku-draf-v1';
const KUNCI_SALINAN = 'upahku-tukang-v1';
const KOSONG: Draf = {};

let akun: string | null = null;
let kini: Draf = KOSONG;
const pendengar = new Set<() => void>();
const kabari = () => pendengar.forEach((f) => f());

function baca<T>(kunci: string, bawaan: T): T {
  if (!akun || typeof window === 'undefined') return bawaan;
  try {
    return (JSON.parse(window.localStorage.getItem(`${kunci}:${akun}`) || 'null') as T | null) ?? bawaan;
  } catch {
    return bawaan;
  }
}

function tulis(kunci: string, isi: unknown) {
  try {
    window.localStorage.setItem(`${kunci}:${akun}`, JSON.stringify(isi));
  } catch {
    // penyimpanan penuh atau ditutup browser: isian tetap ada di memori sampai halaman ditutup
  }
}

/** Dipanggil saat akun dikenal. Isian akun lain di perangkat yang sama tidak ikut terbaca atau terkirim. */
export function pakaiAkun(id: string | null) {
  if (akun === id) return;
  akun = id;
  kini = baca(KUNCI_DRAF, KOSONG);
  kabari();
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== `${KUNCI_DRAF}:${akun}`) return;
    kini = baca(KUNCI_DRAF, KOSONG); // diubah tab lain
    kabari();
  });
}

export function ubahDraf(ubah: (d: Draf) => Draf) {
  kini = ubah(kini);
  if (akun) tulis(KUNCI_DRAF, kini);
  kabari();
}

const langganan = (f: () => void) => {
  pendengar.add(f);
  return () => {
    pendengar.delete(f);
  };
};
export const useDraf = () => useSyncExternalStore(langganan, () => kini, () => KOSONG);
export const useHitungDraf = () => hitungDraf(useDraf());

export interface SalinanTukang {
  tukang: Pick<Tukang, 'id' | 'nama' | 'aktif'>[];
  /** Tukang yang terakhir hadir, per proyek */
  terakhir: Record<string, string[]>;
}
export const bacaSalinan = () => baca<SalinanTukang | null>(KUNCI_SALINAN, null);
export const tulisSalinan = (s: SalinanTukang) => {
  if (akun) tulis(KUNCI_SALINAN, s);
};

export interface LaporanKirim {
  tersimpan: number;
  bermasalah: number;
  galat: GalatUpahku | null;
}

const pendengarHasil = new Set<(l: KunciLembar, hasil: HasilSimpan[]) => void>();
/** Dipanggil sesaat sebelum draf dibersihkan, supaya layar menampilkan catatan baru tanpa berkedip kosong. */
export const dengarHasil = (f: (l: KunciLembar, hasil: HasilSimpan[]) => void) => {
  pendengarHasil.add(f);
  return () => {
    pendengarHasil.delete(f);
  };
};

let sedang: Promise<LaporanKirim> | null = null;

/** Kirim semua isian yang sudah ditekan Simpan. Aman dipanggil kapan saja; hanya satu pengiriman berjalan sekaligus. */
export function kirimAntrean(): Promise<LaporanKirim> {
  if (sedang) return sedang.then(() => kirimAntrean());
  const kerja = jalankan().finally(() => {
    if (sedang === kerja) sedang = null;
  });
  sedang = kerja;
  return kerja;
}

async function jalankan(): Promise<LaporanKirim> {
  const laporan: LaporanKirim = { tersimpan: 0, bermasalah: 0, galat: null };
  const pemilik = akun;
  for (const lembar of Object.values(kini)) {
    const baris = barisKirim(lembar);
    if (baris.length === 0) continue;
    try {
      const hasil = await kirimAbsen(lembar, baris);
      if (akun !== pemilik) return laporan;
      pendengarHasil.forEach((f) => f(lembar, hasil));
      ubahDraf((d) => terapkanHasil(d, lembar, baris, hasil));
      const masalah = hasil.filter((h) => h.hasil !== 'tersimpan' && h.hasil !== 'proyek_lain').length;
      laporan.bermasalah += masalah;
      laporan.tersimpan += hasil.length - masalah;
    } catch (e) {
      if (akun !== pemilik) return laporan;
      const galat = e instanceof GalatUpahku ? e : new GalatUpahku((e as Error).message);
      laporan.galat = galat;
      if (galat.jenis !== 'ditolak') return laporan; // sambungan atau login: lembar lain pasti gagal juga
      ubahDraf((d) => tolakKiriman(d, lembar, baris, galat.message));
      laporan.bermasalah += baris.length;
    }
  }
  return laporan;
}

export const adaAntrean = () => Object.values(kini).some((l) => barisKirim(l).length > 0);
export const isiLembar = (d: Draf, l: KunciLembar) => d[kunciLembar(l)]?.baris ?? {};
