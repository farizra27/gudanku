/**
 * Akses KasKu di perangkat ini, menurut akun GudanKu yang sedang login:
 *  - 'penuh'   : OWNER atau ADMIN aktif
 *  - 'staff'   : STAFF_KASKU aktif (pencatat), hanya KasKu
 *  - 'ditolak' : role lain, atau akun nonaktif
 *  - 'login'   : mode online dan belum ada akun yang login
 *  - 'lokal'   : mode lokal tanpa akun (build tanpa Supabase), buku tetap bisa dipakai
 * Hanya MEMBACA data lokal GudanKu yang sudah ada (IndexedDB), tanpa membuat database
 * bila GudanKu belum pernah dibuka. Pemeriksaan di perangkat; pengaman data sebenarnya nanti RLS saat ada sinkron.
 */
import { canUseAllKasku, isKaskuOnlyRole } from '@/lib/roles';

const DB_GUDANKU = 'GudanKuPWA_v2';
export const modeOnline = Boolean((process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim() && (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim());

const tunggu = <T>(r: IDBRequest<T>) =>
  new Promise<T>((ya, tidak) => {
    r.onsuccess = () => ya(r.result);
    r.onerror = () => tidak(r.error);
  });

export type AksesKasKu = 'penuh' | 'staff' | 'ditolak' | 'login' | 'lokal';

const tanpaAkun: AksesKasKu = modeOnline ? 'login' : 'lokal';

export interface AkunPerangkat {
  akses: AksesKasKu;
  id: string | null;
  nama: string;
  role: string;
}

export const aksesPerangkat = async (): Promise<AksesKasKu> => (await akunPerangkat()).akses;

export async function akunPerangkat(): Promise<AkunPerangkat> {
  const kosong = (akses: AksesKasKu): AkunPerangkat => ({ akses, id: null, nama: '', role: '' });
  // Browser tanpa indexedDB.databases(): akun tidak bisa diperiksa tanpa membuat database GudanKu
  const daftar = await Promise.resolve().then(() => indexedDB.databases()).catch(() => []);
  if (!daftar.some((d) => d.name === DB_GUDANKU)) return kosong(tanpaAkun);
  let db: IDBDatabase | undefined;
  try {
    db = await tunggu(indexedDB.open(DB_GUDANKU));
    const tx = db.transaction(['app_meta', 'users'], 'readonly');
    const meta = tx.objectStore('app_meta');
    // Mode online: cache akun ini dihapus GudanKu saat logout
    const entri = await tunggu(meta.get(modeOnline ? 'online_account' : 'active_user_id'));
    if (typeof entri?.value !== 'string') return kosong(tanpaAkun);
    const akun = modeOnline ? JSON.parse(entri.value) : await tunggu(tx.objectStore('users').get(entri.value));
    if (!akun) return kosong('ditolak');
    const staff = isKaskuOnlyRole(akun.role) && akun.is_active !== false;
    return {
      akses: staff ? 'staff' : canUseAllKasku(akun) ? 'penuh' : 'ditolak',
      id: akun.app_user_id ?? akun.user_id ?? null,
      nama: String(akun.full_name ?? ''),
      role: String(akun.role ?? ''),
    };
  } catch {
    return kosong('ditolak');
  } finally {
    db?.close();
  }
}

/** Isi tabel GudanKu di perangkat ini, atau null bila GudanKu belum pernah dibuka. */
export async function bacaTabelGudanKu(tabel: 'projects' | 'materials'): Promise<Record<string, unknown>[] | null> {
  const daftar = await Promise.resolve().then(() => indexedDB.databases()).catch(() => []);
  if (!daftar.some((d) => d.name === DB_GUDANKU)) return null;
  const db = await tunggu(indexedDB.open(DB_GUDANKU));
  try {
    return (await tunggu(db.transaction(tabel, 'readonly').objectStore(tabel).getAll())) as Record<string, unknown>[];
  } finally {
    db.close();
  }
}
