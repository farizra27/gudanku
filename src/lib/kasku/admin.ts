/**
 * Akses KasKu di perangkat ini, menurut akun GudanKu yang sedang login:
 *  - 'penuh'   : OWNER atau ADMIN aktif
 *  - 'ditolak' : role lain, atau akun nonaktif
 *  - 'tanpa'   : tidak ada akun GudanKu yang login (HP pencatat), buku tetap bisa dipakai
 * Hanya MEMBACA data lokal GudanKu yang sudah ada (IndexedDB), tanpa Supabase dan tanpa membuat database
 * bila GudanKu belum pernah dibuka. Pemeriksaan di perangkat; pengaman data sebenarnya nanti RLS saat ada sinkron.
 */
import { canUseAllKasku } from '@/lib/roles';

const DB_GUDANKU = 'GudanKuPWA_v2';
const modeOnline = Boolean((process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim() && (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim());

const tunggu = <T>(r: IDBRequest<T>) =>
  new Promise<T>((ya, tidak) => {
    r.onsuccess = () => ya(r.result);
    r.onerror = () => tidak(r.error);
  });

export type AksesKasKu = 'penuh' | 'ditolak' | 'tanpa';

export async function aksesPerangkat(): Promise<AksesKasKu> {
  // Browser tanpa indexedDB.databases(): akun tidak bisa diperiksa tanpa membuat database GudanKu
  const daftar = await Promise.resolve().then(() => indexedDB.databases()).catch(() => []);
  if (!daftar.some((d) => d.name === DB_GUDANKU)) return 'tanpa';
  let db: IDBDatabase | undefined;
  try {
    db = await tunggu(indexedDB.open(DB_GUDANKU));
    const tx = db.transaction(['app_meta', 'users'], 'readonly');
    const meta = tx.objectStore('app_meta');
    // Mode online: cache akun ini dihapus GudanKu saat logout
    const entri = await tunggu(meta.get(modeOnline ? 'online_account' : 'active_user_id'));
    if (typeof entri?.value !== 'string') return 'tanpa';
    const akun = modeOnline ? JSON.parse(entri.value) : await tunggu(tx.objectStore('users').get(entri.value));
    return canUseAllKasku(akun) ? 'penuh' : 'ditolak';
  } catch {
    return 'ditolak';
  } finally {
    db?.close();
  }
}
