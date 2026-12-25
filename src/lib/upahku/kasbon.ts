/**
 * UpahKu — hitungan layar Kasbon (fungsi murni, tanpa import, supaya mudah diuji: `npm run test:upahku`).
 * Sisa kasbon per tukang ada di hitung.ts (sisaKasbon), karena dipakai juga oleh Bayar Upah.
 */

export interface CatatanKasbon {
  id: string;
  tukang_id: string;
  /** Tanggal uang diberikan, YYYY-MM-DD (WITA) */
  tanggal: string;
  nominal: number;
  /** Waktu dicatat di database, ISO */
  created_at: string;
  dicoret?: string | null;
}

/** Gajian yang sudah dibayar. Bentuknya mengikuti BarisBayar di data.ts. */
export interface PotonganKasbon {
  tukang_id: string;
  periode: { mulai: string; selesai: string };
  potongan_kasbon: number;
  /** Waktu ditandai dibayar, ISO */
  created_at: string;
}

export type BarisBuku<K extends CatatanKasbon = CatatanKasbon> =
  | { jenis: 'beri'; tanggal: string; kasbon: K; sisa: number; bisaDicoret: boolean }
  | { jenis: 'potong'; tanggal: string; potongan: PotonganKasbon; sisa: number };

/** Tanggal WITA dari waktu database */
const tanggalWita = (iso: string) => new Date(Date.parse(iso) + 8 * 3_600_000).toISOString().slice(0, 10);

/**
 * Buku kasbon satu tukang, dari yang paling lama, dengan sisa setelah tiap baris.
 * Kasbon yang dicatat sebelum potongan terakhir sudah ikut terpotong, jadi tidak bisa dicoret lagi:
 * mencoretnya membuat sisa minus. Database menjaga aturan yang sama.
 */
export function bukuKasbon<K extends CatatanKasbon>(kasbon: K[], potongan: PotonganKasbon[], tukangId: string): BarisBuku<K>[] {
  const milik = potongan.filter((p) => p.tukang_id === tukangId && p.potongan_kasbon > 0);
  const terakhir = Math.max(-Infinity, ...milik.map((p) => Date.parse(p.created_at)));
  const baris = [
    ...kasbon.filter((k) => k.tukang_id === tukangId).map((kasbon) => ({ jenis: 'beri' as const, tanggal: kasbon.tanggal, saat: Date.parse(kasbon.created_at), kasbon })),
    ...milik.map((potongan) => ({ jenis: 'potong' as const, tanggal: tanggalWita(potongan.created_at), saat: Date.parse(potongan.created_at), potongan })),
  ].sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.saat - b.saat);

  let sisa = 0;
  return baris.map((b): BarisBuku<K> => {
    if (b.jenis === 'potong') {
      sisa -= b.potongan.potongan_kasbon;
      return { jenis: 'potong', tanggal: b.tanggal, potongan: b.potongan, sisa };
    }
    if (!b.kasbon.dicoret) sisa += b.kasbon.nominal;
    return { jenis: 'beri', tanggal: b.tanggal, kasbon: b.kasbon, sisa, bisaDicoret: b.saat > terakhir };
  });
}

export interface UpahGajian {
  /** Upah penuh sebelum potongan kasbon */
  upah: number;
  /** Gajian ini sudah dibayar, jadi tidak ada potongan lagi di periode ini */
  sudahDibayar: boolean;
}

export interface BagiKasbon {
  sisa: number;
  /** Dipotong di gajian ini, paling banyak sebesar upahnya */
  potong: number;
  /** Terbawa ke gajian berikutnya */
  terbawa: number;
}

export function bagiKasbon(sisa: number, u: UpahGajian): BagiKasbon {
  const potong = u.sudahDibayar ? 0 : Math.min(sisa, Math.max(0, u.upah));
  return { sisa, potong, terbawa: sisa - potong };
}

export function jumlahKasbon(semua: BagiKasbon[]): BagiKasbon & { orang: number } {
  const j = { sisa: 0, potong: 0, terbawa: 0, orang: 0 };
  for (const b of semua) {
    if (b.sisa <= 0) continue;
    j.sisa += b.sisa;
    j.potong += b.potong;
    j.terbawa += b.terbawa;
    j.orang += 1;
  }
  return j;
}

export type BarisCatatan<K extends CatatanKasbon = CatatanKasbon> = { id: string; tukang_id: string; tanggal: string } & ({ jenis: 'beri'; kasbon: K } | { jenis: 'potong'; potongan: PotonganKasbon });

/** Kasbon dan potongan semua tukang, dari yang terbaru. */
export function catatanTerakhir<K extends CatatanKasbon>(kasbon: K[], potongan: PotonganKasbon[], banyak: number): BarisCatatan<K>[] {
  return [
    ...kasbon.map((k) => ({ saat: k.created_at, isi: { id: k.id, tukang_id: k.tukang_id, tanggal: k.tanggal, jenis: 'beri' as const, kasbon: k } })),
    ...potongan
      .filter((p) => p.potongan_kasbon > 0)
      .map((p) => ({ saat: p.created_at, isi: { id: `${p.tukang_id}|${p.periode.mulai}`, tukang_id: p.tukang_id, tanggal: tanggalWita(p.created_at), jenis: 'potong' as const, potongan: p } })),
  ]
    .sort((a, b) => b.isi.tanggal.localeCompare(a.isi.tanggal) || Date.parse(b.saat) - Date.parse(a.saat))
    .slice(0, banyak)
    .map((x) => x.isi);
}
