/**
 * Izin "Bagikan" per proyek (ala Figma): 3 = Pemilik, 2 = Bisa edit, 1 = Hanya lihat, 0 = tidak ada akses.
 * Aturan yang sama dijaga database lewat RLS (supabase/migration_rab_live.sql); file ini untuk tampilan dan
 * penolakan dini di aplikasi. Selama migrasi belum dijalankan, semua pengguna RaB.Ku tetap bisa mengedit.
 */
import { getAuthClient } from '@/lib/supabaseClient';
import { isOwnerLike } from '@/lib/roles';
import { ownerKey } from '@/lib/projectFacets';
import type { ProjectRecord } from '@/types/database';

export type Level = 0 | 1 | 2 | 3;
export const LEVEL_LABEL: Record<Level, string> = { 0: 'Tidak ada akses', 1: 'Hanya lihat', 2: 'Bisa edit', 3: 'Pemilik' };

/** Access Permission proyek & Pemilik Rumah (supabase/migration_rab_akses.sql). */
export type Access = 'PUBLIC' | 'LIMITED' | 'RESTRICTED';
export const ACCESS: Access[] = ['PUBLIC', 'LIMITED', 'RESTRICTED'];
export const ACCESS_LABEL: Record<Access, string> = { PUBLIC: 'Public', LIMITED: 'Limited', RESTRICTED: 'Restricted' };
export const ACCESS_HINT: Record<Access, string> = {
  PUBLIC: 'Admin dan semua Staff RaB.Ku',
  LIMITED: 'Admin dan email yang diundang',
  RESTRICTED: 'Hanya Admin',
};

export interface ShareSettings {
  project_id: string;
  team_access: 0 | 1 | 2;
  access?: Access | null;
}
/** Proyek yang belum diatur = Public, atau Limited bila dulu Semua Staff diatur "Tidak ada akses". */
export const accessOf = (s: Pick<ShareSettings, 'team_access' | 'access'> | null | undefined): Access => s?.access ?? (s?.team_access === 0 ? 'LIMITED' : 'PUBLIC');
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

/** Kolom / tabel Access Permission belum ada: SQL-nya belum dijalankan. */
const noAccessSql = (e: { code?: string } | null) => !!e && (e.code === '42703' || e.code === 'PGRST204' || e.code === 'PGRST205' || e.code === '42P01');
const ACCESS_OFF = 'Access Permission belum diaktifkan di database.';

/** `accessOn` false = SQL Access Permission belum dijalankan; Bagikan yang lama tetap jalan. */
export async function loadShare(projectId: string): Promise<{ settings: ShareSettings | null; members: ShareMember[]; accessOn: boolean }> {
  const c = client();
  const read = (cols: string) => c.from('rab_shares').select(cols).eq('project_id', projectId).maybeSingle();
  let accessOn = true;
  const [s, m] = await Promise.all([
    read('project_id,team_access,access').then((r) => {
      if (!noAccessSql(r.error)) return r;
      accessOn = false;
      return read('project_id,team_access');
    }),
    c.from('rab_share_members').select('project_id,email,level').eq('project_id', projectId).order('created_at'),
  ]);
  if (s.error) fail(s.error);
  if (m.error) fail(m.error);
  return { settings: s.data as unknown as ShareSettings | null, members: (m.data || []) as ShareMember[], accessOn };
}

export async function saveAccess(projectId: string, access: Access): Promise<void> {
  // Public dari izin lama "Semua Staff: Tidak ada akses" = kembali ke bawaan (bisa edit).
  const { settings } = await loadShare(projectId);
  const { error } = await client()
    .from('rab_shares')
    .upsert({ project_id: projectId, access, ...(access === 'PUBLIC' && settings?.team_access === 0 && { team_access: 2 }), updated_at: new Date().toISOString() }, { onConflict: 'project_id' });
  if (noAccessSql(error)) throw new Error(ACCESS_OFF);
  if (error) fail(error);
}

export interface OwnerMember {
  owner_key: string;
  email: string;
  level: 1 | 2;
}

export async function loadOwnerAccess(key: string): Promise<{ access: Access; members: OwnerMember[] }> {
  const c = client();
  const [a, m] = await Promise.all([
    c.from('rab_owner_access').select('access').eq('owner_key', key).maybeSingle(),
    c.from('rab_owner_members').select('owner_key,email,level').eq('owner_key', key).order('created_at'),
  ]);
  if (noAccessSql(a.error) || noAccessSql(m.error)) throw new Error(ACCESS_OFF);
  if (a.error) fail(a.error);
  if (m.error) fail(m.error);
  return { access: ((a.data as { access: Access } | null)?.access ?? 'PUBLIC') as Access, members: (m.data || []) as OwnerMember[] };
}

export async function saveOwnerAccess(key: string, access: Access): Promise<void> {
  const { error } = await client().from('rab_owner_access').upsert({ owner_key: key, access, updated_at: new Date().toISOString() }, { onConflict: 'owner_key' });
  if (noAccessSql(error)) throw new Error(ACCESS_OFF);
  if (error) fail(error);
}

export async function setOwnerMember(key: string, email: string, level: 1 | 2 | null): Promise<void> {
  const mail = email.trim().toLowerCase();
  const t = client().from('rab_owner_members');
  const { error } = level === null ? await t.delete().eq('owner_key', key).eq('email', mail) : await t.upsert({ owner_key: key, email: mail, level }, { onConflict: 'owner_key,email' });
  if (noAccessSql(error)) throw new Error(ACCESS_OFF);
  if (error) fail(error);
}

/** Access Permission semua proyek & Pemilik Rumah, untuk label di Daftar Proyek (Owner & Admin saja). null = belum tersedia. */
export interface AccessMap {
  projects: Record<string, Access>;
  owners: Record<string, Access>;
}
let accessMap: AccessMap | null = null;
export const accessMapNow = () => accessMap;

export async function refreshAccessMap(): Promise<void> {
  const c = getAuthClient();
  if (!c || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  const [p, o] = await Promise.all([c.from('rab_shares').select('project_id,team_access,access'), c.from('rab_owner_access').select('owner_key,access')]);
  if (p.error || o.error) return;
  const next: AccessMap = { projects: {}, owners: {} };
  for (const r of (p.data || []) as ShareSettings[]) next.projects[r.project_id] = accessOf(r);
  for (const r of (o.data || []) as { owner_key: string; access: Access }[]) next.owners[r.owner_key] = r.access;
  if (JSON.stringify(next) === JSON.stringify(accessMap)) return;
  accessMap = next;
  emit();
}

/** Akses yang benar-benar berlaku: yang paling ketat antara proyek dan Pemilik Rumahnya. */
export function effectiveAccess(map: AccessMap | null, p: Pick<ProjectRecord, 'project_id' | 'owner_name' | 'created_role'>): { access: Access; fromOwner: boolean } {
  if (p.created_role === 'STAFF_RAB') return { access: 'PUBLIC', fromOwner: false };
  const own = map?.projects[p.project_id] ?? 'PUBLIC';
  const group = map?.owners[ownerKey(p.owner_name)] ?? 'PUBLIC';
  return ACCESS.indexOf(group) > ACCESS.indexOf(own) ? { access: group, fromOwner: true } : { access: own, fromOwner: false };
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
