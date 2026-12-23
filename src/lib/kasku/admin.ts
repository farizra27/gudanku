/**
 * Apakah perangkat ini sedang login sebagai ADMIN GudanKu? Hanya MEMBACA data lokal GudanKu yang sudah ada
 * di perangkat (IndexedDB), tanpa Supabase dan tanpa membuat database bila GudanKu belum pernah dibuka.
 * Dipakai untuk menampilkan tombol pindah halaman, bukan sebagai pengaman data.
 */
import { canUseAllKasku } from '@/lib/roles';

const DB_GUDANKU = 'GudanKuPWA_v2';
const modeOnline = Boolean((process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim() && (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim());

const tunggu = <T>(r: IDBRequest<T>) =>
  new Promise<T>((ya, tidak) => {
    r.onsuccess = () => ya(r.result);
    r.onerror = () => tidak(r.error);
  });

export async function perangkatAdmin(): Promise<boolean> {
  let db: IDBDatabase | undefined;
  try {
    const daftar = await indexedDB.databases();
    if (!daftar.some((d) => d.name === DB_GUDANKU)) return false;
    db = await tunggu(indexedDB.open(DB_GUDANKU));
    const tx = db.transaction(['app_meta', 'users'], 'readonly');
    const meta = tx.objectStore('app_meta');
    if (modeOnline) {
      // Cache akun ini dihapus GudanKu saat logout
      const akun = await tunggu(meta.get('online_account'));
      return typeof akun?.value === 'string' && canUseAllKasku(JSON.parse(akun.value));
    }
    const aktif = await tunggu(meta.get('active_user_id'));
    return typeof aktif?.value === 'string' && canUseAllKasku(await tunggu(tx.objectStore('users').get(aktif.value)));
  } catch {
    return false;
  } finally {
    db?.close();
  }
}
