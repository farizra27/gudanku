/**
 * KasKu — tipe data dan seluruh aturan hitung (fungsi murni, tanpa import, supaya mudah diuji:
 * `npm run test:kasku`). Saldo dan keuntungan SELALU dihitung dari catatan, tidak pernah disimpan.
 */

export type JenisCatatan = 'masuk' | 'keluar' | 'selisih';
export type SumberUang = 'laci' | 'bank';

export interface Buku {
  id: string;
  nama: string;
  saldo_awal: number;
  /** YYYY-MM-DD; catatan sebelum tanggal ini ditolak karena sudah termasuk saldo awal */
  tanggal_mulai: string;
  diubah: string;
}

export interface Proyek {
  id: string;
  nama: string;
  nilai_kontrak: number;
  diterima_klien: number;
  status: 'berjalan' | 'ditutup';
  diubah: string;
  /** true = sudah tidak ada di GudanKu/RaB.Ku: tidak bisa dipilih lagi, catatan lamanya tetap dihitung */
  hilang?: boolean;
}

/** Nama bersama dari GudanKu/RaB.Ku. KasKu hanya membaca, tidak pernah membuat atau mengubahnya. */
export interface Acuan {
  proyek: { id: string; nama: string; status: string | null }[];
  material: { id: string; nama: string }[];
}

export interface Catatan {
  id: string;
  tanggal: string;
  jenis: JenisCatatan;
  /** Bilangan bulat rupiah, selalu positif. Hanya jenis 'selisih' yang boleh negatif. */
  nominal: number;
  /** null = Harian (atau bukan biaya, untuk uang masuk dan selisih) */
  proyek_id: string | null;
  dari: SumberUang;
  keterangan: string;
  /** data URL JPEG kecil */
  foto: string | null;
  dibuat: string;
  dicoret: string | null;
  /** true = fotonya ada di server dan diambil saat dilihat (foto = null di perangkat ini) */
  ada_foto?: boolean;
  /** Nama akun pencatat, diisi database */
  oleh?: string | null;
}

export interface HitungLaci {
  id: string;
  tanggal: string;
  saldo_buku: number;
  uang_fisik: number;
  selisih: number;
  dibuat: string;
}

export interface IsiBuku {
  buku: Buku | null;
  proyek: Proyek[];
  catatan: Catatan[];
  hitung: HitungLaci[];
}

export const NOMINAL_MAKS = 999_999_999_999;

// ---------- Uang & tanggal ----------

export function titik(n: number): string {
  return String(Math.abs(Math.trunc(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Format sama dengan formatRupiah() GudanKu: "Rp. 1.500.000", negatif "-Rp. 5.000". */
export function rupiah(n: number): string {
  return `${n < 0 ? '-' : ''}Rp. ${titik(n)}`;
}

/** Tanda selalu ditulis, supaya arti tidak bergantung pada warna. */
export function bertanda(n: number): string {
  return `${n < 0 ? '−' : '+'} ${titik(n)}`;
}

/** Ketikan bebas ("1.250.000") → bilangan bulat. */
export function angka(teks: string): number {
  const d = teks.replace(/\D/g, '').slice(0, 12);
  return d ? Number(d) : 0;
}

export function tekanAngka(sekarang: number, tombol: string): number {
  if (tombol === 'Hapus') return Math.floor(sekarang / 10);
  const n = Number(`${sekarang}${tombol}`);
  return n > NOMINAL_MAKS ? sekarang : n;
}

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** Tanggal setempat di HP, bukan UTC (di Indonesia, UTC masih "kemarin" sampai pagi). */
export function tanggalLokal(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function geserHari(tanggal: string, hari: number): string {
  const [y, m, d] = tanggal.split('-').map(Number);
  return tanggalLokal(new Date(y, m - 1, d + hari, 12));
}

export function geserBulan(bulan: string, n: number): string {
  const [y, m] = bulan.split('-').map(Number);
  return tanggalLokal(new Date(y, m - 1 + n, 1, 12)).slice(0, 7);
}

export function namaBulan(bulan: string): string {
  const [y, m] = bulan.split('-').map(Number);
  return `${BULAN[m - 1]} ${y}`;
}

export function tanggalPendek(tanggal: string): string {
  const [, m, d] = tanggal.split('-').map(Number);
  return `${d} ${BULAN[m - 1].slice(0, 3)}`;
}

export function sebutTanggal(tanggal: string, hariIni: string): string {
  if (tanggal === hariIni) return 'Hari ini';
  if (tanggal === geserHari(hariIni, -1)) return 'Kemarin';
  return `${tanggalPendek(tanggal)} ${tanggal.slice(0, 4)}`;
}

// ---------- Laci ----------

/** Pengaruh satu catatan ke uang di laci. Dicoret atau dibayar dari bank = nol. */
export function dampakLaci(c: Catatan): number {
  if (c.dicoret) return 0;
  if (c.jenis === 'masuk') return c.nominal;
  if (c.jenis === 'selisih') return c.nominal;
  return c.dari === 'laci' ? -c.nominal : 0;
}

export function saldoLaci(buku: Buku, catatan: Catatan[]): number {
  return catatan.reduce((s, c) => s + dampakLaci(c), buku.saldo_awal);
}

function urut(a: Catatan, b: Catatan): number {
  return a.tanggal.localeCompare(b.tanggal) || a.dibuat.localeCompare(b.dibuat) || a.id.localeCompare(b.id);
}

export interface BarisHalaman {
  catatan: Catatan;
  saldo: number;
}

export interface Halaman {
  saldoAwal: number;
  baris: BarisHalaman[];
  masuk: number;
  keluarLaci: number;
  keluarBank: number;
  selisih: number;
  saldoAkhir: number;
}

/** Satu halaman buku (YYYY-MM), urut dari tanggal terlama, dengan saldo berjalan. */
export function halamanBulan(buku: Buku, catatan: Catatan[], bulan: string): Halaman {
  const semua = [...catatan].sort(urut);
  const saldoAwal = saldoLaci(buku, semua.filter((c) => c.tanggal.slice(0, 7) < bulan));
  const h: Halaman = { saldoAwal, baris: [], masuk: 0, keluarLaci: 0, keluarBank: 0, selisih: 0, saldoAkhir: saldoAwal };
  for (const c of semua) {
    if (c.tanggal.slice(0, 7) !== bulan) continue;
    h.saldoAkhir += dampakLaci(c);
    h.baris.push({ catatan: c, saldo: h.saldoAkhir });
    if (c.dicoret) continue;
    if (c.jenis === 'masuk') h.masuk += c.nominal;
    else if (c.jenis === 'selisih') h.selisih += c.nominal;
    else if (c.dari === 'laci') h.keluarLaci += c.nominal;
    else h.keluarBank += c.nominal;
  }
  return h;
}

// ---------- Proyek ----------

export interface RekapProyek {
  biaya: number;
  keuntungan: number;
  /** persen; null bila nilai kontrak belum diisi */
  margin: number | null;
  belumDiterima: number;
}

/** Uang masuk ke laci bukan pendapatan dan selisih laci bukan biaya proyek: keduanya tidak ikut. */
export function rekapProyek(p: Proyek, catatan: Catatan[]): RekapProyek {
  const biaya = catatan.reduce((s, c) => (c.jenis === 'keluar' && !c.dicoret && c.proyek_id === p.id ? s + c.nominal : s), 0);
  const keuntungan = p.nilai_kontrak - biaya;
  return {
    biaya,
    keuntungan,
    margin: p.nilai_kontrak > 0 ? (keuntungan / p.nilai_kontrak) * 100 : null,
    belumDiterima: p.nilai_kontrak - p.diterima_klien,
  };
}

/** Proyek yang belum pernah diisi nilainya di KasKu; isian dari perangkat mana pun selalu lebih baru. */
export const BELUM_DIUBAH = '1970-01-01T00:00:00.000Z';

/**
 * Cocokkan daftar proyek KasKu dengan daftar bersama. Hanya nama dan keberadaan yang mengikuti acuan; nilai kontrak,
 * uang diterima, status, dan `diubah` milik KasKu dibiarkan. Mengembalikan baris yang perlu ditulis saja.
 */
export function cocokkanProyek(lama: Proyek[], acuan: Acuan['proyek']): Proyek[] {
  const ada = new Map(lama.map((p) => [p.id, p]));
  const hasil: Proyek[] = [];
  for (const a of acuan) {
    const p = ada.get(a.id);
    ada.delete(a.id);
    if (!p) {
      hasil.push({ id: a.id, nama: a.nama, nilai_kontrak: 0, diterima_klien: 0, status: a.status === 'SELESAI' ? 'ditutup' : 'berjalan', diubah: BELUM_DIUBAH });
    } else if (p.nama !== a.nama || p.hilang) {
      hasil.push({ ...p, nama: a.nama, hilang: false });
    }
  }
  for (const p of ada.values()) if (!p.hilang) hasil.push({ ...p, hilang: true });
  return hasil;
}

/** Cari nama material: semua kata harus ada, yang diawali ketikan tampil dulu, tanpa nama ganda. */
export function cariMaterial(nama: string[], ketikan: string, maks = 8): string[] {
  const kata = ketikan.toLowerCase().split(/\s+/).filter(Boolean);
  const unik = [...new Map(nama.map((n) => [n.toLowerCase(), n])).values()].sort((a, b) => a.localeCompare(b, 'id'));
  const cocok = unik.filter((n) => kata.every((k) => n.toLowerCase().includes(k)));
  const depan = (n: string) => (kata[0] && n.toLowerCase().startsWith(kata[0]) ? 0 : 1);
  return cocok.sort((a, b) => depan(a) - depan(b)).slice(0, maks);
}

export function totalHarian(catatan: Catatan[], bulan?: string): number {
  return catatan.reduce(
    (s, c) => (c.jenis === 'keluar' && !c.dicoret && !c.proyek_id && (!bulan || c.tanggal.startsWith(bulan)) ? s + c.nominal : s),
    0
  );
}

export function persen(m: number): string {
  return `${(Math.round(m * 10) / 10).toString().replace('.', ',').replace('-', '−')}%`;
}

// ---------- Saran keterangan ----------

const AWAL = {
  masuk: ['Dari bank', 'Kembalian belanja'],
  harian: ['Galon air', 'Parkir', 'Bensin', 'Sabun, tisu'],
  proyek: ['Material', 'Upah tukang', 'Sewa alat', 'Paku, kawat', 'Makan tukang', 'Bensin'],
};

/** Yang paling sering ditulis tampil lebih dulu; sisanya diisi daftar awal. */
export function saranKeterangan(catatan: Catatan[], jenis: 'masuk' | 'keluar', proyekId: string | null, maks = 6): string[] {
  const kelompok = jenis === 'masuk' ? 'masuk' : proyekId ? 'proyek' : 'harian';
  const jumlah = new Map<string, { teks: string; n: number }>();
  for (const c of catatan) {
    if (c.dicoret || c.jenis !== jenis) continue;
    if (jenis === 'keluar' && Boolean(c.proyek_id) !== Boolean(proyekId)) continue;
    const k = c.keterangan.trim().toLowerCase();
    if (!k) continue;
    const ada = jumlah.get(k);
    if (ada) ada.n += 1;
    else jumlah.set(k, { teks: c.keterangan.trim(), n: 1 });
  }
  const hasil = [...jumlah.values()].sort((a, b) => b.n - a.n).slice(0, maks).map((x) => x.teks);
  for (const t of AWAL[kelompok]) {
    if (hasil.length >= maks) break;
    if (!hasil.some((h) => h.toLowerCase() === t.toLowerCase())) hasil.push(t);
  }
  return hasil;
}

// ---------- Salinan (cadangan) ----------

export const VERSI_SALINAN = 1;

const bulat = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n);
const teks = (s: unknown): s is string => typeof s === 'string';
const isiTeks = (s: unknown): s is string => teks(s) && s.length > 0;
const tgl = (s: unknown): s is string => teks(s) && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s);
const obj = (o: unknown): o is Record<string, unknown> => typeof o === 'object' && o !== null && !Array.isArray(o);

export function catatanSah(c: unknown): c is Catatan {
  return (
    obj(c) && isiTeks(c.id) && tgl(c.tanggal) && bulat(c.nominal) &&
    (c.jenis === 'selisih' ? c.nominal !== 0 : (c.jenis === 'masuk' || c.jenis === 'keluar') && c.nominal > 0) &&
    (c.proyek_id === null || isiTeks(c.proyek_id)) &&
    (c.dari === 'laci' || c.dari === 'bank') &&
    teks(c.keterangan) && isiTeks(c.dibuat) &&
    (c.dicoret === null || isiTeks(c.dicoret)) &&
    // foto hanya boleh gambar tertanam, bukan alamat luar
    (c.foto === null || (teks(c.foto) && /^data:image\/(jpeg|png|webp);base64,/.test(c.foto)))
  );
}

function bukuSah(b: unknown): b is Buku {
  return obj(b) && isiTeks(b.id) && teks(b.nama) && bulat(b.saldo_awal) && tgl(b.tanggal_mulai) && isiTeks(b.diubah);
}

function proyekSah(p: unknown): p is Proyek {
  return (
    obj(p) && isiTeks(p.id) && isiTeks(p.nama) && bulat(p.nilai_kontrak) && p.nilai_kontrak >= 0 &&
    bulat(p.diterima_klien) && p.diterima_klien >= 0 &&
    (p.status === 'berjalan' || p.status === 'ditutup') && isiTeks(p.diubah)
  );
}

function hitungSah(h: unknown): h is HitungLaci {
  return obj(h) && isiTeks(h.id) && tgl(h.tanggal) && bulat(h.saldo_buku) && bulat(h.uang_fisik) && bulat(h.selisih) && isiTeks(h.dibuat);
}

export function tulisSalinan(isi: IsiBuku): string {
  return JSON.stringify({ aplikasi: 'kasku', versi: VERSI_SALINAN, ...isi });
}

/** Membaca berkas salinan. Satu baris rusak = seluruh berkas ditolak, supaya hitungan tidak diam-diam kurang. */
export function bacaSalinan(isi: string): IsiBuku {
  let d: unknown;
  try {
    d = JSON.parse(isi.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('Berkas ini bukan salinan KasKu atau terpotong saat dikirim.');
  }
  if (!obj(d) || d.aplikasi !== 'kasku') throw new Error('Berkas ini bukan salinan KasKu.');
  if (d.versi !== VERSI_SALINAN) throw new Error('Salinan ini dibuat oleh versi KasKu yang berbeda. Buka ulang aplikasi, lalu coba lagi.');
  const { buku, proyek, catatan, hitung } = d;
  if (
    !(buku === null || bukuSah(buku)) ||
    !Array.isArray(proyek) || !proyek.every(proyekSah) ||
    !Array.isArray(catatan) || !catatan.every(catatanSah) ||
    !Array.isArray(hitung) || !hitung.every(hitungSah)
  ) {
    throw new Error('Isi salinan ini rusak. Minta dikirim ulang.');
  }
  return { buku, proyek, catatan, hitung };
}

/**
 * Menggabungkan salinan ke data yang ada. Tidak ada yang hilang dan aman diulang:
 * catatan tidak pernah berubah kecuali dicoret (coretan selalu menang); proyek dan buku memakai yang terbaru.
 */
export function gabung(a: IsiBuku, b: IsiBuku): IsiBuku {
  if (a.buku && b.buku && a.buku.id !== b.buku.id) {
    throw new Error('Salinan ini berasal dari buku kas yang lain, jadi tidak digabungkan.');
  }
  const terbaru = <T extends { id: string; diubah: string }>(x: T[], y: T[]): T[] => {
    const m = new Map(x.map((i) => [i.id, i]));
    for (const i of y) {
      const ada = m.get(i.id);
      if (!ada || i.diubah > ada.diubah) m.set(i.id, i);
    }
    return [...m.values()];
  };
  const cat = new Map(a.catatan.map((c) => [c.id, c]));
  for (const c of b.catatan) {
    const ada = cat.get(c.id);
    if (!ada) cat.set(c.id, c);
    else if (!ada.dicoret && c.dicoret) cat.set(c.id, { ...ada, dicoret: c.dicoret });
  }
  const hit = new Map(a.hitung.map((h) => [h.id, h]));
  for (const h of b.hitung) if (!hit.has(h.id)) hit.set(h.id, h);
  return {
    buku: terbaru(a.buku ? [a.buku] : [], b.buku ? [b.buku] : [])[0] ?? null,
    proyek: terbaru(a.proyek, b.proyek),
    catatan: [...cat.values()],
    hitung: [...hit.values()],
  };
}
