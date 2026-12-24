/**
 * Tautan 3D hanya-lihat untuk klien.
 * Klien tidak pernah membaca data RAB: yang dikirim hanya SALINAN denah (daftar kolom di KLIEN), tanpa harga,
 * catatan, material, impor DXF & kop gambar kerja. SQL: supabase/migration_rab_tautan_klien.sql.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getAuthClient, getEnvSupabaseConfig } from '@/lib/supabaseClient';
import { db } from '@/lib/dexieDb';
import type { MasterFinishingAsset, RabSiteModel } from '@/types/rab';

/** true = ikut ke klien. Kolom baru di RabSiteModel WAJIB diputuskan di sini (dicek saat build). */
const KLIEN: Record<keyof RabSiteModel, boolean> = {
  paint_ext: true,
  paint_gable: true,
  paint_parts: true,
  paint_base: true,
  elev0: true,
  ground: true,
  road: true,
  floor_finish_types: true,
  floor_tile: true,
  floor_tile_spare: false,
  universal: true,
  pipe_edits: true,
  pipe_boxes: true,
  mat_pick: false,
  dxf_imports: false,
  calc_area_rooms: false,
  furniture: true,
  dak_lantai: true,
  floor_names: true,
  rooms: true,
  walls: true,
  unit_types: true,
  deduct_openings: true,
  door_w: true,
  door_h: true,
  window_w: true,
  window_h: true,
  opening_types: true,
  railing_types: true,
  structure: true,
  notes: false,
  dim_mode: true,
  dim_modes: true,
  gross_dims: true,
  wall_t: true,
  show_dims: true,
  opening_step_cm: false,
  mezz: true,
  land: true,
  check_skip: false,
  stairs: true,
  unit_layout: true,
  areas: true,
  objects: true,
  column_overrides: true,
  manual_columns: true,
  sloof_removed: true,
  sloof_added: true,
  beams_removed: true,
  beams_added: true,
  wall_beams: true,
  lisplang: true,
  beam_attach: true,
  plint_removed: true,
  plint_added: true,
  rooftop: true,
  wp_facade: true,
  work_sheet: false,
  wp_paint_both: false,
  wp_parapet_off: true,
  wp_upstand_cm: true,
  paint_coats: false,
  wall_mat: true,
  plumbing: true,
  beam_view: false,
};

export interface ClientOpts {
  /** Tab Denah 2D tampil di halaman klien. */
  plan: boolean;
  /** Ukuran (m) tertulis di denah. */
  dims: boolean;
}
export interface ClientSnapshot {
  v: 1;
  site: RabSiteModel;
  assets: MasterFinishingAsset[];
  opts: ClientOpts;
}
export interface ClientLink {
  id: string;
  token: string;
  title: string;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
  view_count: number;
  last_view_at: string | null;
}

export function clientSite(site: RabSiteModel): RabSiteModel {
  const out: Record<string, unknown> = {};
  // Klien selalu melihat rumah utuh: pilihan ruangan di Unduh PDF & ikon mata di editor hanya berlaku di fitur itu sendiri.
  const full = { ...site, rooms: site.rooms.map((r) => ({ ...r, view_hidden: undefined, export_hidden: undefined })) };
  for (const [k, v] of Object.entries(full)) if (KLIEN[k as keyof RabSiteModel] && v !== undefined) out[k] = v;
  return out as unknown as RabSiteModel;
}

/** Hanya aset yang dipakai denah ini: pengganti simbol bawaan yang id/target-nya disebut di model. */
export function clientAssets(site: RabSiteModel, rows: MasterFinishingAsset[]): MasterFinishingAsset[] {
  const words = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === 'string') words.add(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(site);
  return rows.filter((r) => words.has(r.asset_id) || (!!r.target && words.has(r.target)));
}

export async function clientSnapshot(site: RabSiteModel, opts: ClientOpts): Promise<ClientSnapshot> {
  const s = clientSite(site);
  return { v: 1, site: s, assets: clientAssets(s, await db.master_finishing_assets.toArray()), opts };
}

export function newToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export const linkUrl = (token: string) => `${window.location.origin}/lihat/${token}`;
export const expired = (l: Pick<ClientLink, 'expires_at'>) => !!l.expires_at && new Date(l.expires_at).getTime() <= Date.now();

/** Tabel/fungsinya belum ada di Supabase (SQL belum dijalankan). */
export class LinkNotReady extends Error {}
function fail(e: { code?: string; message: string }): never {
  if (e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST202') throw new LinkNotReady('Tautan klien belum aktif di server.');
  if (e.code === '42501') throw new Error('Akun Anda tidak punya akses untuk membuat tautan klien.');
  throw new Error(/fetch|network/i.test(e.message) ? 'Tidak ada koneksi internet. Coba lagi saat online.' : e.message);
}
function owner(): SupabaseClient {
  const c = getAuthClient();
  if (!c) throw new LinkNotReady('Tautan klien butuh mode online (Supabase).');
  return c;
}

const COLS = 'id, token, title, expires_at, created_at, updated_at, view_count, last_view_at';

export async function listLinks(rabId: string): Promise<ClientLink[]> {
  const { data, error } = await owner().from('rab_client_links').select(COLS).eq('rab_id', rabId).is('revoked_at', null).order('created_at', { ascending: false });
  if (error) fail(error);
  return (data ?? []) as ClientLink[];
}

export async function createLink(rabId: string, title: string, days: number | null, snapshot: ClientSnapshot): Promise<ClientLink> {
  const row = { rab_id: rabId, token: newToken(), title: title.trim().slice(0, 120) || 'Rumah', snapshot, expires_at: days ? new Date(Date.now() + days * 864e5).toISOString() : null };
  const { data, error } = await owner().from('rab_client_links').insert(row).select(COLS).single();
  if (error) fail(error);
  return data as ClientLink;
}

/** Kirim denah terbaru ke tautan yang sama. */
export async function refreshLink(id: string, snapshot: ClientSnapshot): Promise<ClientLink> {
  const { data, error } = await owner().from('rab_client_links').update({ snapshot, updated_at: new Date().toISOString() }).eq('id', id).select(COLS).single();
  if (error) fail(error);
  return data as ClientLink;
}

/** Cabut: tautan langsung mati & salinan denahnya dikosongkan dari server. */
export async function revokeLink(id: string): Promise<void> {
  const { error } = await owner().from('rab_client_links').update({ revoked_at: new Date().toISOString(), snapshot: {} }).eq('id', id).select('id').single();
  if (error) fail(error);
}

let guest: SupabaseClient | null = null;
/** Dipakai halaman klien: tanpa sesi login, hanya memanggil rab_tautan_buka. null = tautan tidak berlaku. */
export async function openLink(token: string): Promise<{ title: string; updated_at: string; snapshot: ClientSnapshot } | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const cfg = getEnvSupabaseConfig();
  if (!cfg.url || !cfg.anonKey) throw new LinkNotReady('Tautan klien butuh mode online (Supabase).');
  guest ??= createClient(cfg.url, cfg.anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'rabku-tamu' } });
  const { data, error } = await guest.rpc('rab_tautan_buka', { p_token: token });
  if (error) fail(error);
  return data?.snapshot?.site ? data : null;
}
