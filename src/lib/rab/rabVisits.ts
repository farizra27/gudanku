/** Kunjungan proyek RaB.Ku 3 hari terakhir di perangkat ini, untuk urutan bawaan Daftar Proyek. */
const KEY = 'rabku.visits.v1';
const DAYS_MS = 3 * 86_400_000;
/** Dibuka lagi dalam waktu ini (muat ulang, pindah versi) dihitung satu kunjungan. */
const SAME_MS = 5 * 60_000;

type Visits = Record<string, number[]>;

function read(now = Date.now()): Visits {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) || '{}') as Visits;
    return Object.fromEntries(Object.entries(raw).map(([id, at]) => [id, (at || []).filter((t) => t > now - DAYS_MS && t <= now)] as const).filter(([, at]) => at.length));
  } catch {
    return {};
  }
}

export function recordVisit(projectId: string): void {
  try {
    const now = Date.now();
    const all = read(now);
    const mine = all[projectId] ?? [];
    all[projectId] = now - (mine[mine.length - 1] ?? 0) < SAME_MS ? [...mine.slice(0, -1), now] : [...mine, now];
    window.localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* abaikan (mode privat) */
  }
}

/** Jumlah kunjungan & kunjungan terakhir tiap proyek. */
export function visitCounts(): Map<string, { n: number; last: number }> {
  return new Map(Object.entries(read()).map(([id, at]) => [id, { n: at.length, last: at[at.length - 1] }]));
}
