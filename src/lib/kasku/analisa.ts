/**
 * KasKu — hitungan untuk halaman Admin (Ringkasan, Semua Catatan, Rincian Proyek, Laporan, Perlu Diperiksa).
 * Fungsi murni tanpa akses data; diuji lewat `npm run test:kasku`. Semua angka berasal dari catatan yang sama
 * dengan buku kas, dan catatan yang dicoret tidak pernah ikut dijumlah.
 */
import {
  dampakLaci, geserBulan, geserHari, saldoLaci, tanggalLokal, namaBulan, tanggalPendek,
  type Buku, type Catatan, type HitungLaci, type IsiBuku, type Proyek,
} from './hitung.ts';

// ---------- Periode ----------

export type Periode = 'BULAN_INI' | 'BULAN_LALU' | 'HARI_30' | 'TAHUN_INI' | 'SEMUA' | 'PILIH';

export const PILIHAN_PERIODE: { id: Periode; label: string }[] = [
  { id: 'BULAN_INI', label: 'Bulan Ini' },
  { id: 'BULAN_LALU', label: 'Bulan Lalu' },
  { id: 'HARI_30', label: '30 Hari' },
  { id: 'TAHUN_INI', label: 'Tahun Ini' },
  { id: 'SEMUA', label: 'Semua' },
  { id: 'PILIH', label: 'Pilih Tanggal' },
];

/** Tanggal YYYY-MM-DD, keduanya ikut dihitung. Kosong = tanpa batas. */
export interface Rentang {
  dari: string;
  sampai: string;
}

const akhirBulan = (bulan: string) => geserHari(`${geserBulan(bulan, 1)}-01`, -1);

export function rentangPeriode(p: Exclude<Periode, 'PILIH'>, hariIni: string): Rentang {
  const bulan = hariIni.slice(0, 7);
  if (p === 'BULAN_INI') return { dari: `${bulan}-01`, sampai: hariIni };
  if (p === 'BULAN_LALU') return { dari: `${geserBulan(bulan, -1)}-01`, sampai: akhirBulan(geserBulan(bulan, -1)) };
  if (p === 'HARI_30') return { dari: geserHari(hariIni, -29), sampai: hariIni };
  if (p === 'TAHUN_INI') return { dari: `${hariIni.slice(0, 4)}-01-01`, sampai: hariIni };
  return { dari: '', sampai: '' };
}

const selisihHari = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/**
 * Rentang pembanding. Rentang yang mulai tanggal 1 dibandingkan dengan tanggal yang sama di bulan sebelumnya
 * (1–23 Des dengan 1–23 Nov, sebulan penuh dengan sebulan penuh), rentang sejak 1 Januari dengan tahun sebelumnya; selain itu dengan jumlah hari yang sama tepat sebelumnya.
 */
export function rentangSebelum(r: Rentang): Rentang | null {
  if (!r.dari || !r.sampai || r.dari > r.sampai) return null;
  const bulan = r.dari.slice(0, 7);
  if (r.dari.endsWith('-01') && r.sampai.startsWith(bulan)) {
    const lalu = geserBulan(bulan, -1);
    const akhir = akhirBulan(lalu);
    const sama = `${lalu}-${r.sampai.slice(8)}`;
    return { dari: `${lalu}-01`, sampai: r.sampai === akhirBulan(bulan) || sama > akhir ? akhir : sama };
  }
  if (r.dari.endsWith('-01-01') && r.sampai.startsWith(r.dari.slice(0, 4))) {
    const lalu = String(Number(r.dari.slice(0, 4)) - 1);
    const sama = `${lalu}${r.sampai.slice(4)}`;
    const akhir = akhirBulan(sama.slice(0, 7));
    return { dari: `${lalu}-01-01`, sampai: sama > akhir ? akhir : sama };
  }
  const hari = selisihHari(r.dari, r.sampai) + 1;
  return { dari: geserHari(r.dari, -hari), sampai: geserHari(r.dari, -1) };
}

export const dalamRentang = (tanggal: string, r: Rentang) => (!r.dari || tanggal >= r.dari) && (!r.sampai || tanggal <= r.sampai);

export function sebutRentang(r: Rentang): string {
  const t = (x: string) => `${tanggalPendek(x)} ${x.slice(0, 4)}`;
  if (!r.dari && !r.sampai) return 'Sejak buku dimulai';
  if (!r.dari) return `Sampai ${t(r.sampai)}`;
  if (!r.sampai) return `Sejak ${t(r.dari)}`;
  return r.dari === r.sampai ? t(r.dari) : `${t(r.dari)} sampai ${t(r.sampai)}`;
}

// ---------- Jenis pengeluaran ----------

export const JENIS_PENGELUARAN = ['Material', 'Upah', 'Sewa Alat', 'Transport', 'Makan & Minum', 'Operasional', 'Lainnya'] as const;
export type JenisPengeluaran = (typeof JENIS_PENGELUARAN)[number];

const kataUtuh = (daftar: string) => new RegExp(`(^|[^a-z0-9])(${daftar})(?=$|[^a-z0-9])`);
/** Urutan penting: "Makan tukang" adalah makan, "Upah pasang keramik" adalah upah, "Ongkir semen" adalah transport. */
const ATURAN_JENIS: [JenisPengeluaran, RegExp][] = [
  ['Makan & Minum', kataUtuh('makan|makanan|minum|minuman|konsumsi|snack|kopi|nasi|galon|aqua')],
  ['Upah', kataUtuh('upah|gaji|tukang|kenek|mandor|lembur|borongan|kasbon')],
  ['Sewa Alat', kataUtuh('sewa|rental')],
  ['Transport', kataUtuh('bensin|solar|pertalite|pertamax|bbm|parkir|tol|ongkir|ongkos kirim|ongkos angkut|angkut|transport|ojek|grab|gojek')],
  ['Operasional', kataUtuh('sabun|tisu|tissue|atk|kertas|fotokopi|fotocopy|print|pulsa|kuota|internet|wifi|token listrik|bayar listrik|tagihan|pdam|iuran|materai|meterai|admin bank|biaya admin')],
  ['Material', kataUtuh('material|semen|pasir|batu|split|bata|hebel|batako|paku|kawat|besi|baja|kayu|triplek|multiplek|papan|cat|kuas|keramik|granit|pipa|kabel|lampu|saklar|stop kontak|kran|gypsum|genteng|seng|spandek|lem|baut|sekrup|engsel|kunci|pintu|kaca|waterproofing|thinner|amplas')],
];

export const daftarMaterial = (nama: string[]): Set<string> => new Set(nama.map((n) => n.trim().toLowerCase()).filter(Boolean));

/** Dikelompokkan dari tulisan keterangan, karena catatan tidak menyimpan jenis. Nama yang sama persis dengan Master Material selalu Material. */
export function jenisPengeluaran(keterangan: string, material: Set<string> = new Set()): JenisPengeluaran {
  const t = keterangan.trim().toLowerCase();
  if (material.has(t)) return 'Material';
  return ATURAN_JENIS.find(([, r]) => r.test(t))?.[0] ?? 'Lainnya';
}

// ---------- Ringkasan & kelompok ----------

export interface Arus {
  saldoAwal: number;
  masuk: number;
  keluarLaci: number;
  keluarBank: number;
  selisih: number;
  saldoAkhir: number;
  /** keluarLaci + keluarBank */
  keluar: number;
  proyek: number;
  harian: number;
  jumlah: number;
}

export function arusKas(buku: Buku, catatan: Catatan[], r: Rentang): Arus {
  const saldoAwal = r.dari ? saldoLaci(buku, catatan.filter((c) => c.tanggal < r.dari)) : buku.saldo_awal;
  const a: Arus = { saldoAwal, masuk: 0, keluarLaci: 0, keluarBank: 0, selisih: 0, saldoAkhir: saldoAwal, keluar: 0, proyek: 0, harian: 0, jumlah: 0 };
  for (const c of catatan) {
    if (c.dicoret || !dalamRentang(c.tanggal, r)) continue;
    a.jumlah += 1;
    a.saldoAkhir += dampakLaci(c);
    if (c.jenis === 'masuk') a.masuk += c.nominal;
    else if (c.jenis === 'selisih') a.selisih += c.nominal;
    else {
      if (c.dari === 'laci') a.keluarLaci += c.nominal;
      else a.keluarBank += c.nominal;
      a.keluar += c.nominal;
      if (c.proyek_id) a.proyek += c.nominal;
      else a.harian += c.nominal;
    }
  }
  return a;
}

export type Pengelompokan = 'PROYEK' | 'JENIS' | 'PENCATAT' | 'BULAN' | 'KETERANGAN';

export const PILIHAN_KELOMPOK: { id: Pengelompokan; label: string }[] = [
  { id: 'PROYEK', label: 'Proyek' },
  { id: 'JENIS', label: 'Jenis Pengeluaran' },
  { id: 'KETERANGAN', label: 'Keterangan' },
  { id: 'PENCATAT', label: 'Pencatat' },
  { id: 'BULAN', label: 'Bulan' },
];

export interface Kelompok {
  kunci: string;
  nama: string;
  jumlah: number;
  laci: number;
  bank: number;
  total: number;
  /** persen dari seluruh pengeluaran */
  bagian: number;
  perBulan: Record<string, number>;
}

export const HARIAN = 'harian';
export const TANPA_PENCATAT = 'Tanpa Nama';

/** Pengeluaran yang tidak dicoret, terbesar dulu (Bulan: terbaru dulu). */
export function kelompokkan(catatan: Catatan[], menurut: Pengelompokan, proyek: Proyek[], material: Set<string>): Kelompok[] {
  const nama = new Map(proyek.map((p) => [p.id, p.nama]));
  const label = (c: Catatan): [string, string] => {
    if (menurut === 'PROYEK') return c.proyek_id ? [c.proyek_id, nama.get(c.proyek_id) ?? 'Proyek'] : [HARIAN, 'Pengeluaran Harian'];
    if (menurut === 'JENIS') {
      const j = jenisPengeluaran(c.keterangan, material);
      return [j, j];
    }
    if (menurut === 'PENCATAT') return [c.oleh ?? '', c.oleh || TANPA_PENCATAT];
    if (menurut === 'BULAN') return [c.tanggal.slice(0, 7), namaBulan(c.tanggal.slice(0, 7))];
    const k = c.keterangan.trim().replace(/\s+/g, ' ');
    return [k.toLowerCase(), k || 'Tanpa keterangan'];
  };
  const m = new Map<string, Kelompok>();
  let semua = 0;
  for (const c of catatan) {
    if (c.dicoret || c.jenis !== 'keluar') continue;
    const [kunci, n] = label(c);
    let k = m.get(kunci);
    if (!k) m.set(kunci, (k = { kunci, nama: n, jumlah: 0, laci: 0, bank: 0, total: 0, bagian: 0, perBulan: {} }));
    k.jumlah += 1;
    k[c.dari] += c.nominal;
    k.total += c.nominal;
    const b = c.tanggal.slice(0, 7);
    k.perBulan[b] = (k.perBulan[b] ?? 0) + c.nominal;
    semua += c.nominal;
  }
  const hasil = [...m.values()];
  for (const k of hasil) k.bagian = (k.total / semua) * 100;
  return hasil.sort((a, b) => (menurut === 'BULAN' ? b.kunci.localeCompare(a.kunci) : b.total - a.total || a.nama.localeCompare(b.nama, 'id')));
}

export interface TitikBulan {
  bulan: string;
  laci: number;
  bank: number;
}

/** Pengeluaran per bulan sampai `akhir` (YYYY-MM), bulan tanpa pengeluaran tetap ada, tidak lebih awal dari `mulai`. */
export function pengeluaranPerBulan(catatan: Catatan[], mulai: string, akhir: string, maks = 12): TitikBulan[] {
  const hasil: TitikBulan[] = [];
  for (let b = akhir; hasil.length < maks && b >= mulai; b = geserBulan(b, -1)) hasil.unshift({ bulan: b, laci: 0, bank: 0 });
  const ada = new Map(hasil.map((t) => [t.bulan, t]));
  for (const c of catatan) {
    const t = c.dicoret || c.jenis !== 'keluar' ? undefined : ada.get(c.tanggal.slice(0, 7));
    if (t) t[c.dari] += c.nominal;
  }
  return hasil;
}

export type StatusKontrak = 'Aman' | 'Waspada' | 'Lewat Kontrak';

/** Batas sama dengan Kontrol Budget RaB.Ku: di bawah 80% aman, 80–100% waspada. null = nilai kontrak belum diisi. */
export function statusKontrak(biaya: number, kontrak: number): { persen: number; status: StatusKontrak } | null {
  if (kontrak <= 0) return null;
  const persen = (biaya / kontrak) * 100;
  return { persen, status: persen > 100 ? 'Lewat Kontrak' : persen >= 80 ? 'Waspada' : 'Aman' };
}

// ---------- Saring & urut ----------

export interface Saringan extends Rentang {
  cari: string;
  jenis: '' | Catatan['jenis'];
  sumber: '' | Catatan['dari'];
  /** id proyek, 'harian', atau kosong */
  proyek: string;
  kelompok: '' | JenisPengeluaran;
  pencatat: string;
  nota: '' | 'ada' | 'tanpa';
  status: 'aktif' | 'dicoret' | 'semua';
  min: number;
  maks: number;
}

export const SARINGAN_KOSONG: Saringan = {
  dari: '', sampai: '', cari: '', jenis: '', sumber: '', proyek: '', kelompok: '', pencatat: '', nota: '', status: 'aktif', min: 0, maks: 0,
};

export const adaNota = (c: Catatan) => Boolean(c.foto || c.ada_foto);

export function saring(catatan: Catatan[], f: Saringan, proyek: Proyek[], material: Set<string>): Catatan[] {
  const nama = new Map(proyek.map((p) => [p.id, p.nama]));
  const kata = f.cari.toLowerCase().split(/\s+/).filter(Boolean);
  const angkaCari = f.cari.replace(/[.\s]|rp/gi, '');
  return catatan.filter((c) => {
    if (!dalamRentang(c.tanggal, f)) return false;
    if (f.status !== 'semua' && Boolean(c.dicoret) !== (f.status === 'dicoret')) return false;
    if (f.jenis && c.jenis !== f.jenis) return false;
    // Sumber, proyek, dan nota hanya punya arti untuk pengeluaran
    if ((f.sumber || f.proyek || f.kelompok || f.nota) && c.jenis !== 'keluar') return false;
    if (f.sumber && c.dari !== f.sumber) return false;
    if (f.proyek && (f.proyek === HARIAN ? c.proyek_id !== null : c.proyek_id !== f.proyek)) return false;
    if (f.kelompok && jenisPengeluaran(c.keterangan, material) !== f.kelompok) return false;
    if (f.pencatat && (c.oleh || TANPA_PENCATAT) !== f.pencatat) return false;
    if (f.nota && adaNota(c) !== (f.nota === 'ada')) return false;
    const n = Math.abs(c.nominal);
    if ((f.min && n < f.min) || (f.maks && n > f.maks)) return false;
    if (kata.length === 0) return true;
    const isi = `${c.keterangan} ${c.proyek_id ? nama.get(c.proyek_id) ?? '' : ''} ${c.oleh ?? ''}`.toLowerCase();
    return kata.every((k) => isi.includes(k)) || (/^\d+$/.test(angkaCari) && String(n).includes(angkaCari));
  });
}

export type Urutan = 'BARU' | 'LAMA' | 'BESAR' | 'KECIL';

export function urutkan(catatan: Catatan[], u: Urutan): Catatan[] {
  const waktu = (a: Catatan, b: Catatan) => a.tanggal.localeCompare(b.tanggal) || a.dibuat.localeCompare(b.dibuat) || a.id.localeCompare(b.id);
  const n = (c: Catatan) => Math.abs(c.nominal);
  return [...catatan].sort((a, b) =>
    u === 'LAMA' ? waktu(a, b) : u === 'BARU' ? waktu(b, a) : (u === 'BESAR' ? n(b) - n(a) : n(a) - n(b)) || waktu(b, a)
  );
}

// ---------- Perlu diperiksa ----------

/**
 * Pindah proyek = baris lama dicoret dan baris baru dibuat pada saat yang sama (db.pindahkanCatatan).
 * Mengembalikan pasangan id baru → baris lama.
 */
export function pasanganPindah(catatan: Catatan[]): Map<string, Catatan> {
  const isi = (c: Catatan) => [c.tanggal, c.jenis, c.nominal, c.dari, c.keterangan].join('|');
  const coretan = new Map<string, Catatan[]>();
  for (const c of catatan) if (c.dicoret) coretan.set(isi(c), [...(coretan.get(isi(c)) ?? []), c]);
  const hasil = new Map<string, Catatan>();
  for (const c of catatan) {
    const asal = coretan.get(isi(c))?.find((l) => l.id !== c.id && l.proyek_id !== c.proyek_id && Math.abs(Date.parse(l.dicoret!) - Date.parse(c.dibuat)) < 2000);
    if (asal) hasil.set(c.id, asal);
  }
  return hasil;
}

export const BATAS_NOTA = 100_000;
export const BATAS_TERLAMBAT = 3;
export const BATAS_HITUNG = 7;

export type JenisTemuan = 'LACI_MINUS' | 'KEMBAR' | 'BESAR' | 'TANPA_NOTA' | 'TERLAMBAT' | 'SELISIH' | 'DICORET';

export interface Temuan {
  id: JenisTemuan;
  judul: string;
  keterangan: string;
  catatan: Catatan[];
}

/** Hanya petunjuk untuk dilihat lagi. Tidak ada yang diubah atau diblokir. */
export function periksa(buku: Buku, catatan: Catatan[], r: Rentang, material: Set<string>): Temuan[] {
  const pindah = pasanganPindah(catatan);
  const dipindah = new Set([...pindah.values()].map((c) => c.id));
  const aktif = catatan.filter((c) => !c.dicoret);
  const dilihat = aktif.filter((c) => dalamRentang(c.tanggal, r));
  const keluar = dilihat.filter((c) => c.jenis === 'keluar');

  // Sisa laci di akhir hari; dalam sehari urutan catat tidak selalu sama dengan urutan uangnya
  const perHari = new Map<string, Catatan[]>();
  for (const c of urutkan(aktif, 'LAMA')) perHari.set(c.tanggal, [...(perHari.get(c.tanggal) ?? []), c]);
  let saldo = buku.saldo_awal;
  const minus: Catatan[] = [];
  for (const [tanggal, c] of perHari) {
    saldo += c.reduce((t, x) => t + dampakLaci(x), 0);
    const keluarTerakhir = c.filter((x) => dampakLaci(x) < 0).pop();
    if (saldo < 0 && keluarTerakhir && dalamRentang(tanggal, r)) minus.push(keluarTerakhir);
  }

  const kembar = new Map<string, Catatan[]>();
  for (const c of dilihat) {
    if (c.jenis === 'selisih') continue;
    const k = [c.tanggal, c.jenis, c.nominal, c.proyek_id, c.dari].join('|');
    kembar.set(k, [...(kembar.get(k) ?? []), c]);
  }

  const perJenis = new Map<JenisPengeluaran, number[]>();
  for (const c of aktif) {
    if (c.jenis !== 'keluar') continue;
    const j = jenisPengeluaran(c.keterangan, material);
    perJenis.set(j, [...(perJenis.get(j) ?? []), c.nominal]);
  }
  const tengah = new Map([...perJenis].filter(([, n]) => n.length >= 5).map(([j, n]) => [j, n.sort((a, b) => a - b)[Math.floor((n.length - 1) / 2)]]));

  const semua: Temuan[] = [
    { id: 'LACI_MINUS', judul: 'Sisa Laci Minus', keterangan: 'Uang keluar lebih besar daripada uang di laci pada akhir hari itu. Mungkin ada uang masuk yang belum dicatat, atau dibayar dari bank.', catatan: minus },
    { id: 'KEMBAR', judul: 'Mungkin Tercatat Dua Kali', keterangan: 'Tanggal, jumlah, dan tujuannya sama.', catatan: [...kembar.values()].filter((k) => k.length > 1).flat() },
    {
      id: 'BESAR', judul: 'Jauh Lebih Besar dari Biasanya', keterangan: 'Lebih dari 5 kali nilai tengah pengeluaran sejenis. Periksa jumlah nolnya.',
      catatan: keluar.filter((c) => c.nominal > 5 * (tengah.get(jenisPengeluaran(c.keterangan, material)) ?? Infinity)),
    },
    { id: 'TANPA_NOTA', judul: 'Belum Ada Foto Nota', keterangan: 'Pengeluaran mulai Rp. 100.000 tanpa foto nota.', catatan: keluar.filter((c) => c.nominal >= BATAS_NOTA && !adaNota(c)) },
    {
      id: 'TERLAMBAT', judul: 'Dicatat Terlambat', keterangan: `Ditulis ${BATAS_TERLAMBAT} hari atau lebih setelah tanggalnya.`,
      catatan: dilihat.filter((c) => !pindah.has(c.id) && selisihHari(c.tanggal, tanggalLokal(new Date(c.dibuat))) >= BATAS_TERLAMBAT),
    },
    { id: 'SELISIH', judul: 'Selisih Uang di Laci', keterangan: 'Uang di laci tidak sama dengan catatan saat dihitung.', catatan: dilihat.filter((c) => c.jenis === 'selisih') },
    { id: 'DICORET', judul: 'Catatan Dicoret', keterangan: 'Sudah tidak dihitung. Catatan yang dipindah ke proyek lain tidak ikut di sini.', catatan: catatan.filter((c) => c.dicoret && !dipindah.has(c.id) && dalamRentang(c.tanggal, r)) },
  ];
  return semua.map((t) => ({ ...t, catatan: t.id === 'KEMBAR' ? t.catatan : urutkan(t.catatan, 'BARU') }));
}

/** Hari sejak uang di laci terakhir dihitung; null = belum pernah. */
export function hariSejakHitung(hitung: HitungLaci[], hariIni: string): number | null {
  if (hitung.length === 0) return null;
  return selisihHari(hitung.reduce((t, h) => (h.tanggal > t ? h.tanggal : t), ''), hariIni);
}

export const daftarPencatat = (isi: IsiBuku): string[] => [...new Set(isi.catatan.map((c) => c.oleh || TANPA_PENCATAT))].sort((a, b) => a.localeCompare(b, 'id'));
