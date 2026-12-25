/**
 * UpahKu — aturan layar Borongan (fungsi murni, diuji di tests/upahku-borongan.test.mjs).
 * Perusahaan membayar nilai borongan penuh sekali ke kepala tim; pembagian di dalam tim tidak dicatat.
 */
import type { BarisBorongan, StatusBorongan } from './data';
import { rupiah, titik } from './format.ts';
import { geserHari, hariIniWita, seandainyaHarian, tarifPada, type Absen, type Tarif } from './hitung.ts';

export interface Borongan {
  id: string;
  nama: string;
  proyek_id: string;
  /** Terisi setelah dibayar */
  proyek_nama?: string | null;
  nilai: number;
  kepala_id: string;
  status: StatusBorongan;
  tgl_mulai: string;
  tgl_selesai: string | null;
  /** Tanggal WITA; kosong sampai benar-benar terjadi */
  tgl_dibayar: string | null;
  tgl_batal: string | null;
  /** Kepala tim selalu yang pertama */
  anggota: string[];
}

const hariWita = (saat: string | null) => (saat ? hariIniWita(new Date(saat)) : null);
export const dariBaris = ({ dibayar_pada, dibatalkan_pada, anggota, ...b }: BarisBorongan): Borongan => ({
  ...b,
  tgl_dibayar: hariWita(dibayar_pada),
  tgl_batal: hariWita(dibatalkan_pada),
  anggota: [b.kepala_id, ...anggota.map((a) => a.tukang_id).filter((id) => id !== b.kepala_id)],
});

export type SesiTim = Absen & { borongan_id?: string | null };

export const TEKS_STATUS: Record<StatusBorongan, string> = { berjalan: 'Berjalan', selesai: 'Belum dibayar', dibayar: 'Sudah dibayar', batal: 'Batal' };

// ------------------------------------------------------------------ Tulisan

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const hari = (t: string) => Number(t.slice(8));
const bulan = (t: string) => BULAN[Number(t.slice(5, 7)) - 1];

/** 21 - 26 Des, atau 28 Nov - 3 Des */
export function rentang(mulai: string, selesai: string): string {
  if (mulai === selesai) return `${hari(mulai)} ${bulan(mulai)}`;
  if (mulai.slice(0, 7) === selesai.slice(0, 7)) return `${hari(mulai)} - ${hari(selesai)} ${bulan(selesai)}`;
  return `${hari(mulai)} ${bulan(mulai)} - ${hari(selesai)} ${bulan(selesai)}`;
}

export function teksTanggal(b: Borongan): string {
  if (b.status === 'batal' && b.tgl_batal) return `dibatalkan ${hari(b.tgl_batal)} ${bulan(b.tgl_batal)}`;
  if (b.status === 'berjalan' || !b.tgl_selesai) return `mulai ${hari(b.tgl_mulai)} ${bulan(b.tgl_mulai)}`;
  return rentang(b.tgl_mulai, b.tgl_selesai);
}

/** "2 belum dibayar, 1 berjalan" */
export const ringkas = (daftar: Borongan[]) =>
  `${daftar.filter((b) => b.status === 'selesai').length} belum dibayar, ${daftar.filter((b) => b.status === 'berjalan').length} berjalan`;

// ------------------------------------------------------------------ Perbandingan dengan upah harian

export interface Banding {
  sesi: number;
  /** null = belum bisa dibandingkan */
  harian: number | null;
  kalimat: string;
  /** Lebar batang dalam persen; yang terbesar 100 */
  lebarNilai: number;
  lebarHarian: number;
}

export const gabung = (nama: string[]) => (nama.length < 2 ? nama.join('') : `${nama.slice(0, -1).join(', ')} dan ${nama[nama.length - 1]}`);

/** Berapa upahnya bila sesi yang sama dibayar harian. `sesi` boleh memuat sesi borongan lain. */
export function banding(b: Borongan, sesi: SesiTim[], tarif: Tarif[], nama: (tukangId: string) => string): Banding {
  const milik = sesi.filter((s) => s.borongan_id === b.id && s.status === 'hadir');
  const hasil = seandainyaHarian(milik, tarif);
  const tanpa = (kalimat: string): Banding => ({ sesi: hasil.sesi, harian: null, kalimat, lebarNilai: 100, lebarHarian: 0 });
  if (hasil.sesi === 0) return tanpa('Belum ada sesi yang tercatat.');
  if (hasil.nilai === null) {
    const siapa = [...new Set(milik.filter((s) => tarifPada(tarif, s.tukang_id, s.tanggal) === null).map((s) => s.tukang_id))].map(nama);
    return tanpa(`${gabung(siapa)} belum punya tarif harian, jadi belum bisa dibandingkan.`);
  }
  const beda = b.nilai - hasil.nilai;
  const kalimat = beda === 0
    ? `Borongan sama dengan membayar ${hasil.sesi} sesi harian.`
    : `Borongan lebih ${beda > 0 ? 'mahal' : 'murah'} ${rupiah(Math.abs(beda))} daripada membayar ${hasil.sesi} sesi harian.`;
  const besar = Math.max(b.nilai, hasil.nilai);
  return { sesi: hasil.sesi, harian: hasil.nilai, kalimat, lebarNilai: (b.nilai / besar) * 100, lebarHarian: (hasil.nilai / besar) * 100 };
}

export const sesiPerTukang = (b: Borongan, sesi: SesiTim[], tukangId: string) =>
  sesi.filter((s) => s.borongan_id === b.id && s.tukang_id === tukangId && s.status === 'hadir').length;

/** Nilai borongan setara berapa hari kerja tim ini, supaya nilai yang kebesaran atau kekecilan terlihat sebelum disimpan. */
export function teksSetara(nilai: number, tim: string[], tarif: Tarif[], tanggal: string): string {
  if (nilai <= 0 || tim.length === 0) return 'Isi nilai dan tim untuk melihat setara berapa hari upah harian.';
  let sehari = 0;
  for (const id of tim) {
    const harian = tarifPada(tarif, id, tanggal);
    if (!harian) return 'Ada anggota tanpa tarif harian, jadi belum bisa dibandingkan.';
    sehari += harian;
  }
  return `Setara ${String(Math.round((nilai / sehari) * 10) / 10).replace('.', ',')} hari kerja tim ini dengan upah harian.`;
}

// ------------------------------------------------------------------ Jadwal sebulan

export interface Batang {
  borongan: Borongan;
  /** Persen dari lebar bulan */
  kiri: number;
  lebar: number;
  teks: string;
}

export interface Jadwal {
  /** Tanggal 1 bulan itu */
  awal: string;
  hari: number;
  batang: Batang[];
  /** Persen; null bila hari ini di bulan lain */
  kini: number | null;
}

export const awalBulan = (tanggal: string) => `${tanggal.slice(0, 7)}-01`;
export function geserBulan(awal: string, jumlah: number): string {
  const d = new Date(`${awal}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + jumlah);
  return d.toISOString().slice(0, 10);
}

/** Sampai kapan batangnya: yang berjalan sampai hari ini, yang batal sampai tanggal batalnya. */
function akhir(b: Borongan, hariIni: string): string {
  const t = b.status === 'berjalan' ? hariIni : (b.status === 'batal' ? b.tgl_batal : b.tgl_selesai) ?? hariIni;
  return t < b.tgl_mulai ? b.tgl_mulai : t;
}

const URUT: Record<StatusBorongan, number> = { selesai: 0, berjalan: 1, dibayar: 2, batal: 3 };

/**
 * Semua borongan yang menyentuh satu bulan; yang perlu dibayar paling atas.
 * Borongan yang belum dibayar dari bulan lalu tetap terlihat di kartu tagihan, jadi tidak dipaksakan ke jadwal.
 */
export function jadwal(daftar: Borongan[], awal: string, hariIni: string): Jadwal {
  const habis = geserHari(geserBulan(awal, 1), -1);
  const jumlah = hari(habis);
  const batang = daftar
    .filter((b) => b.tgl_mulai <= habis && akhir(b, hariIni) >= awal)
    .sort((a, b) => URUT[a.status] - URUT[b.status] || b.tgl_mulai.localeCompare(a.tgl_mulai) || a.nama.localeCompare(b.nama))
    .map((b): Batang => {
      const sampai = akhir(b, hariIni);
      const dari = b.tgl_mulai < awal ? 1 : hari(b.tgl_mulai);
      const ke = sampai > habis ? jumlah : hari(sampai);
      return { borongan: b, kiri: ((dari - 1) / jumlah) * 100, lebar: ((ke - dari + 1) / jumlah) * 100, teks: `${TEKS_STATUS[b.status]}, ${rentang(b.tgl_mulai, sampai)}` };
    });
  return { awal, hari: jumlah, batang, kini: hariIni >= awal && hariIni <= habis ? ((hari(hariIni) - 0.5) / jumlah) * 100 : null };
}

// ------------------------------------------------------------------ Tim dan isian

/** Tukang yang masih di borongan berjalan lain, dengan nama borongannya. Tidak bisa dipilih lagi (usulan, menunggu Fariz). */
export function sedangBorongan(daftar: Borongan[], kecuali?: string): Map<string, string> {
  const sibuk = new Map<string, string>();
  for (const b of daftar) if (b.status === 'berjalan' && b.id !== kecuali) for (const id of b.anggota) sibuk.set(id, b.nama);
  return sibuk;
}

export interface IsianBorongan {
  nama: string;
  proyek_id: string;
  nilai: number;
  tgl_mulai: string;
  /** Yang pertama kepala tim */
  tim: string[];
  /** Hanya saat mengubah nilai */
  alasan: string;
}

export type GalatIsian = Partial<Record<'nama' | 'proyek' | 'nilai' | 'mulai' | 'tim' | 'alasan', string>>;

export function periksaIsian(f: IsianBorongan, lama: Borongan | null, daftar: Borongan[], nama: (tukangId: string) => string): GalatIsian {
  const g: GalatIsian = {};
  if (!f.nama.trim()) g.nama = 'Nama pekerjaan belum diisi.';
  if (!f.proyek_id) g.proyek = 'Pilih proyeknya dulu.';
  if (!Number.isSafeInteger(f.nilai) || f.nilai <= 0) g.nilai = 'Nilai borongan belum diisi.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.tgl_mulai)) g.mulai = 'Tanggal mulai belum diisi.';
  if (f.tim.length === 0) g.tim = 'Pilih kepala timnya dulu.';
  else {
    const sibuk = sedangBorongan(daftar, lama?.id);
    // Setelah ditandai selesai orangnya boleh sudah pindah ke borongan lain
    const bentrok = !lama || lama.status === 'berjalan' ? f.tim.filter((id) => sibuk.has(id)) : [];
    if (bentrok.length) g.tim = `${nama(bentrok[0])} masih mengerjakan ${sibuk.get(bentrok[0])}.`;
  }
  if (lama && f.nilai > 0 && f.nilai !== lama.nilai && !f.alasan.trim()) g.alasan = `Tulis alasan nilai berubah dari ${titik(lama.nilai)} menjadi ${titik(f.nilai)}.`;
  return g;
}

// ------------------------------------------------------------------ Riwayat

export interface Kejadian {
  id: number;
  kejadian: 'dibuat' | 'diubah' | 'nilai' | 'selesai' | 'dibuka' | 'dibayar' | 'batal';
  nilai_lama: number | null;
  nilai_baru: number | null;
  /** Untuk 'diubah': yang diubah, dipisah koma */
  alasan: string | null;
  pada: string;
  oleh: string | null;
}

export function teksKejadian(k: Kejadian, kepala: string): string {
  const alasan = k.alasan ? ` karena ${k.alasan}` : '';
  switch (k.kejadian) {
    case 'dibuat': return `Dibuat dengan nilai ${titik(k.nilai_baru ?? 0)}`;
    case 'nilai': return `Nilai diubah dari ${titik(k.nilai_lama ?? 0)} menjadi ${titik(k.nilai_baru ?? 0)}${alasan}`;
    case 'diubah': {
      const apa = gabung((k.alasan ?? 'rincian').split(', '));
      return `${apa[0].toUpperCase()}${apa.slice(1)} diubah`;
    }
    case 'selesai': return 'Ditandai selesai';
    case 'dibuka': return 'Dikembalikan ke berjalan';
    case 'dibayar': return `Dibayar ${titik(k.nilai_baru ?? 0)} ke ${kepala}`;
    case 'batal': return `Dibatalkan${alasan}`;
  }
}

/** 26 Des, atau 26 Des 2025 bila tahunnya lain */
export function teksHari(tanggal: string, hariIni: string): string {
  return `${hari(tanggal)} ${bulan(tanggal)}${tanggal.slice(0, 4) === hariIni.slice(0, 4) ? '' : ` ${tanggal.slice(0, 4)}`}`;
}
