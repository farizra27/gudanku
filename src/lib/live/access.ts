/**
 * Izin "Bagikan" per proyek (ala Figma): 3 = Pemilik, 2 = Bisa edit, 1 = Hanya lihat, 0 = tidak ada akses.
 * Aturan yang sama dijaga database lewat RLS (supabase/migration_rab_live.sql); file ini untuk tampilan dan
 * penolakan dini di aplikasi. Selama migrasi belum dijalankan, semua pengguna RaB.Ku tetap bisa mengedit.
 */
import { getAuthClient } from '@/lib/supabaseClient';
import { isOwnerLike } from '@/lib/roles';

export type Level = 0 | 1 | 2 | 3;
export const LEVEL_LABEL: Record<Level, string> = { 0: 'Tidak ada akses', 1: 'Hanya lihat', 2: 'Bisa edit', 3: 'Pemilik' };

export interface ShareSettings {
  project_id: string;
  team_access: 0 | 1 | 2;
}
export interface ShareMember {
  project_id: string;
  email: string;
  level: Level;
}

const CACHE = 'rabku.share.levels';
let levels: Record<string, Level> = {};
/** null = belum tahu, false = SQL Bagikan belum dijalankan. */
let ready: boolean | null = null;
let version = 0;
const subs = new Set<() => void>();
const emit = () => {
  version += 1;
  subs.forEach((f) => f());
};

if (typeof window !== 'undefined') {
  try {
    levels = JSON.parse(localStorage.getItem(CACHE) || '{}');
  } catch {
    levels = {};
  }
}

export const subscribeAccess = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
export const accessVersion = () => version;
export const shareReady = () => ready === true;

export function levelOf(projectId: string | null | undefined, role: string | null | undefined): Level {
  if (isOwnerLike(role)) return 3;
  if (role !== 'STAFF_RAB') return 0;
  return (projectId ? levels[projectId] : undefined) ?? 2;
}

const missing = (e: { code?: string; message?: string }) => e.code === 'PGRST202' || e.code === 'PGRST205' || e.code === '42P01' || e.code === '42883';

/** Ambil tingkat akses terbaru. Mengembalikan proyek yang aksesnya baru terbuka (0 → ≥1) dan yang tertutup. */
export async function refreshAccess(): Promise<{ opened: string[]; closed: string[] }> {
  const none = { opened: [], closed: [] };
  const c = getAuthClient();
  if (!c || (typeof navigator !== 'undefined' && !navigator.onLine)) return none;
  const { data, error } = await c.rpc('gk_rab_my_levels');
  if (error) {
    if (missing(error) && ready !== false) {
      ready = false;
      emit();
    }
    return none;
  }
  const next: Record<string, Level> = {};
  for (const r of (data || []) as { project_id: string; level: number }[]) next[r.project_id] = r.level as Level;
  const opened = Object.keys(levels).filter((p) => levels[p] === 0 && (next[p] ?? 2) > 0);
  const closed = Object.keys(next).filter((p) => next[p] === 0);
  const same = ready === true && JSON.stringify(next) === JSON.stringify(levels);
  levels = next;
  ready = true;
  try {
    localStorage.setItem(CACHE, JSON.stringify(levels));
  } catch {
    /* abaikan */
  }
  if (!same) emit();
  return { opened, closed };
}

function client() {
  const c = getAuthClient();
  if (!c) throw new Error('Berbagi butuh mode online.');
  return c;
}
const fail = (e: { code?: string; message: string }): never => {
  if (missing(e)) throw new Error('Fitur Bagikan belum diaktifkan di database.');
  if (e.code === '42501') throw new Error('Hanya Pemilik proyek yang bisa mengubah izin.');
  throw new Error(/fetch|network/i.test(e.message) ? 'Tidak bisa terhubung ke server. Periksa koneksi internet.' : e.message);
};

export async function loadShare(projectId: string): Promise<{ settings: ShareSettings | null; members: ShareMember[] }> {
  const c = client();
  const [s, m] = await Promise.all([
    c.from('rab_shares').select('project_id,team_access').eq('project_id', projectId).maybeSingle(),
    c.from('rab_share_members').select('project_id,email,level').eq('project_id', projectId).order('created_at'),
  ]);
  if (s.error) fail(s.error);
  if (m.error) fail(m.error);
  return { settings: s.data as ShareSettings | null, members: (m.data || []) as ShareMember[] };
}

export async function saveShare(projectId: string, patch: Partial<Omit<ShareSettings, 'project_id'>>): Promise<void> {
  const { error } = await client().from('rab_shares').upsert({ project_id: projectId, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'project_id' });
  if (error) fail(error);
}

export async function setMember(projectId: string, email: string, level: Level | null): Promise<void> {
  const mail = email.trim().toLowerCase();
  const t = client().from('rab_share_members');
  const { error } = level === null ? await t.delete().eq('project_id', projectId).eq('email', mail) : await t.upsert({ project_id: projectId, email: mail, level }, { onConflict: 'project_id,email' });
  if (error) fail(error);
}
