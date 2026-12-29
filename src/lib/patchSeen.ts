/** Pembaruan terbaru. Riwayatnya panjang, jadi baru dimuat saat dipanggil supaya halamannya tidak ikut berat. */
export async function latestPatch() {
  const [{ patchDays }, { PATCH_ENTRIES }] = await Promise.all([import('./patchNotes'), import('./patchNotes.data')]);
  return patchDays(PATCH_ENTRIES)[0];
}

/** Versi Patch Note terakhir yang sudah dibuka di perangkat ini. */
const KEY = 'gk.patch.seen';

export function seenPatch(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function markPatchSeen(version: string): void {
  try {
    localStorage.setItem(KEY, version);
  } catch {
    /* abaikan */
  }
}
