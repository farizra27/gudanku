/**
 * Tautan 3D hanya-lihat untuk klien.
 * Klien tidak pernah membaca data RAB: yang dikirim hanya SALINAN denah (daftar kolom di KLIEN), tanpa harga,
 * catatan, material, impor DXF & kop gambar kerja. SQL: supabase/migration_rab_tautan_klien.sql lalu
 * migration_rab_tautan_izin.sql (permission Public / Limited / Restricted, timer, kunci perangkat).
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
  wall_tile: true,
  floor_tile_spare: false,
  universal: true,
  pipe_edits: true,
  pipe_boxes: true,
  mat_pick: false,
  dxf_imports: false,
  calc_area_rooms: false,
  calc_land: false,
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
  measures: false,
  measures_off: false,
  dim_mode: true,
  dim_modes: true,
  gross_dims: true,
  wall_t: true,
  show_dims: true,
  opening_step_cm: false,
  mezz: true,
  land: true,
  plots: true,
  room_groups: false,
  turned: true,
  north: true,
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
/** RESTRICTED = tidak bisa dibuka lewat tautan. LIMITED = wajib berbatas waktu, hanya perangkat pertama yang membukanya. */
export type LinkAccess = 'PUBLIC' | 'LIMITED' | 'RESTRICTED';
export interface LinkPermission {
  access: LinkAccess;
  /** Lewat waktu ini tautan menjadi Restricted dengan sendirinya (diperiksa server). null = tanpa batas. */
  expires_at: string | null;
}
export interface ClientLink extends LinkPermission {
  id: string;
  /** Tautan utama proyek (maksimal satu): access-nya = permission proyek. Lainnya = tautan per orang (Limited). */
  is_main: boolean;
  /** Untuk siapa tautan per orang ini; tidak terlihat oleh klien. */
  recipient: string | null;
  opts: ClientOpts | null;
  token: string;
  title: string;
  /** LIMITED: perangkat pertama yang membuka. null = belum ada. */
  device_label: string | null;
  device_at: string | null;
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
/** Permission proyek saat ini, sesudah timer diperhitungkan. Restricted menutup semua tautan, termasuk yang per orang. */
export function projectAccess(rows: ClientLink[]): LinkAccess {
  const main = rows.find((l) => l.is_main);
  const personal = rows.some((l) => !l.is_main && l.access !== 'RESTRICTED' && !expired(l));
  if (!main) return personal ? 'LIMITED' : 'RESTRICTED';
  // Timer Public habis: tautan utamanya tertutup, tautan per orang tetap memakai waktunya sendiri.
  if (main.access === 'PUBLIC' && expired(main)) return personal ? 'LIMITED' : 'RESTRICTED';
  return main.access;
}

/** Tabel/fungsinya belum ada di Supabase (SQL belum dijalankan). */
export class LinkNotReady extends Error {}
function fail(e: { code?: string; message: string }): never {
  if (e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST202') throw new LinkNotReady('Tautan klien belum aktif di server.');
  if (e.code === '42703' || e.code === 'PGRST204') throw new LinkNotReady('Permission tautan klien belum aktif di server.');
  if (e.code === '42501') throw new Error('Akun Anda tidak punya akses untuk membuat tautan klien.');
  throw new Error(/fetch|network/i.test(e.message) ? 'Tidak ada koneksi internet. Coba lagi saat online.' : e.message);
}
function owner(): SupabaseClient {
  const c = getAuthClient();
  if (!c) throw new LinkNotReady('Tautan klien butuh mode online (Supabase).');
  return c;
}

const COLS = 'id, is_main, recipient, opts:snapshot->opts, token, title, access, device_label, device_at, expires_at, created_at, updated_at, view_count, last_view_at';

export async function listLinks(rabId: string): Promise<ClientLink[]> {
  const { data, error } = await owner().from('rab_client_links').select(COLS).eq('rab_id', rabId).is('revoked_at', null).order('created_at', { ascending: false });
  if (error) fail(error);
  return (data ?? []) as ClientLink[];
}

const newRow = (rabId: string, title: string, snapshot: ClientSnapshot) => ({ rab_id: rabId, token: newToken(), title: title.trim().slice(0, 120) || 'Rumah', snapshot });

/** Tautan per orang: berlaku sampai expires_at, hanya untuk perangkat pertama yang membukanya. */
export async function createPersonal(rabId: string, title: string, recipient: string, expires_at: string, snapshot: ClientSnapshot): Promise<void> {
  const row = { ...newRow(rabId, title, snapshot), access: 'LIMITED', expires_at, recipient: recipient.trim().slice(0, 80) || null };
  const { error } = await owner().from('rab_client_links').insert(row).select('id').single();
  if (error) fail(error);
}

/**
 * Ganti permission proyek; langsung berlaku untuk semua tautannya, halaman yang sedang terbuka ikut tertutup (lihat checkLink).
 * Alamat tautan utama tetap sama saat permission diganti-ganti.
 */
export async function setProjectAccess(rabId: string, perm: LinkPermission, title: string, snapshot: () => Promise<ClientSnapshot>): Promise<void> {
  const save = () => owner().from('rab_client_links').update(perm).eq('rab_id', rabId).eq('is_main', true).is('revoked_at', null).select('id');
  let { data, error } = await save();
  if (!error && !data?.length) {
    ({ data, error } = await owner().from('rab_client_links').insert({ ...newRow(rabId, title, await snapshot()), ...perm, is_main: true }).select('id'));
    // Admin lain baru saja membuatnya: pakai yang itu.
    if (error?.code === '23505') ({ data, error } = await save());
  }
  if (error) fail(error);
}

/** Kirim denah terbaru ke semua tautan proyek ini. */
export async function refreshLinks(rabId: string, title: string, snapshot: ClientSnapshot): Promise<void> {
  const row = { snapshot, title: title.trim().slice(0, 120) || 'Rumah', updated_at: new Date().toISOString() };
  const { error } = await owner().from('rab_client_links').update(row).eq('rab_id', rabId).is('revoked_at', null).select('id');
  if (error) fail(error);
}

/** Batas waktu satu tautan per orang. */
export async function setExpiry(id: string, expires_at: string): Promise<void> {
  const { error } = await owner().from('rab_client_links').update({ expires_at }).eq('id', id).select('id').single();
  if (error) fail(error);
}

/** Lepas perangkat (mis. klien ganti HP): perangkat berikutnya yang membuka menjadi pemegangnya. */
export async function dropDevice(id: string): Promise<void> {
  const { error } = await owner().from('rab_client_links').update({ device_hash: null, device_label: null, device_at: null }).eq('id', id).select('id').single();
  if (error) fail(error);
}

/** Cabut: tautan langsung mati & salinan denahnya dikosongkan dari server. */
export async function revokeLink(id: string): Promise<void> {
  const { error } = await owner().from('rab_client_links').update({ revoked_at: new Date().toISOString(), snapshot: {} }).eq('id', id).select('id').single();
  if (error) fail(error);
}

export type LinkDenied = 'NONE' | 'RESTRICTED' | 'EXPIRED' | 'DEVICE';
export type LinkOpened = { state: 'OK'; title: string; updated_at: string; expires_at: string | null; left: number | null; snapshot: ClientSnapshot };

let memKey = '';
/** Kunci acak perangkat ini, dibuat saat pertama membuka tautan. Menyalin tautan tidak ikut menyalin kuncinya. */
function deviceKey(): string {
  const K = 'rabku-tamu-perangkat';
  try {
    const old = localStorage.getItem(K);
    if (old && /^[A-Za-z0-9_-]{43}$/.test(old)) return old;
    memKey ||= newToken();
    localStorage.setItem(K, memKey);
  } catch {
    memKey ||= newToken(); // penyimpanan diblokir: hanya berlaku selama halaman terbuka
  }
  return memKey;
}
function deviceLabel(): string {
  const u = navigator.userAgent;
  const os = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac OS/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : 'Perangkat';
  const app = /Edg/.test(u) ? 'Edge' : /SamsungBrowser/.test(u) ? 'Samsung Internet' : /OPR/.test(u) ? 'Opera' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Chrome|CriOS/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : 'browser';
  return `${os} · ${app}`;
}

let guest: SupabaseClient | null = null;
function visitor(): SupabaseClient {
  const cfg = getEnvSupabaseConfig();
  if (!cfg.url || !cfg.anonKey) throw new LinkNotReady('Tautan klien butuh mode online (Supabase).');
  return (guest ??= createClient(cfg.url, cfg.anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'rabku-tamu' } }));
}
const ask = (token: string, cek: boolean) => visitor().rpc('rab_tautan_buka', { p_token: token, p_device: deviceKey(), p_label: deviceLabel(), p_cek: cek });

/** Dipakai halaman klien: tanpa sesi login, hanya memanggil rab_tautan_buka. */
export async function openLink(token: string): Promise<LinkOpened | { state: LinkDenied }> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return { state: 'NONE' };
  const { data, error } = await ask(token, false);
  if (error?.code === 'PGRST202') {
    // SQL permission belum dijalankan: tautan lama tetap bisa dibuka.
    const old = await visitor().rpc('rab_tautan_buka', { p_token: token });
    if (old.error) fail(old.error);
    return old.data?.snapshot?.site ? { state: 'OK', expires_at: null, left: null, ...old.data } : { state: 'NONE' };
  }
  if (error) fail(error);
  return data?.state === 'OK' && !data.snapshot?.site ? { state: 'NONE' } : data;
}

/** Halaman yang sedang terbuka: masih boleh? null = tidak bisa ditanya (mis. sinyal putus). */
export async function checkLink(token: string): Promise<'OK' | LinkDenied | null> {
  const { data, error } = await ask(token, true);
  return error ? null : (data?.state ?? null);
}
