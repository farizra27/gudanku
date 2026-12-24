/**
 * UpahKu — baca dan tulis tabel upahku_* langsung ke Supabase. Hak akses, pencatat, dan bentrok dijaga database
 * (supabase/migration_upahku1.sql). Data upah sengaja tidak masuk Dexie atau sync_records.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { getAuthClient } from '@/lib/supabaseClient';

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

/** Kesalahan yang pesannya sudah siap dibaca pengguna. `belumDipasang` = migrasi belum dijalankan. */
export class GalatUpahku extends Error {
  constructor(pesan: string, readonly belumDipasang = false) {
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
  if (e.code === 'PGRST205' || e.code === 'PGRST202' || e.code === '42P01') return new GalatUpahku('Database UpahKu belum dipasang.', true);
  if (e.code === '42501') return new GalatUpahku('Akun ini tidak punya akses ke data UpahKu.');
  if (e.code === '23505') return new GalatUpahku('Data yang sama sudah ada.');
  if (e.code === 'P0001' || e.code === '22023') return new GalatUpahku(e.message || 'Data ditolak.');
  if (/fetch|network|load failed/i.test(e.message || '')) return new GalatUpahku('Tidak ada sambungan internet. Coba lagi saat sinyal kembali.');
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
