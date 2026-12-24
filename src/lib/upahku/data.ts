/**
 * UpahKu — baca dan tulis tabel upahku_* langsung ke Supabase. Hak akses, pencatat, dan bentrok dijaga database
 * (supabase/migration_upahku1.sql). Data upah sengaja tidak masuk Dexie atau sync_records.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { getAuthClient } from '@/lib/supabaseClient';
import type { BarisKirim, HasilSimpan, KunciLembar } from './draf';
import type { Periode, Sesi, StatusAbsen, Tarif } from './hitung';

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
  if (e.code === 'PGRST205' || e.code === 'PGRST202' || e.code === '42P01') return new GalatUpahku('Database UpahKu belum dipasang.', 'belum_dipasang');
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
}

const KOLOM_ABSEN = 'tukang_id, tanggal, sesi, proyek_id, status, versi';
const PER_HALAMAN = 1000; // batas bawaan Supabase; tanpa halaman, sisanya hilang tanpa pesan

async function semua<T>(halaman: (dari: number, sampai: number) => PromiseLike<{ data: T[] | null; error: { code?: string; message?: string } | null }>): Promise<T[]> {
  const isi: T[] = [];
  for (;;) {
    const d = await hasil<T[]>(halaman(isi.length, isi.length + PER_HALAMAN - 1));
    isi.push(...d);
    if (d.length < PER_HALAMAN) return isi;
  }
}

export const bacaAbsen = (p: Periode) =>
  semua<BarisAbsen>((dari, sampai) =>
    klien().from('upahku_absen').select(KOLOM_ABSEN).gte('tanggal', p.mulai).lte('tanggal', p.selesai).order('tanggal').order('sesi').order('tukang_id').range(dari, sampai)
  );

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
