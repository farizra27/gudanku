/**
 * UpahKu — aturan isian absen yang belum tersimpan di database (fungsi murni, diuji di tests/upahku-draf.test.mjs).
 * Tiap ketukan masuk ke sini dulu, jadi isian tidak hilang bila sinyal putus atau aplikasi tertutup.
 */
import type { Sesi, StatusAbsen } from './hitung';

export interface HasilSimpan {
  tukang_id: string;
  hasil: 'tersimpan' | 'bentrok' | 'berubah' | 'proyek_lain' | 'terkunci';
  proyek_id: string | null;
  proyek_nama: string | null;
  status: StatusAbsen | null;
  versi: number | null;
  oleh: string | null;
}

export interface Masalah {
  jenis: 'bentrok' | 'berubah' | 'ditolak';
  pesan: string;
  /** Versi catatan yang berlaku sekarang, dipakai bila pengguna tetap memilih isiannya */
  versi: number | null;
}

export interface BarisDraf {
  /** null = kosongkan catatan */
  status: StatusAbsen | null;
  /** Versi catatan database yang dilihat saat mengisi; null = belum ada catatan */
  dasar: number | null;
  /** Simpan sudah ditekan; dikirim otomatis saat ada sinyal */
  antre: boolean;
  /** Ditolak database dan menunggu pilihan pengguna */
  masalah?: Masalah;
}

export interface Lembar {
  proyek_id: string;
  tanggal: string;
  sesi: Sesi;
  baris: Record<string, BarisDraf>;
}

export type Draf = Record<string, Lembar>;
export type KunciLembar = Pick<Lembar, 'proyek_id' | 'tanggal' | 'sesi'>;

export const kunciLembar = (l: KunciLembar) => `${l.tanggal}|${l.sesi}|${l.proyek_id}`;

/** Ganti beberapa baris sekaligus. null = buang baris dari draf. Lembar kosong ikut dibuang. */
export function aturBaris(draf: Draf, lembar: KunciLembar, ubah: Record<string, BarisDraf | null>): Draf {
  const k = kunciLembar(lembar);
  const baris = { ...draf[k]?.baris };
  for (const [id, b] of Object.entries(ubah)) {
    if (b) baris[id] = b;
    else delete baris[id];
  }
  const { [k]: _lama, ...lain } = draf;
  if (Object.keys(baris).length === 0) return lain;
  return { ...lain, [k]: { proyek_id: lembar.proyek_id, tanggal: lembar.tanggal, sesi: lembar.sesi, baris } };
}

/** Tombol Simpan: semua isian di lembar ini boleh dikirim, kecuali yang masih bermasalah. */
export function antrekan(draf: Draf, lembar: KunciLembar): Draf {
  const l = draf[kunciLembar(lembar)];
  if (!l) return draf;
  return aturBaris(draf, lembar, Object.fromEntries(Object.entries(l.baris).filter(([, b]) => !b.masalah).map(([id, b]) => [id, { ...b, antre: true }])));
}

export interface BarisKirim {
  tukang_id: string;
  status: StatusAbsen | null;
  dasar: number | null;
}

export function barisKirim(l: Lembar): BarisKirim[] {
  return Object.entries(l.baris)
    .filter(([, b]) => b.antre && !b.masalah)
    .map(([tukang_id, b]) => ({ tukang_id, status: b.status, dasar: b.dasar }));
}

const pesanMasalah = (h: HasilSimpan) =>
  h.hasil === 'terkunci'
    ? 'Upah periode ini sudah dibayar, jadi absennya terkunci. Koreksinya diisi di Bayar Upah periode berikutnya.'
    : h.hasil === 'bentrok'
    ? `Sudah hadir di ${h.proyek_nama || 'proyek lain'} pada sesi ini${h.oleh ? `, dicatat ${h.oleh}` : ''}.`
    : h.status
      ? `Sudah diubah${h.oleh ? ` ${h.oleh}` : ''} menjadi ${h.status}.`
      : 'Catatan ini baru saja dikosongkan akun lain.';

/** Terapkan jawaban database. Baris yang diubah lagi selama pengiriman tidak hilang, hanya memakai versi terbaru. */
export function terapkanHasil(draf: Draf, lembar: KunciLembar, terkirim: BarisKirim[], hasil: HasilSimpan[]): Draf {
  const l = draf[kunciLembar(lembar)];
  if (!l) return draf;
  const ubah: Record<string, BarisDraf | null> = {};
  for (const h of hasil) {
    const kirim = terkirim.find((t) => t.tukang_id === h.tukang_id);
    const kini = l.baris[h.tukang_id];
    if (!kirim || !kini) continue;
    const diterima = h.hasil === 'tersimpan' || h.hasil === 'proyek_lain';
    const samaPersis = kini.antre && kini.status === kirim.status && kini.dasar === kirim.dasar;
    if (samaPersis) {
      ubah[h.tukang_id] = diterima ? null : { ...kini, antre: false, masalah: { jenis: h.hasil === 'terkunci' ? 'ditolak' : (h.hasil as 'bentrok' | 'berubah'), pesan: pesanMasalah(h), versi: h.versi } };
    } else if (h.hasil === 'tersimpan' && kini.dasar === kirim.dasar) {
      ubah[h.tukang_id] = { ...kini, dasar: h.proyek_id === lembar.proyek_id ? h.versi : null };
    }
  }
  return aturBaris(draf, lembar, ubah);
}

/** Seluruh kiriman ditolak dengan alasan yang tidak akan berubah bila dicoba lagi (misalnya proyeknya dihapus). */
export function tolakKiriman(draf: Draf, lembar: KunciLembar, terkirim: BarisKirim[], pesan: string): Draf {
  const l = draf[kunciLembar(lembar)];
  if (!l) return draf;
  const ubah: Record<string, BarisDraf> = {};
  for (const t of terkirim) {
    const kini = l.baris[t.tukang_id];
    if (kini?.antre) ubah[t.tukang_id] = { ...kini, antre: false, masalah: { jenis: 'ditolak', pesan, versi: null } };
  }
  return aturBaris(draf, lembar, ubah);
}

export function hitungDraf(draf: Draf): { belumDisimpan: number; belumTerkirim: number; bermasalah: number } {
  const n = { belumDisimpan: 0, belumTerkirim: 0, bermasalah: 0 };
  for (const l of Object.values(draf)) {
    for (const b of Object.values(l.baris)) {
      if (b.masalah) n.bermasalah += 1;
      else if (b.antre) n.belumTerkirim += 1;
      else n.belumDisimpan += 1;
    }
  }
  return n;
}
