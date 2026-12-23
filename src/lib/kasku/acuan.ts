/**
 * Nama proyek dan material yang dipakai bersama GudanKu & RaB.Ku. KasKu HANYA MEMBACA:
 *  1. mode online: fungsi database kasku_referensi() (nama saja, lihat supabase/migration_role_staff_kasku.sql);
 *  2. bila tidak bisa dan perangkat ini milik OWNER/ADMIN, atau di mode lokal: data GudanKu di perangkat ini.
 * Hasilnya disimpan di IndexedDB KasKu, jadi daftar tetap ada tanpa internet.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { aksesPerangkat, bacaTabelGudanKu, modeOnline } from './admin';
import { terapkanAcuan } from './db';
import type { Acuan } from './hitung';

let klien: SupabaseClient | undefined;

async function dariServer(): Promise<Acuan> {
  // storageKey sama dengan GudanKu: memakai sesi login yang sudah ada
  klien ??= createClient((process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, ''), (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim(), {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'gudanku-auth' },
  });
  const { data, error } = await klien.rpc('kasku_referensi');
  if (error || !Array.isArray(data)) throw new Error(error?.message || 'Jawaban server tidak dikenal.');
  const baris = data as { jenis: string; id: string; nama: string; status: string | null }[];
  return {
    proyek: baris.filter((b) => b.jenis === 'proyek').map(({ id, nama, status }) => ({ id, nama, status })),
    material: baris.filter((b) => b.jenis === 'material').map(({ id, nama }) => ({ id, nama })),
  };
}

async function dariPerangkat(): Promise<Acuan | null> {
  const [proyek, material] = await Promise.all([bacaTabelGudanKu('projects'), bacaTabelGudanKu('materials')]);
  if (!proyek || !material) return null;
  return {
    proyek: proyek.filter((p) => p.project_name).map((p) => ({ id: String(p.project_id), nama: String(p.project_name), status: String(p.status ?? '') })),
    material: material.filter((m) => m.material_name && !m.is_archived).map((m) => ({ id: String(m.material_id), nama: String(m.material_name) })),
  };
}

/** true bila daftar nama berhasil diperbarui; false = daftar terakhir tetap dipakai. */
export async function perbaruiAcuan(): Promise<boolean> {
  try {
    let a: Acuan | null = null;
    if (modeOnline) {
      try {
        a = await dariServer();
      } catch {
        if ((await aksesPerangkat()) !== 'penuh') return false;
      }
    }
    a ??= await dariPerangkat();
    if (!a) return false;
    await terapkanAcuan(a);
    return true;
  } catch {
    return false;
  }
}
