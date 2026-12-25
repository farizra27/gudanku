/**
 * UpahKu — baca dan tulis tabel upahku_* langsung ke Supabase. Hak akses, pencatat, dan bentrok dijaga database
 * (supabase/migration_upahku1.sql dan migration_upahku2.sql). Data upah sengaja tidak masuk Dexie atau sync_records.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { getAuthClient } from '@/lib/supabaseClient';
import type { IsianBorongan, Kejadian } from './borongan';
import type { BarisKirim, HasilSimpan, KunciLembar } from './draf';
import { ACUAN_PERIODE } from './hitung';
import type { JenisSesi, JenisTambahan, Periode, Sesi, StatusAbsen, Tarif } from './hitung';

export interface Keahlian {
  id: string;
  nama: string;
  aktif: boolean;
}

export interface Tukang {
  id: string;
  nama: string;
  keahlian: string[];
  telepon: string;
  aktif: boolean;
}

export type JenisGalat = 'belum_dipasang' | 'jaringan' | 'ditolak' | 'lain';

/** Kesalahan yang pesannya sudah siap dibaca pengguna. */
export class GalatUpahku extends Error {
  constructor(pesan: string, readonly jenis: JenisGalat = 'lain') {
    super(pesan);
  }
}

function klien(): SupabaseClient {
  const k = getAuthClient();
  if (!k) throw new GalatUpahku('UpahKu hanya berjalan dalam mode online, karena datanya dipakai bersama.');
  return k;
}

/** Terjemahkan kesalahan Supabase ke kalimat yang bisa ditindaklanjuti. */
function terjemahkan(e: { code?: string; message?: string }): GalatUpahku {
  if (e.code === 'PGRST205' || e.code === 'PGRST202' || e.code === '42P01' || e.code === '42703') return new GalatUpahku('Database UpahKu belum dipasang.', 'belum_dipasang');
  if (e.code === '42501') return new GalatUpahku('Akun ini tidak punya akses ke data UpahKu.');
  if (e.code === '23505') return new GalatUpahku('Data yang sama sudah ada.');
  if (e.code === 'P0001' || e.code === '22023') return new GalatUpahku(e.message || 'Data ditolak.', 'ditolak');
  if (/fetch|network|load failed|abort|timed? ?out/i.test(e.message || '')) return new GalatUpahku('Tidak ada sambungan internet. Coba lagi saat sinyal kembali.', 'jaringan');
  return new GalatUpahku(e.message || 'Terjadi kesalahan pada database.');
}

async function hasil<T>(q: PromiseLike<{ data: T | null; error: { code?: string; message?: string } | null }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw terjemahkan(error);
  return data as T;
}

/** Baris yang diubah harus benar-benar ada; RLS menolak tanpa kesalahan, hanya mengembalikan nol baris. */
async function satuBaris(q: PromiseLike<{ data: { id: string }[] | null; error: { code?: string; message?: string } | null }>): Promise<void> {
  if ((await hasil(q)).length !== 1) throw new GalatUpahku('Data tidak ditemukan atau akun ini tidak punya akses.');
}

export const bacaKeahlian = () => hasil<Keahlian[]>(klien().from('upahku_keahlian').select('id, nama, aktif').order('nama'));
export const tambahKeahlian = (nama: string) => satuBaris(klien().from('upahku_keahlian').insert({ nama: nama.trim() }).select('id'));
export const ubahKeahlian = (id: string, ubah: Partial<Pick<Keahlian, 'nama' | 'aktif'>>) =>
  satuBaris(klien().from('upahku_keahlian').update(ubah.nama === undefined ? ubah : { ...ubah, nama: ubah.nama.trim() }).eq('id', id).select('id'));

export const bacaTukang = () => hasil<Tukang[]>(klien().from('upahku_tukang').select('id, nama, keahlian, telepon, aktif').order('nama'));
export const aturAktifTukang = (id: string, aktif: boolean) => satuBaris(klien().from('upahku_tukang').update({ aktif }).eq('id', id).select('id'));
export const simpanTukang = (t: Pick<Tukang, 'nama' | 'keahlian' | 'telepon'>, id?: string) => {
  const isi = { nama: t.nama.trim(), keahlian: t.keahlian, telepon: t.telepon.trim() };
  const tabel = klien().from('upahku_tukang');
  return hasil<{ id: string }[]>(id ? tabel.update(isi).eq('id', id).select('id') : tabel.insert(isi).select('id')).then((d) => {
    if (d.length !== 1) throw new GalatUpahku('Data tidak ditemukan atau akun ini tidak punya akses.');
    return d[0].id;
  });
};

/** Import Excel. Tiap daftar masuk sekaligus atau tidak sama sekali; id tukang dibuat di layar supaya tarif dan absennya bisa menunjuk. */
async function tambahBanyak(tabel: 'upahku_keahlian' | 'upahku_tukang' | 'upahku_tarif', baris: object[]): Promise<void> {
  if (baris.length > 0) await hasil(klien().from(tabel).insert(baris));
}
export const tambahBanyakKeahlian = (nama: string[]) => tambahBanyak('upahku_keahlian', nama.map((n) => ({ nama: n })));
export const tambahBanyakTukang = (t: Pick<Tukang, 'id' | 'nama' | 'keahlian' | 'telepon'>[]) => tambahBanyak('upahku_tukang', t);
export const tambahBanyakTarif = (t: Pick<Tarif, 'tukang_id' | 'harian' | 'mulai'>[]) => tambahBanyak('upahku_tarif', t);

export interface BarisTarif extends Tarif {
  id: string;
}

export const bacaTarif = () => semua<BarisTarif>((dari, sampai) => klien().from('upahku_tarif').select('id, tukang_id, harian, mulai').is('dicoret', null).order('mulai').order('id').range(dari, sampai));
export const tambahTarif = (tukang_id: string, harian: number, mulai: string) =>
  satuBaris(klien().from('upahku_tarif').insert({ tukang_id, harian, mulai }).select('id')).catch((e: Error) => {
    throw e.message === 'Data yang sama sudah ada.' ? new GalatUpahku('Sudah ada tarif yang mulai tanggal itu. Coret dulu bila salah.') : e;
  });
export const coretTarif = (id: string) => satuBaris(klien().from('upahku_tarif').update({ dicoret: new Date().toISOString() }).eq('id', id).select('id'));

export interface BarisAbsen {
  tukang_id: string;
  tanggal: string;
  sesi: Sesi;
  proyek_id: string;
  status: StatusAbsen;
  versi: number;
  jenis?: JenisSesi;
  borongan_id?: string | null;
}

const KOLOM_ABSEN = 'tukang_id, tanggal, sesi, proyek_id, status, versi';
/** false = migration_upahku2.sql belum dijalankan, jadi semua sesi masih harian */
let adaJenis = true;
const PER_HALAMAN = 1000; // batas bawaan Supabase; tanpa halaman, sisanya hilang tanpa pesan

async function semua<T>(halaman: (dari: number, sampai: number) => PromiseLike<{ data: T[] | null; error: { code?: string; message?: string } | null }>): Promise<T[]> {
  const isi: T[] = [];
  for (;;) {
    const d = await hasil<T[]>(halaman(isi.length, isi.length + PER_HALAMAN - 1));
    isi.push(...d);
    if (d.length < PER_HALAMAN) return isi;
  }
}

/** Rentang bebas, tidak harus satu periode. */
export async function bacaAbsen(p: Periode): Promise<BarisAbsen[]> {
  const baca = (kolom: string) =>
    semua<BarisAbsen>((dari, sampai) =>
      klien().from('upahku_absen').select(kolom).gte('tanggal', p.mulai).lte('tanggal', p.selesai).order('tanggal').order('sesi').order('tukang_id').range(dari, sampai).returns<BarisAbsen[]>()
    );
  if (adaJenis) {
    try {
      return await baca(`${KOLOM_ABSEN}, jenis, borongan_id`);
    } catch (e) {
      if (!(e instanceof GalatUpahku) || e.jenis !== 'belum_dipasang') throw e;
      adaJenis = false;
    }
  }
  return baca(KOLOM_ABSEN);
}

/** Tukang yang hadir pada hari terakhir proyek itu dikerjakan sebelum tanggal ini, sebagai daftar awal absen. */
export async function bacaHadirTerakhir(proyekId: string, sebelum: string): Promise<string[]> {
  const d = await hasil<{ tukang_id: string; tanggal: string }[]>(
    klien().from('upahku_absen').select('tukang_id, tanggal').eq('proyek_id', proyekId).eq('status', 'hadir').lt('tanggal', sebelum).order('tanggal', { ascending: false }).limit(400)
  );
  return [...new Set(d.filter((a) => a.tanggal === d[0].tanggal).map((a) => a.tukang_id))];
}

/** Dibatasi 20 detik, supaya sinyal lemah berubah menjadi "belum terkirim", bukan menunggu tanpa akhir. */
export const kirimAbsen = (l: KunciLembar, baris: BarisKirim[]) =>
  hasil<HasilSimpan[]>(
    klien().rpc('upahku_simpan_absen', { p_proyek: l.proyek_id, p_tanggal: l.tanggal, p_sesi: l.sesi, p_baris: baris }).abortSignal(AbortSignal.timeout(20_000))
  );

// ------------------------------------------------------------------ Tahap 2 (supabase/migration_upahku2.sql)

/** Nama pencatat menurut auth_user_id (created_by, dicoret_oleh). Owner lama yang sudah nonaktif ikut terbaca. */
export const bacaPencatat = async () => new Map((await hasil<{ id: string; nama: string }[]>(klien().rpc('upahku_pencatat'))).map((p) => [p.id, p.nama]));

export type StatusBorongan = 'berjalan' | 'selesai' | 'dibayar' | 'batal';
export interface BarisBorongan {
  id: string;
  proyek_id: string;
  /** Terisi saat dibayar, supaya nama proyek yang dihapus tetap ada */
  proyek_nama: string | null;
  nama: string;
  nilai: number;
  kepala_id: string;
  status: StatusBorongan;
  tgl_mulai: string;
  tgl_selesai: string | null;
  dibayar_pada: string | null;
  dibatalkan_pada: string | null;
  alasan_batal: string | null;
  created_at: string;
  created_by: string | null;
  /** Termasuk kepala tim */
  anggota: { tukang_id: string }[];
}
export const bacaBorongan = () =>
  semua<BarisBorongan>((dari, sampai) =>
    klien()
      .from('upahku_borongan')
      .select('id, proyek_id, proyek_nama, nama, nilai, kepala_id, status, tgl_mulai, tgl_selesai, dibayar_pada, dibatalkan_pada, alasan_batal, created_at, created_by, anggota:upahku_borongan_anggota(tukang_id)')
      .order('tgl_mulai', { ascending: false })
      .order('id')
      .range(dari, sampai)
  );

/** Sesi yang ditandai borongan, untuk membandingkan nilainya dengan upah harian. */
export const bacaSesiBorongan = async (boronganId: string[]) =>
  boronganId.length === 0
    ? []
    : semua<BarisAbsen>((dari, sampai) =>
        klien().from('upahku_absen').select(`${KOLOM_ABSEN}, jenis, borongan_id`).in('borongan_id', boronganId).order('tanggal').order('sesi').order('tukang_id').range(dari, sampai).returns<BarisAbsen[]>()
      );
/** Semua sesi hadir tim di proyek dan masa borongan itu, termasuk yang ditandai harian. */
export const bacaSesiTim = (b: { proyek_id: string; tgl_mulai: string; tgl_selesai: string | null; anggota: string[] }) =>
  semua<BarisAbsen>((dari, sampai) =>
    klien()
      .from('upahku_absen')
      .select(`${KOLOM_ABSEN}, jenis, borongan_id`)
      .eq('proyek_id', b.proyek_id)
      .eq('status', 'hadir')
      .in('tukang_id', b.anggota)
      .gte('tanggal', b.tgl_mulai)
      .lte('tanggal', b.tgl_selesai ?? '9999-12-31')
      .order('tanggal')
      .order('sesi')
      .order('tukang_id')
      .range(dari, sampai)
      .returns<BarisAbsen[]>()
  );
/** Terbaru dulu. */
export const bacaRiwayatBorongan = (id: string) =>
  hasil<Kejadian[]>(klien().from('upahku_borongan_riwayat').select('id, kejadian, nilai_lama, nilai_baru, alasan, pada, oleh').eq('borongan_id', id).order('id', { ascending: false }).returns<Kejadian[]>());

// Semua tulisan borongan lewat fungsi di supabase/migration_upahku3_borongan.sql
/** Id dibuat di layar, jadi mengirim ulang tidak membuat borongan kedua. nilaiDilihat null = borongan baru. tim[0] kepala tim. */
export const simpanBorongan = (id: string, f: IsianBorongan, nilaiDilihat: number | null) =>
  hasil<string>(
    klien().rpc('upahku_simpan_borongan', { p_id: id, p_nama: f.nama, p_proyek: f.proyek_id, p_nilai: f.nilai, p_mulai: f.tgl_mulai, p_tim: f.tim, p_nilai_dilihat: nilaiDilihat, p_alasan: f.alasan })
  );
export const selesaiBorongan = (id: string, tanggal: string) => hasil<null>(klien().rpc('upahku_selesai_borongan', { p_id: id, p_tanggal: tanggal }));
export const bukaBorongan = (id: string) => hasil<null>(klien().rpc('upahku_buka_borongan', { p_id: id }));
/** baru = false: sudah dibayar lebih dulu, tidak ada pembayaran kedua. */
export const bayarBorongan = async (id: string, nilaiDilihat: number) =>
  (await hasil<{ nilai: number; baru: boolean }[]>(klien().rpc('upahku_bayar_borongan', { p_id: id, p_nilai_dilihat: nilaiDilihat })))[0];
/** Jumlah tukang yang mendapat penyesuaian di periode berikutnya. */
export const batalBorongan = (id: string, alasan: string) => hasil<number>(klien().rpc('upahku_batal_borongan', { p_id: id, p_alasan: alasan }));
export const ubahJenisSesi = (id: string, s: Pick<BarisAbsen, 'tukang_id' | 'tanggal' | 'sesi'>, jenis: JenisSesi) =>
  hasil<null>(klien().rpc('upahku_ubah_jenis_sesi', { p_id: id, p_tukang: s.tukang_id, p_tanggal: s.tanggal, p_sesi: s.sesi, p_jenis: jenis }));

export interface BarisKasbon {
  id: string;
  tukang_id: string;
  tanggal: string;
  nominal: number;
  keterangan: string;
  dicoret: string | null;
  dicoret_oleh: string | null;
  alasan_coret: string | null;
  created_at: string;
  created_by: string | null;
}
/** Semua kasbon, termasuk yang dicoret. */
export const bacaKasbon = () =>
  semua<BarisKasbon>((dari, sampai) =>
    klien().from('upahku_kasbon').select('id, tukang_id, tanggal, nominal, keterangan, dicoret, dicoret_oleh, alasan_coret, created_at, created_by').order('tanggal', { ascending: false }).order('id').range(dari, sampai)
  );
/** sisaDilihat = sisa kasbon di layar. Ditolak bila owner lain baru mengubahnya, supaya uang yang sama tidak tercatat dua kali. */
export const catatKasbon = (k: Pick<BarisKasbon, 'tukang_id' | 'tanggal' | 'nominal' | 'keterangan'>, sisaDilihat: number) =>
  hasil<string>(klien().rpc('upahku_catat_kasbon', { p_tukang: k.tukang_id, p_tanggal: k.tanggal, p_nominal: k.nominal, p_keterangan: k.keterangan, p_sisa_dilihat: sisaDilihat }));
export const coretKasbon = (id: string, alasan: string) => hasil<null>(klien().rpc('upahku_coret_kasbon', { p_kasbon: id, p_alasan: alasan }));
export const batalCoretKasbon = (id: string) => hasil<null>(klien().rpc('upahku_batal_coret_kasbon', { p_kasbon: id }));

export interface BarisTambahan {
  id: string;
  tukang_id: string;
  proyek_id: string | null;
  tanggal: string;
  jenis: JenisTambahan;
  nominal: number;
  keterangan: string;
  borongan_id: string | null;
  dicoret: string | null;
  created_by: string | null;
}
/** Lembur, bonus, dan koreksi yang tidak dicoret, untuk rentang tanggal bebas. */
export const bacaTambahan = (p: Periode) =>
  semua<BarisTambahan>((dari, sampai) =>
    klien()
      .from('upahku_tambahan')
      .select('id, tukang_id, proyek_id, tanggal, jenis, nominal, keterangan, borongan_id, dicoret, created_by')
      .is('dicoret', null)
      .gte('tanggal', p.mulai)
      .lte('tanggal', p.selesai)
      .order('tanggal')
      .order('id')
      .range(dari, sampai)
  );
export const tambahTambahan = (t: Pick<BarisTambahan, 'tukang_id' | 'proyek_id' | 'tanggal' | 'jenis' | 'nominal' | 'keterangan'>) => satuBaris(klien().from('upahku_tambahan').insert(t).select('id'));
export const coretTambahan = (id: string) => satuBaris(klien().from('upahku_tambahan').update({ dicoret: new Date().toISOString() }).eq('id', id).select('id'));

/** Salinan hitungan saat dibayar. Jumlah semua proyek[].jumlah = upah_penuh, sebelum potong kasbon. */
export interface RincianBayar {
  nama: string;
  sesi_borongan: number;
  sesi_absen: number;
  proyek: { proyek_id: string | null; proyek_nama: string | null; sesi: number; harian: number; lembur: number; bonus: number; penyesuaian: number; jumlah: number }[];
  tarif: { proyek_id: string; tarif: number; sesi: number }[];
}
export interface BarisBayar {
  id: string;
  tukang_id: string;
  upah_penuh: number;
  potongan_kasbon: number;
  isi_amplop: number;
  rincian: RincianBayar;
  /** Waktu dibayar */
  created_at: string;
  created_by: string | null;
  periode: Periode;
}
/** Semua pembayaran, terbaru dulu. */
export const bacaBayar = () =>
  semua<BarisBayar>((dari, sampai) =>
    klien()
      .from('upahku_bayar')
      .select('id, tukang_id, upah_penuh, potongan_kasbon, isi_amplop, rincian, created_at, created_by, periode:upahku_periode!inner(mulai, selesai)')
      .order('created_at', { ascending: false })
      .order('id')
      .range(dari, sampai)
      .returns<BarisBayar[]>()
  );
/** Database menghitung ulang dan menolak bila angkanya berbeda dari yang dilihat di layar. baru = false: sudah dibayar lebih dulu. */
export const tandaiDibayar = async (tukangId: string, p: Periode, dilihat: { potongan: number; upahPenuh: number; kasbon: number }) =>
  (
    await hasil<{ bayar_id: string; isi_amplop: number; baru: boolean }[]>(
      klien().rpc('upahku_tandai_dibayar', { p_tukang: tukangId, p_mulai: p.mulai, p_selesai: p.selesai, p_potongan: dilihat.potongan, p_upah_dilihat: dilihat.upahPenuh, p_kasbon_dilihat: dilihat.kasbon })
    )
  )[0];
/** Jumlah tukang yang belum dibayar, per periode yang sudah selesai. */
export const bacaBelumDibayar = () => hasil<{ mulai: string; jumlah: number }[]>(klien().rpc('upahku_belum_dibayar', { p_acuan: ACUAN_PERIODE }));
export async function hitungBoronganMenunggu(): Promise<number> {
  const { count, error } = await klien().from('upahku_borongan').select('id', { count: 'exact', head: true }).eq('status', 'selesai');
  if (error) throw terjemahkan(error);
  return count ?? 0;
}

/** Catatan UpahKu dan KasKu yang menunjuk proyek ini. Yang dicoret tidak dihitung. */
export interface PemakaianProyek {
  absen: number;
  borongan: number;
  tambahan: number;
  kas: number;
}
export async function bacaPemakaianProyek(id: string): Promise<PemakaianProyek> {
  const jumlah = async (q: PromiseLike<{ count: number | null; error: { code?: string; message?: string } | null }>, bolehTiada = false) => {
    const { count, error } = await q;
    if (!error) return count ?? 0;
    const g = terjemahkan(error);
    if (bolehTiada && g.jenis === 'belum_dipasang') return 0;
    throw g;
  };
  const hitung = (tabel: string, kolom = 'proyek_id') => klien().from(tabel).select(kolom, { count: 'exact', head: true }).eq(kolom, id);
  const [absen, borongan, tambahan, catatan, nilai] = await Promise.all([
    jumlah(hitung('upahku_absen')),
    jumlah(hitung('upahku_borongan')),
    jumlah(hitung('upahku_tambahan').is('dicoret', null)),
    jumlah(hitung('kas_catatan').is('dicoret', null), true),
    jumlah(hitung('kas_proyek', 'id').or('nilai_kontrak.gt.0,diterima_klien.gt.0'), true),
  ]);
  return { absen, borongan, tambahan, kas: catatan + nilai };
}
