/** UpahKu — aturan isian dan penghapusan proyek. Fungsi murni, tanpa database. */
import type { ProjectRecord } from '@/types/database';
import type { PemakaianProyek } from './data';

export interface IsianProyek {
  nama: string;
  pemilik: string;
  alamat: string;
  maps: string;
  /** m2, kosong = tidak diisi */
  luas: string;
  mulai: string;
  /** Kosong = belum diperkirakan */
  selesai: string;
}
export type GalatProyek = Partial<Record<keyof IsianProyek, string>>;

export const isianProyek = (p: ProjectRecord | null, hariIni: string): IsianProyek => ({
  nama: p?.project_name ?? '',
  pemilik: p?.owner_name ?? '',
  alamat: p?.address ?? '',
  maps: p?.google_maps_link ?? '',
  luas: p?.land_area_m2 ? String(p.land_area_m2).replace('.', ',') : '',
  mulai: p?.start_date ?? hariIni,
  selesai: p?.estimated_end_date ?? '',
});

/** Hanya isian yang diubah di sini yang dipasang di atas data terbaru, supaya perubahan dari aplikasi lain tidak tertimpa. */
export const pasangUbahan = (terbaru: IsianProyek, awal: IsianProyek, f: IsianProyek): IsianProyek =>
  Object.fromEntries((Object.keys(f) as (keyof IsianProyek)[]).map((k) => [k, f[k] === awal[k] ? terbaru[k] : f[k]])) as unknown as IsianProyek;

/** "150,5" menjadi 150.5; null bila kosong, NaN bila bukan angka */
export const bacaLuas = (teks: string) => (teks.trim() ? (/^\d+([.,]\d{1,2})?$/.test(teks.trim()) ? Number(teks.trim().replace(',', '.')) : NaN) : null);

const rapi = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Nama harus unik karena GudanKu memakai nama proyek dan gudang sebagai lokasi barang.
 * `namaLain` = nama semua proyek lain dan semua gudang.
 */
export function periksaProyek(f: IsianProyek, namaLain: string[]): GalatProyek {
  const g: GalatProyek = {};
  if (!f.nama.trim()) g.nama = 'Isi nama proyeknya dulu.';
  else if (namaLain.some((n) => rapi(n) === rapi(f.nama))) g.nama = 'Nama ini sudah dipakai proyek atau gudang lain.';
  if (!f.pemilik.trim()) g.pemilik = 'Isi nama pemiliknya dulu.';
  if (f.maps.trim() && !/^https?:\/\/\S+$/i.test(f.maps.trim())) g.maps = 'Tautannya harus diawali https://';
  const luas = bacaLuas(f.luas);
  if (luas !== null && !(luas > 0)) g.luas = 'Isi angka saja, contohnya 150 atau 150,5.';
  if (!f.mulai) g.mulai = 'Isi tanggal mulainya dulu.';
  else if (f.selesai && f.selesai < f.mulai) g.selesai = 'Tidak boleh sebelum tanggal mulai.';
  return g;
}

/** Kenapa proyek belum boleh dihapus; null = boleh. */
export function alasanTidakBisaHapus(p: PemakaianProyek & { gudanku: boolean; rab: number }): string | null {
  const isi = [p.absen > 0 && `${p.absen} absen`, p.borongan > 0 && `${p.borongan} borongan`, p.tambahan > 0 && `${p.tambahan} lembur, bonus, atau koreksi`].filter(Boolean);
  const di = [
    isi.length > 0 && `UpahKu (${isi.join(', ')})`,
    p.gudanku && 'GudanKu (barang, stok, atau progres)',
    p.rab > 0 && `RaB.Ku (${p.rab} RAB)`,
    p.kas > 0 && 'KasKu (catatan uang)',
  ].filter(Boolean);
  return di.length ? `Proyek ini tidak bisa dihapus karena sudah dipakai di ${di.join(', ')}.` : null;
}
